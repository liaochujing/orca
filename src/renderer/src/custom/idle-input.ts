import { recordRendererCrashBreadcrumb } from '@/diagnostics/crash-reporting/crash-breadcrumb-recorder'
import { desktopLiteAvailable } from './desktop-lite'
import { readClearInput } from './idle-state'
import { makePaneKey } from '../../../shared/workspace-layout/stable-pane-id'

// A zero permanently disqualifies normal input until another clear. Never store input text.
const marks = new Map<string, number>()
const prefixes = new Map<string, number>()
const key = 'orca.custom.idleInput.v1:'
// Whether the current line is known empty (0) or holds something (-1), so another window or the
// next run picks the line up instead of guessing. A half-typed /clear is not carried over: another
// device may have edited the line meanwhile. A number only, never text.
const lineKey = 'orca.custom.idleLine.v1:'
const limit = 2048
function put(map: Map<string, number>, scope: string, value: number) {
  if (map.size >= limit && !map.has(scope)) {
    const first = map.keys().next().value
    if (first) {
      map.delete(first)
    }
  }
  map.set(scope, value)
}

if (desktopLiteAvailable) {
  window.addEventListener('storage', (event) => {
    if (event.key?.startsWith(key)) {
      const scope = event.key.slice(key.length)
      marks.delete(scope)
      prefixes.delete(scope)
    } else if (event.key?.startsWith(lineKey)) {
      prefixes.delete(event.key.slice(lineKey.length))
    }
  })
}

function setLine(pane: string, prefix: number): void {
  if (prefixes.get(pane) === prefix) {
    return
  }
  put(prefixes, pane, prefix)
  try {
    window.localStorage.setItem(lineKey + pane, String(prefix))
  } catch {
    // This window still tracks the line; another one falls back to unknown.
  }
}

function lineOf(pane: string): number {
  const known = prefixes.get(pane)
  if (known !== undefined) {
    return known
  }
  try {
    const stored = window.localStorage.getItem(lineKey + pane)
    const prefix = stored === null ? Number.NaN : Number(stored)
    if (prefix === 0 || prefix === -1) {
      return prefix
    }
    if (Number.isInteger(prefix) && prefix > 0 && prefix <= 6) {
      return -1
    }
  } catch {
    // Fall through to what the input mark can tell.
  }
  // Typed in before the line was recorded: it may hold half a command. Never typed in: empty.
  return inputBoundary(pane) === 0 ? -1 : 0
}

export function inputBoundary(scope: string): number | undefined {
  const known = marks.get(scope)
  if (known !== undefined) {
    return known
  }
  try {
    const stored = window.localStorage.getItem(key + scope)
    return stored === null ? undefined : Number(stored)
  } catch {
    return 0
  }
}

export function markDeskInput(scope: string, clearedAt = 0): void {
  if (!desktopLiteAvailable || marks.get(scope) === clearedAt) {
    return
  }
  put(marks, scope, clearedAt)
  if (clearedAt && !scope.startsWith('agent-session:')) {
    setTimeout(() => {
      if (marks.get(scope) === clearedAt) {
        void import('./idle-attention')
          .then((m) => m.rememberClearReceipt(scope, clearedAt))
          .catch(() => {})
      }
    }, 350)
  }
  queueMicrotask(() => {
    if (marks.get(scope) === clearedAt) {
      try {
        window.localStorage.setItem(key + scope, String(clearedAt))
      } catch {
        // Keep the local guard even if browser storage is unavailable.
      }
    }
  })
}

// Pane → PTY of an unsent multi-line draft. Only presence is kept, never the text.
const heldDrafts = new Map<string, string>()
export function holdDeskDraft(pane: string, pty: string, text: string): void {
  if (text.trim()) {
    heldDrafts.set(pane, pty)
  } else if (heldDrafts.get(pane) === pty) {
    heldDrafts.delete(pane)
  }
}

export function deskDraftHeld(pane: string, pty: string): boolean {
  return heldDrafts.get(pane) === pty
}

/** Chat `/clear` starts the timer only once its Enter is in; a cancelled or uncertain send stays input. */
export function observeDeskChatCommand(
  pane: string | undefined,
  command: string,
  outcome: Promise<string> | undefined
): void {
  if (!desktopLiteAvailable || !pane || !outcome || command.trim() !== '/clear') {
    return
  }
  void outcome.then(
    (result) => {
      if (result === 'submitted') {
        markDeskInput(pane, Date.now())
      }
    },
    () => {}
  )
}

/** A line the draft box submitted outside the input path starts the next line empty. */
export function endDeskLine(pane: string): void {
  if (desktopLiteAvailable) {
    setLine(pane, 0)
  }
}

/** A path dropped or inserted straight into the PTY ends any `/clear` typed so far on that line. */
export function invalidateDeskLine(pane: string): void {
  if (!desktopLiteAvailable) {
    return
  }
  setLine(pane, -1)
  markDeskInput(pane, 0)
}

export function invalidateDeskLineForLeaf(tabId: string, leafId: string): void {
  try {
    invalidateDeskLine(makePaneKey(tabId, leafId))
  } catch {
    // A malformed pane key has no line to track.
  }
}

export function observeDeskTerminalInput(pane: string, data: string): void {
  if (!desktopLiteAvailable || !data) {
    return
  }
  const result = readClearInput(lineOf(pane), data)
  setLine(pane, result.prefix)
  markDeskInput(pane, result.cleared ? Date.now() : 0)
}

// Bytes the program asked xterm for, which no one typed and the reply matcher missed. The host
// counts unmatched bytes as input, so their shape (digits masked) tells which reply to teach it.
const untypedSeen = new Map<string, number>()
let untypedTotal = 0
/**
 * Escape structure only: digits become #, letters a, anything else outside ASCII *. A letter
 * that ends a sequence (before ESC, BEL or the end) stays, since it names the reply. Text that
 * does not start with ESC is never shown, only its length.
 */
export function untypedInputShape(data: string): string {
  if (!data.startsWith('\x1b')) {
    return `text:${data.length}`
  }
  const head = data.slice(0, 48)
  let shape = ''
  for (let i = 0; i < head.length; i += 1) {
    const c = head[i]!
    const code = c.charCodeAt(0)
    const next = head[i + 1]
    const ends = next === undefined || next === '\x1b' || next === '\x07'
    shape +=
      code === 0x1b
        ? 'E'
        : code < 0x20 || code === 0x7f
          ? '^'
          : code > 0x7e
            ? '*'
            : /[0-9]/.test(c)
              ? '#'
              : /[A-Za-z]/.test(c)
                ? ends && i > 0
                  ? c
                  : 'a'
                : c
  }
  return data.length > 48 ? `${shape}…` : shape
}

export function noteUntypedDeskInput(pane: string, data: string): void {
  const seen = untypedSeen.get(pane) ?? 0
  if (!desktopLiteAvailable || !data || seen >= 5 || untypedTotal >= 50) {
    return
  }
  put(untypedSeen, pane, seen + 1)
  untypedTotal += 1
  recordRendererCrashBreadcrumb('desk_untyped_input', {
    pane: pane.slice(-12),
    length: data.length,
    shape: untypedInputShape(data)
  })
}
