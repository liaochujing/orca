// Custom fork (BUG-3): what tab-selection-memory.ts records per workspace and how it puts a
// window's split groups back on it. Pure: ids in, ids out.
import type { Tab, TabGroup } from '../../../shared/workspace-layout/tab-groups/tab-types'
import { toHostSessionTabId } from '../../../shared/workspace-layout/terminal-surface-id'

const GROUP_LIMIT = 64

/** The group to end active, and each group's active tab by the host's tab id. */
export type TabSelection = { g: string | null; t: Record<string, string> }
/** A workspace's record: each group's tab, and the active group per window. */
export type TabRecord = { t: Record<string, string>; g: Record<string, string>; at: number }
type GroupLike = Pick<TabGroup, 'id' | 'activeTabId' | 'tabOrder'>
type TabLike = Pick<Tab, 'id' | 'entityId' | 'contentType'>

/** The host's id for a tab, the same whether the desktop drew it from its offline copy or a frame. */
export function hostTabKey(tab: TabLike): string {
  const id = tab.contentType === 'terminal' && tab.entityId ? tab.entityId : tab.id
  return toHostSessionTabId(id).split('::')[0] ?? id
}

/** The record after `windowKey`, which shows these groups, saved them; null when nothing changed. */
export function mergeSelection(
  record: TabRecord | null,
  windowKey: string,
  groups: readonly GroupLike[],
  tabs: readonly TabLike[],
  activeGroupId: string | null,
  now: number
): TabRecord | null {
  const byId = new Map(tabs.map((tab) => [tab.id, tab]))
  const t = { ...record?.t }
  let changed = false
  for (const group of groups) {
    const tab = group.activeTabId ? byId.get(group.activeTabId) : undefined
    if (tab) {
      const key = hostTabKey(tab)
      changed ||= t[group.id] !== key
      // Re-set so the newest groups sort last and the oldest fall off the limit first.
      delete t[group.id]
      t[group.id] = key
    }
  }
  const ids = Object.keys(t)
  for (const id of ids.slice(0, Math.max(0, ids.length - GROUP_LIMIT))) {
    delete t[id]
  }
  const g = { ...record?.g }
  if (activeGroupId && groups.some((group) => group.id === activeGroupId)) {
    changed ||= g[windowKey] !== activeGroupId
    g[windowKey] = activeGroupId
  }
  return changed && Object.keys(t).length > 0 ? { t, g, at: now } : null
}

/** What this window should show: its own active group, else one another window left active here. */
export function selectionFor(
  record: TabRecord | null,
  windowKey: string,
  groups: readonly GroupLike[]
): TabSelection | null {
  if (!record) {
    return null
  }
  const held = new Set(groups.map((group) => group.id))
  const own = record.g[windowKey]
  const g =
    own && held.has(own) ? own : (Object.values(record.g).find((id) => held.has(id)) ?? null)
  return { g, t: record.t }
}

/** The tabs to activate, in order, so each group shows its saved tab and the saved group is active. */
export function restorePlan(
  groups: readonly GroupLike[],
  tabs: readonly TabLike[],
  activeGroupId: string | null,
  saved: TabSelection | null
): string[] {
  if (!saved) {
    return []
  }
  const byId = new Map(tabs.map((tab) => [tab.id, tab]))
  const pick = (group: GroupLike) => {
    const want = saved.t[group.id]
    return want
      ? group.tabOrder.find((id) => {
          const tab = byId.get(id)
          return tab !== undefined && hostTabKey(tab) === want
        })
      : undefined
  }
  // Activating a tab also activates its group, so the group meant to end active goes last.
  const last =
    groups.find((group) => group.id === saved.g) ??
    groups.find((group) => group.id === activeGroupId)
  const plan: string[] = []
  for (const group of groups) {
    const id = group === last ? undefined : pick(group)
    if (id && id !== group.activeTabId) {
      plan.push(id)
    }
  }
  const finalId = last ? (pick(last) ?? last.activeTabId) : null
  if (
    last &&
    finalId &&
    (plan.length > 0 || finalId !== last.activeTabId || last.id !== activeGroupId)
  ) {
    plan.push(finalId)
  }
  return plan
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function strings(value: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (isRecord(value)) {
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === 'string') {
        out[key] = item
      }
    }
  }
  return out
}

export function parseRecord(raw: string | null): TabRecord | null {
  const value: unknown = raw ? JSON.parse(raw) : null
  if (!isRecord(value) || !isRecord(value.t)) {
    return null
  }
  return {
    t: strings(value.t),
    g: strings(value.g),
    at: typeof value.at === 'number' ? value.at : 0
  }
}

/** How long after a restore a change nobody in this window asked for is undone, and how often. */
export const GUARD_MS = 8_000
export const GUARD_REAPPLIES = 3

export type RestoreGuard = {
  /** A workspace was just put back on its record. */
  start: (worktreeId: string) => void
  /** The user pressed a key or the pointer in this window: from now on every change is theirs. */
  noteInput: () => void
  /** Whether the workspace is still guarded: its changes are neither recorded nor kept. */
  holds: (worktreeId: string) => boolean
  mayReapply: (worktreeId: string) => boolean
  reapplied: (worktreeId: string) => void
  active: () => string[]
}

/**
 * Startup frames can still move a just-restored group back to the server's pick (seen on the
 * workspace's active group). Until the user acts in the window or the guard runs out, such a move
 * is undone, at most a few times so a server that insists is not fought forever.
 */
export function createRestoreGuard(clock: () => number = Date.now): RestoreGuard {
  const guarded = new Map<string, { since: number; count: number }>()
  let lastInputAt = Number.NEGATIVE_INFINITY
  const holds = (worktreeId: string): boolean => {
    const entry = guarded.get(worktreeId)
    if (entry && lastInputAt < entry.since && clock() - entry.since < GUARD_MS) {
      return true
    }
    guarded.delete(worktreeId)
    return false
  }
  return {
    start: (worktreeId) => {
      guarded.set(worktreeId, { since: clock(), count: 0 })
    },
    noteInput: () => {
      lastInputAt = clock()
    },
    holds,
    mayReapply: (worktreeId) =>
      holds(worktreeId) && (guarded.get(worktreeId)?.count ?? GUARD_REAPPLIES) < GUARD_REAPPLIES,
    reapplied: (worktreeId) => {
      const entry = guarded.get(worktreeId)
      if (entry) {
        entry.count += 1
      }
    },
    active: () => [...guarded.keys()].filter(holds)
  }
}
