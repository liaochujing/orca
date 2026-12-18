// Custom fork (UX-30): what the host knows about typing into each terminal, for the idle list.
// Every client's keystrokes reach the PTY through this host, so it can tell, for all of them at
// once, whether someone typed (pointer and focus reports excluded) since the process started or
// since a `/clear` was submitted. Kept on disk so a host restart does not turn "unknown" into
// "never typed". Every doubt resolves to unknown, which keeps a terminal off the idle list.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { readClearInput } from '../../shared/custom/clear-input'
import type { IdleInputAttention } from '../../shared/custom/idle-input-attention'

export type IdleInputFacts = Required<IdleInputAttention>

type Entry = {
  /** The process this entry describes; facts never carry over to another one. */
  incarnation: string | null
  /** Watched since the process started. */
  complete: boolean
  /** Line state for `/clear` detection; see readClearInput. */
  line: number
  typedAt: number | null
  /** The last `/clear`, kept only while nothing was typed after it. */
  clearedAt: number | null
  seenAt: number
}

const FILE = 'idle-input-ledger.json'
const VERSION = 2
const LIMIT = 2000
const WRITE_DELAY_MS = 1000
const UNKNOWN: IdleInputFacts = { typedInputAt: null, clearedAt: null, inputHistoryComplete: false }
/** How soon after the Enter that submitted it an agent's own report of a cleared conversation counts. */
const AGENT_CLEAR_MS = 5_000

const entries = new Map<string, Entry>()
/** A typed `/clear` counts only once the PTY accepted the very write that carried its Enter. */
const pendingClears = new Map<string, { at: number; data: string }>()
/** When the last typed write submitted its line with Enter (null: it did not, e.g. Ctrl+C). */
const submittedAt = new Map<string, number | null>()
/** Runs started to resume a conversation (`${ptyId}\0${incarnation}`): their history is not new. */
const resumedRuns = new Set<string>()
/** A line nobody saw start: unknown, and possibly continuing, so it takes Enter twice. */
const UNSEEN_LINE = -2
/** Entries read from disk: a null incarnation cannot prove they describe today's process. */
const fromDisk = new Set<string>()
let resolveIncarnation: (ptyId: string) => string | null | undefined = () => undefined
let loaded = false
let path: string | null | undefined
let timer: ReturnType<typeof setTimeout> | null = null
let dirty = false

/** The runtime names each PTY's live process; facts are only read and extended for that one. */
export function registerIdleIncarnationResolver(
  resolve: (ptyId: string) => string | null | undefined
): true {
  resolveIncarnation = resolve
  return true
}

function ledgerPath(): string | null {
  if (path === undefined) {
    try {
      path = process.env.VITEST
        ? null
        : join(getAppEnvironment().getPath('userData'), 'custom', FILE)
    } catch {
      path = null
    }
  }
  return path ?? null
}

function load(): void {
  if (loaded) {
    return
  }
  loaded = true
  const file = ledgerPath()
  if (!file) {
    return
  }
  process.once('exit', flush)
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as {
      version?: number
      entries?: Record<string, unknown>
    }
    if (raw.version !== VERSION) {
      return
    }
    for (const [ptyId, entry] of Object.entries(raw.entries ?? {})) {
      if (isEntry(entry)) {
        // A half-typed line may have changed after the last write; only Enter makes it known again.
        put(ptyId, { ...entry, line: UNSEEN_LINE })
        fromDisk.add(ptyId)
      }
    }
  } catch {
    // Missing or unreadable: every terminal starts as unknown, which keeps it off the idle list.
  }
}

function isTime(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value) && value > 0)
}

function isEntry(value: unknown): value is Entry {
  const e = value as Entry
  return (
    typeof e === 'object' &&
    e !== null &&
    (typeof e.incarnation === 'string' || e.incarnation === null) &&
    typeof e.complete === 'boolean' &&
    Number.isInteger(e.line) &&
    e.line >= -2 &&
    e.line <= 6 &&
    isTime(e.typedAt) &&
    isTime(e.clearedAt) &&
    // A kept /clear is the last thing typed.
    (e.clearedAt === null || (e.typedAt !== null && e.typedAt <= e.clearedAt)) &&
    typeof e.seenAt === 'number'
  )
}

function flush(): void {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  const file = ledgerPath()
  if (!dirty || !file) {
    return
  }
  dirty = false
  try {
    mkdirSync(dirname(file), { recursive: true })
    const tmp = `${file}.tmp`
    writeFileSync(tmp, JSON.stringify({ version: VERSION, entries: Object.fromEntries(entries) }))
    renameSync(tmp, file)
  } catch {
    // The next change or the exit tries again; the facts in memory stay right meanwhile.
    dirty = true
  }
}

/**
 * Typing that ends a quiet spell is written at once: losing it would make a used terminal look
 * untouched after a restart. Everything else only ever loses "quiet" evidence, so it batches.
 */
function save(now: boolean): void {
  dirty = true
  if (now) {
    flush()
  } else if (!timer) {
    timer = setTimeout(flush, WRITE_DELAY_MS)
    timer.unref?.()
  }
}

function put(ptyId: string, entry: Entry): void {
  entries.delete(ptyId)
  entries.set(ptyId, entry)
  if (entries.size > LIMIT) {
    const oldest = [...entries.entries()].sort((a, b) => a[1].seenAt - b[1].seenAt)
    for (const [id] of oldest.slice(0, entries.size - LIMIT)) {
      entries.delete(id)
      fromDisk.delete(id)
    }
  }
}

function unknown(incarnation: string | null, now: number): Entry {
  return {
    incarnation,
    complete: false,
    line: UNSEEN_LINE,
    typedAt: null,
    clearedAt: null,
    seenAt: now
  }
}

/** The entry for the PTY's live process, or undefined when what is stored describes another. */
function live(ptyId: string): Entry | undefined {
  const entry = entries.get(ptyId)
  if (!entry) {
    return undefined
  }
  const current = resolveIncarnation(ptyId) ?? null
  if (entry.incarnation !== current || (current === null && fromDisk.has(ptyId))) {
    return undefined
  }
  return entry
}

/**
 * A PTY's process was bound. `started`: this host started a fresh one and watched it from birth.
 * `attached` (reattach, adoption, cold restore, resumed session): it may have been used unseen, so
 * it is unknown unless the ledger already followed this very incarnation (a host restart
 * reattaching to its own daemon sessions).
 */
export function noteIdleInputRun(
  ptyId: string,
  incarnation: string | null,
  how: 'started' | 'attached',
  /** Input that reached the PTY before its process was bound, which the run must not forget. */
  earlyInputAt: number | null = null,
  now = Date.now()
): void {
  load()
  const known = entries.get(ptyId)
  if (how === 'attached' && known && incarnation !== null && known.incarnation === incarnation) {
    known.seenAt = now
    if (earlyInputAt !== null) {
      noteTyped(ptyId, known, null, earlyInputAt)
    }
    return
  }
  fromDisk.delete(ptyId)
  pendingClears.delete(ptyId)
  submittedAt.delete(ptyId)
  const fresh = how === 'started' && !resumedRuns.has(`${ptyId}\0${incarnation}`)
  const entry: Entry = fresh
    ? { incarnation, complete: true, line: 0, typedAt: null, clearedAt: null, seenAt: now }
    : unknown(incarnation, now)
  put(ptyId, entry)
  if (earlyInputAt !== null) {
    noteTyped(ptyId, entry, null, earlyInputAt)
  } else {
    save(false)
  }
}

function noteTyped(ptyId: string, entry: Entry, data: string | null, now: number): void {
  const quiet = entry.typedAt === null || entry.clearedAt !== null
  const { prefix, cleared } =
    data === null ? { prefix: -1, cleared: false } : readClearInput(entry.line, data)
  entry.line = prefix
  entry.typedAt = now
  entry.seenAt = now
  entry.clearedAt = null
  if (cleared && data !== null) {
    pendingClears.set(ptyId, { at: now, data })
  } else {
    pendingClears.delete(ptyId)
  }
  submittedAt.set(ptyId, data?.endsWith('\r') && prefix === 0 ? now : null)
  put(ptyId, entry)
  save(quiet)
}

/** The PTY accepted a write: if it carried a pending `/clear` and nothing was typed since, it counts. */
export function confirmIdleClear(ptyId: string, data: string): void {
  const pending = pendingClears.get(ptyId)
  if (!pending || pending.data !== data) {
    return
  }
  pendingClears.delete(ptyId)
  const entry = live(ptyId)
  if (entry && entry.typedAt === pending.at) {
    entry.clearedAt = pending.at
    save(false)
  }
}

/** A spawn resumed a provider session: whatever run it binds starts with that conversation. */
export function noteIdleResumedSpawn(ptyId: string, incarnation: string | undefined): void {
  if (!incarnation) {
    return
  }
  load()
  resumedRuns.add(`${ptyId}\0${incarnation}`)
  if (resumedRuns.size > LIMIT) {
    resumedRuns.delete(resumedRuns.values().next().value as string)
  }
  const entry = entries.get(ptyId)
  if (entry && entry.incarnation === incarnation && entry.complete) {
    entry.complete = false
    save(true)
  }
}

/**
 * The agent in this PTY reported, right away, that `/clear` started a fresh conversation. That
 * proves the line just submitted was a clear however it was typed (slash menu, history, a line the
 * host never saw start), so it counts when that submit is the last thing typed: the last write
 * submitted its line with Enter, shortly before the report. Returns whether it counted.
 */
export function confirmIdleAgentClear(ptyId: string, now = Date.now()): boolean {
  load()
  const at = submittedAt.get(ptyId) ?? null
  const entry = at !== null && now >= at && now - at <= AGENT_CLEAR_MS ? live(ptyId) : undefined
  if (!entry || entry.typedAt !== at) {
    return false
  }
  pendingClears.delete(ptyId)
  entry.clearedAt = at
  save(false)
  return true
}

/** The agent in this PTY loaded an existing conversation (resume, fork): its use is unknown. */
export const forgetIdleInputHistory = (ptyId: string): void =>
  noteIdleResumedSpawn(ptyId, resolveIncarnation(ptyId) ?? undefined)

/** The PTY refused a write, or its fate is unknown: the line and any `/clear` can no longer be trusted. */
export function noteIdleWriteRefused(ptyId: string): void {
  pendingClears.delete(ptyId)
  submittedAt.delete(ptyId)
  const entry = live(ptyId)
  if (entry) {
    entry.line = UNSEEN_LINE
    if (entry.clearedAt !== null) {
      entry.clearedAt = null
      save(true)
    }
  }
}

/** Typed input (driving, non-pointer) or input Orca sent on someone's behalf reached the PTY. */
export function noteIdleTypedInput(ptyId: string, data: string, now = Date.now()): void {
  load()
  let entry = live(ptyId)
  if (!entry) {
    fromDisk.delete(ptyId)
    entry = unknown(resolveIncarnation(ptyId) ?? null, now)
  }
  noteTyped(ptyId, entry, data, now)
}

export function readIdleInputFacts(ptyId: string): IdleInputFacts {
  load()
  const entry = live(ptyId)
  return entry
    ? {
        typedInputAt: entry.typedAt,
        clearedAt: entry.clearedAt,
        inputHistoryComplete: entry.complete
      }
    : UNKNOWN
}

export function forgetIdleInput(ptyId: string): void {
  load()
  fromDisk.delete(ptyId)
  pendingClears.delete(ptyId)
  submittedAt.delete(ptyId)
  if (entries.delete(ptyId)) {
    save(false)
  }
}

/** Test seam. */
export function resetIdleInputLedgerForTest(): void {
  entries.clear()
  fromDisk.clear()
  pendingClears.clear()
  submittedAt.clear()
  resumedRuns.clear()
  resolveIncarnation = () => undefined
  loaded = false
  dirty = false
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
}
