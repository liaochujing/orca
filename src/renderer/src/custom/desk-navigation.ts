import { desktopCopy } from '@/custom/desktop-copy'
import { deskProject, visibleLayout } from './desk-workspace'
import { resolveSplitPaneAccentsByGroupId } from '@/components/tab-group/panel/split-pane-accent-colors'
import { groupIds } from './layout-model'
import { shownLayout } from './window-arrangement'
import { useAppStore } from '@/store/index'
import { appStoreActions } from '@/store/actions'
import { readLiveRuntimePaneTitlesRecord } from '@/store/keyed-subscriptions/live-tab-title-store'
import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { getStructuredChatTabNames } from '@/runtime/native-chat/naming/structured-chat-name-observation'
import { buildDashboardSnapshot } from '@/components/dashboard/snapshot/build-dashboard-snapshot'
import { revealDashboardAgent } from '@/components/dashboard/navigation/reveal-dashboard-agent'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { getKnownExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import {
  currentWindowKey,
  focusWindowByKey,
  isTabOwnedByThisWindow
} from '@/lib/workspace/ownership/window-ownership-client'
import { toast } from 'sonner'
import type {
  DeskLocation,
  DeskQuery,
  DeskView,
  DeskTask,
  DeskTab,
  DeskWindow
} from '../../../shared/window-ownership/desktop-tools'
import type { Tab } from '../../../shared/workspace-layout/tab-groups/tab-types'
import { askWindow, deskWindows } from './desk-requests'
import { readOrigin, setOrigin } from './return-point'
import { liveTerminals } from './terminal-registry'
import { deskPanelOpen } from './DeskPanel'

export function locationOf(tab: Tab, leafId: string | null = null): DeskLocation | null {
  const state = useAppStore.getState()
  const host =
    tab.executionHostId ??
    (tab.worktreeId === state.activeWorktreeId ? state.activeWorkspaceExecutionHostId : null) ??
    getKnownExecutionHostIdForWorktree(state, tab.worktreeId)
  if (!host || !isTabOwnedByThisWindow(tab.worktreeId, tab.id, host)) {
    return null
  }
  return {
    key: currentWindowKey(),
    worktreeId: tab.worktreeId,
    host,
    tabId: tab.id,
    leafId,
    createdAt: tab.createdAt,
    title: tab.customLabel || tab.generatedLabel || tab.label
  }
}
export function currentLocation(): DeskLocation | null {
  const state = useAppStore.getState()
  const id = state.activeWorktreeId
  if (!id) {
    return null
  }
  const groups = state.groupsByWorktree[id] ?? []
  const group = groups.find((g) => g.id === state.activeGroupIdByWorktree[id]) ?? groups[0]
  const tab = state.unifiedTabsByWorktree[id]?.find((t) => t.id === group?.activeTabId)
  if (!tab) {
    return null
  }
  const active =
    tab.contentType === 'terminal'
      ? liveTerminals().find(
          (t) =>
            t.context.worktreeId === id &&
            t.context.tabId === tab.entityId &&
            t.context.managerRef.current?.getActivePane()?.leafId === t.pane.leafId
        )
      : null
  const where = locationOf(tab, active?.pane.leafId ?? null)
  const buffer = active?.pane.terminal.buffer.active
  if (where && buffer && buffer.viewportY < buffer.baseY) {
    where.scroll = buffer.viewportY
  }
  return where
}
export function taskSnapshot(): DeskView {
  const state = useAppStore.getState()
  const snapshot = buildDashboardSnapshot(
    {
      ...state,
      runtimePaneTitlesByTabId: readLiveRuntimePaneTitlesRecord(state.runtimePaneTitlesByTabId),
      runtimeStatusByEnvironmentId: readRuntimeStatuses(),
      chatNames: getStructuredChatTabNames()
    },
    Date.now(),
    { includeFilterOptions: false }
  )
  const tasks: DeskTask[] = []
  const byWorkspace = new Map<string, Map<string, Tab>>()
  for (const row of snapshot.cards) {
    let tabs = byWorkspace.get(row.worktreeId)
    if (!tabs) {
      tabs = new Map()
      for (const t of state.unifiedTabsByWorktree[row.worktreeId] ?? []) {
        tabs.set(t.id, t)
        if (t.contentType === 'terminal') {
          tabs.set(t.entityId, t)
        }
      }
      byWorkspace.set(row.worktreeId, tabs)
    }
    const tab = tabs.get(row.tabId)
    if (!tab) {
      continue
    }
    const location = locationOf(tab, row.leafId)
    if (!location || (row.executionHostId && row.executionHostId !== location.host)) {
      continue
    }
    location.title = tab.customLabel || row.conversationName || row.task || location.title
    tasks.push({
      location,
      project: [...new Set([row.repoName, row.worktreeName].filter(Boolean))].join(' / '),
      agent: row.agentType,
      bucket: row.bucket,
      detail: (row.askSummary || row.lastAgentMessage || row.lastUserMessage || '').slice(0, 180),
      since: row.stateChangedAt || row.startedAt
    })
  }
  const id = state.activeWorktreeId
  const project = deskProject(id)
  const raw = id ? visibleLayout(id) : null
  const tree = id && raw ? shownLayout(id, raw) : undefined
  const palette = resolveSplitPaneAccentsByGroupId(tree)
  const groups = id
    ? (state.groupsByWorktree[id] ?? []).map((g) => {
        const owned = (state.unifiedTabsByWorktree[id] ?? []).filter((t) => t.groupId === g.id)
        const tabs = owned
          .sort((a, b) => g.tabOrder.indexOf(a.id) - g.tabOrder.indexOf(b.id))
          .flatMap((tab) => {
            const location = locationOf(tab)
            return location ? [location] : []
          })
        return { id: g.id, active: g.activeTabId, color: palette.get(g.id)?.id, tabs }
      })
    : []
  if (tree) {
    const order = groupIds(tree)
    groups.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  }
  const tabs: DeskTab[] = []
  const visible = new Set(groups.map((group) => group.active))
  for (const [workspace, entries] of Object.entries(state.unifiedTabsByWorktree)) {
    if (!entries?.length) {
      continue
    }
    const name = workspace === id ? project : deskProject(workspace)
    for (const tab of entries) {
      const location = locationOf(tab)
      if (location) {
        tabs.push({
          location,
          project: name,
          kind: tab.contentType,
          lastFocusedAt: tab.lastFocusedAt ?? tab.createdAt,
          visible: state.activeView === 'terminal' && workspace === id && visible.has(tab.id)
        })
      }
    }
  }
  return { tasks, tabs, current: currentLocation(), project, tree, groups }
}
export function samePlace(a: DeskLocation | null, b: DeskLocation | null) {
  return (
    a &&
    b &&
    a.key === b.key &&
    a.worktreeId === b.worktreeId &&
    a.tabId === b.tabId &&
    a.createdAt === b.createdAt &&
    a.host === b.host &&
    (!a.leafId || !b.leafId || a.leafId === b.leafId)
  )
}
function revealDeskLocation(location: DeskLocation) {
  const { worktreeId, tabId, host, leafId, createdAt, scroll } = location
  const state = useAppStore.getState()
  const tab = state.unifiedTabsByWorktree[worktreeId]?.find(
    (t) => t.id === tabId && t.createdAt === createdAt
  )
  if (!tab || locationOf(tab)?.host !== host || location.key !== currentWindowKey()) {
    return false
  }
  if (tab.contentType === 'terminal' || tab.contentType === 'agent-session') {
    const ok = revealDashboardAgent({
      repoId: '',
      worktreeId,
      executionHostId: host,
      tabId: tab.contentType === 'terminal' ? tab.entityId : tab.id,
      leafId
    })
    if (ok && scroll !== undefined) {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const live = liveTerminals().find(
            (t) =>
              t.context.tabId === tab.entityId &&
              t.context.worktreeId === worktreeId &&
              t.pane.leafId === leafId
          )
          if (live && samePlace(currentLocation(), location)) {
            live.pane.terminal.scrollToLine(scroll)
          }
        })
      )
    }
    return ok
  }
  if (activateAndRevealWorkspace(worktreeId, { executionHostId: host }) === false) {
    return false
  }
  appStoreActions.activateTab(tabId, { worktreeId })
  return true
}
export function navigationQuery(q: Extract<DeskQuery, { kind: 'snapshot' | 'visit' }>) {
  if (q.kind === 'snapshot') {
    return taskSnapshot()
  }
  if (deskPanelOpen() || !revealDeskLocation(q.location)) {
    return false
  }
  setOrigin(q.back)
  return true
}
export async function visitDeskLocation(location: DeskLocation, returning = false) {
  const back = returning ? null : (readOrigin() ?? currentLocation())
  const ok = await askWindow(location.key, {
    kind: 'visit',
    location,
    back: samePlace(back, location) ? null : back
  })
  if (ok !== true) {
    toast.error(desktopCopy('busy'))
    if (returning) {
      setOrigin(null)
    }
    return
  }
  if (location.key !== currentWindowKey()) {
    setOrigin(null)
    if (!(await focusWindowByKey(location.key).catch(() => false))) {
      toast.error(desktopCopy('manualFocus'))
    }
  }
}
export type WindowView = { win: DeskWindow; view: DeskView | null }
export async function allViews(): Promise<WindowView[]> {
  const windows = await deskWindows()
  return Promise.all(
    windows.map(async (win) => {
      const result = await askWindow(win.key, { kind: 'snapshot' })
      return {
        win,
        view: result && typeof result === 'object' && 'tasks' in result ? result : null
      }
    })
  )
}
