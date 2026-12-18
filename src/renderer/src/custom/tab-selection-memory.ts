// Custom fork (BUG-3): which tab each split group of a paired server's workspace showed, put back
// after a restart. The server keeps a pick per device, but the desktop draws the workspace from its
// offline "last seen" copy, which selects every group's first tab, both at start and whenever a
// window reloads a workspace it gains, and then keeps what it shows when the server's frame
// arrives. Each main or workspace window records the groups it holds; whenever it starts holding a
// workspace (start, drag-in, creation) and after every reload of one, it puts those groups back
// before recording anything; what it then shows is reported to the server as any selection is.
// One record per workspace in this computer's localStorage, merged by group, so windows holding
// different groups of one workspace keep theirs; ids only. Tab windows are left out.
import { useAppStore } from '@/store/index'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import { getKnownExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import {
  currentWindowKey,
  subscribeWindowOwnershipSnapshot
} from '@/lib/workspace/ownership/window-ownership-client'
import { isTabWindow } from '@/lib/workspace/ownership/window-ownership-identity'
import { peekPendingFrameDrawnFollow } from '@/runtime/web-session-tabs-sync/frame-drawn/frame-drawn-follow-intent'
import type { Tab, TabGroup } from '../../../shared/workspace-layout/tab-groups/tab-types'
import { toHostSessionTabId } from '../../../shared/workspace-layout/terminal-surface-id'
import { locationOf } from './desk-navigation'
import { onTabsHydrated } from './tab-hydration-marks'

const PREFIX = 'orca.custom.tabSelection.v2:'
const KEEP_MS = 30 * 24 * 60 * 60_000
const SAVE_DELAY_MS = 500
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

function read(key: string): TabRecord | null {
  try {
    return parseRecord(window.localStorage.getItem(PREFIX + key))
  } catch {
    return null
  }
}

function write(key: string, record: TabRecord): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(record))
  } catch {
    // Storage full or unavailable: the next restart shows the server's pick, as before.
  }
}

function pruneOld(): void {
  try {
    const now = Date.now()
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const name = window.localStorage.key(i)
      if (!name?.startsWith(PREFIX)) {
        continue
      }
      if (now - (parseRecord(window.localStorage.getItem(name))?.at ?? 0) > KEEP_MS) {
        window.localStorage.removeItem(name)
      }
    }
  } catch {
    // Leave entries as they are; each stays well under a kilobyte.
  }
}

type State = ReturnType<typeof useAppStore.getState>

/** `<host>|<workspace>` for a paired server's workspace; null for any other. */
function keyOf(state: State, worktreeId: string): string | null {
  const first = state.unifiedTabsByWorktree[worktreeId]?.[0]
  const host = first?.executionHostId ?? getKnownExecutionHostIdForWorktree(state, worktreeId)
  return first && host?.startsWith('runtime:') ? `${host}|${worktreeId}` : null
}

/** The groups this window shows: one whose shown (or first) tab belongs to this window. */
function heldGroups(state: State, worktreeId: string): TabGroup[] {
  const tabs = state.unifiedTabsByWorktree[worktreeId] ?? []
  const byId = new Map(tabs.map((tab) => [tab.id, tab]))
  return (state.groupsByWorktree[worktreeId] ?? []).filter((group) => {
    const id = group.activeTabId ?? group.tabOrder.find((tabId) => byId.has(tabId))
    const tab = id ? byId.get(id) : undefined
    return tab !== undefined && locationOf(tab) !== null
  })
}

export function installTabSelectionMemory(): () => void {
  // A tab window holds single groups of a workspace whose others another window shows.
  if (isTabWindow()) {
    return () => {}
  }
  pruneOld()
  const windowKey = currentWindowKey()
  // Put back before anything is recorded: every workspace this window holds at install, each it
  // comes to hold (dragged in, created), and each a session read reloads.
  let armAll = true
  const armed = new Set<string>()
  // Paired-server workspaces with groups in this window as of the last pass.
  let held = new Set<string>()
  let queued = false
  let timer: ReturnType<typeof setTimeout> | undefined

  function save(): void {
    clearTimeout(timer)
    timer = undefined
    const state = useAppStore.getState()
    for (const worktreeId of held) {
      const key = keyOf(state, worktreeId)
      if (armAll || armed.has(worktreeId) || !key) {
        continue
      }
      const next = mergeSelection(
        read(key),
        windowKey,
        heldGroups(state, worktreeId),
        state.unifiedTabsByWorktree[worktreeId] ?? [],
        state.activeGroupIdByWorktree[worktreeId] ?? null,
        Date.now()
      )
      if (next) {
        write(key, next)
      }
    }
  }

  function restore(state: State, worktreeId: string, key: string): void {
    armed.delete(worktreeId)
    // A jump another window or the server asked for wins over the remembered tab.
    if (peekPendingFrameDrawnFollow(worktreeId)) {
      return
    }
    const groups = heldGroups(state, worktreeId)
    const plan = restorePlan(
      groups,
      state.unifiedTabsByWorktree[worktreeId] ?? [],
      state.activeGroupIdByWorktree[worktreeId] ?? null,
      selectionFor(read(key), windowKey, groups)
    )
    for (const tabId of plan) {
      useAppStore.getState().activateTab(tabId, {
        worktreeId,
        recordFocus: false,
        preservePreview: true
      })
    }
  }

  function pass(): void {
    queued = false
    const state = useAppStore.getState()
    const now = new Set<string>()
    for (const worktreeId of Object.keys(state.groupsByWorktree)) {
      if (keyOf(state, worktreeId) && heldGroups(state, worktreeId).length > 0) {
        now.add(worktreeId)
        if (armAll || !held.has(worktreeId)) {
          armed.add(worktreeId)
        }
      }
    }
    armAll = false
    held = now
    // Deleting the entry being visited is safe while iterating a Set.
    for (const worktreeId of armed) {
      const key = keyOf(state, worktreeId)
      if (!state.groupsByWorktree[worktreeId]) {
        armed.delete(worktreeId)
      } else if (key && held.has(worktreeId)) {
        restore(state, worktreeId, key)
      }
      // Otherwise another window's, or not drawn yet: it waits for this window to hold it.
    }
    timer ??= setTimeout(save, SAVE_DELAY_MS)
  }

  function queue(): void {
    if (!queued) {
      queued = true
      queueMicrotask(pass)
    }
  }

  const stopHydration = onTabsHydrated((worktreeIds) => {
    // Called before the reload lands: keep what the user picked a moment ago.
    save()
    if (worktreeIds === null) {
      armAll = true
    } else {
      for (const worktreeId of worktreeIds) {
        armed.add(worktreeId)
      }
    }
    queue()
  })
  const unsubscribe = subscribeAppStoreKeys(
    ['groupsByWorktree', 'activeGroupIdByWorktree', 'unifiedTabsByWorktree'],
    queue
  )
  // A window learns which workspaces it holds from its claims, which change outside the store.
  const unsubscribeOwnership = subscribeWindowOwnershipSnapshot(queue)
  window.addEventListener('pagehide', save)
  queue()
  return () => {
    stopHydration()
    unsubscribe()
    unsubscribeOwnership()
    window.removeEventListener('pagehide', save)
    clearTimeout(timer)
  }
}
