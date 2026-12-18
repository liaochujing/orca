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
import type { TabGroup } from '../../../shared/workspace-layout/tab-groups/tab-types'
import { locationOf } from './desk-navigation'
import { onTabsHydrated } from './tab-hydration-marks'
import {
  mergeSelection,
  parseRecord,
  restorePlan,
  selectionFor,
  type TabRecord,
  createRestoreGuard
} from './tab-selection-plan'

const PREFIX = 'orca.custom.tabSelection.v2:'
const KEEP_MS = 30 * 24 * 60 * 60_000
const SAVE_DELAY_MS = 500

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
  // Startup frames can still move a just-restored group (seen on the active group); until the user
  // acts in this window, such a move is undone and not recorded.
  const guard = createRestoreGuard()

  function save(): void {
    clearTimeout(timer)
    timer = undefined
    const state = useAppStore.getState()
    for (const worktreeId of held) {
      const key = keyOf(state, worktreeId)
      if (armAll || armed.has(worktreeId) || guard.holds(worktreeId) || !key) {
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

  /** Puts the workspace's groups back on the record; true when anything was activated. */
  function apply(state: State, worktreeId: string, key: string): boolean {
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
    return plan.length > 0
  }

  function restore(state: State, worktreeId: string, key: string): void {
    armed.delete(worktreeId)
    // A jump another window or the server asked for wins over the remembered tab.
    if (peekPendingFrameDrawnFollow(worktreeId)) {
      return
    }
    apply(state, worktreeId, key)
    guard.start(worktreeId)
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
    for (const worktreeId of guard.active()) {
      const latest = useAppStore.getState()
      const key = keyOf(latest, worktreeId)
      // Only a change that moved the window off its record is put back, and only a few times.
      const back = key && held.has(worktreeId) && guard.mayReapply(worktreeId)
      if (back && apply(latest, worktreeId, key)) {
        guard.reapplied(worktreeId)
      }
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
  window.addEventListener('pointerdown', guard.noteInput, true)
  window.addEventListener('keydown', guard.noteInput, true)
  queue()
  return () => {
    stopHydration()
    unsubscribe()
    unsubscribeOwnership()
    window.removeEventListener('pagehide', save)
    window.removeEventListener('pointerdown', guard.noteInput, true)
    window.removeEventListener('keydown', guard.noteInput, true)
    clearTimeout(timer)
  }
}
