import { resolveSplitPaneAccentsByGroupId } from '@/components/tab-group/panel/split-pane-accent-colors'
import { deskProject, visibleLayout } from './desk-workspace'
import { useAppStore } from '@/store/index'
import { appStoreActions } from '@/store/actions'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/workspace/ownership/resolved-worktree-execution-host'
import { workspaceRefForRenderer } from '@/lib/workspace/ownership/window-ownership-client'
import {
  dropTabThroughLayoutOwner,
  applyTabDropAsToday,
  type TabDrop
} from '@/runtime/workspace-layout/commands/tab-group-layout-owner-commands'
import { waitForEmptyGroupCreated } from '@/runtime/workspace-layout/commands/empty-group-layout-owner'
import type { DeskLayout, DeskQuery } from '../../../shared/window-ownership/desktop-tools'
import { assignSlots, validShape, groupIds, rebind, samePaneContents } from './layout-model'
import {
  shownLayout,
  arrange,
  applying,
  shapeOf,
  rememberShape,
  lastShape
} from './window-arrangement'

function activeWorkspace(id: string) {
  const state = useAppStore.getState()
  const host =
    getResolvedExecutionHostIdForWorktree(state, id) ?? state.activeWorkspaceExecutionHostId
  return host ? workspaceRefForRenderer(id, host) : null
}

export function captureLayout(): DeskLayout | null {
  const state = useAppStore.getState()
  const id = state.activeWorktreeId
  if (!id || state.activeView !== 'terminal') {
    return null
  }
  const tree = visibleLayout(id)
  const ref = activeWorkspace(id)
  if (!ref || !tree) {
    return null
  }
  const scope = JSON.stringify([ref.hostId, ref.workspaceKey])
  const shape = shapeOf(id, shownLayout(id, tree))
  const groups = state.groupsByWorktree[id] ?? []
  if (
    !validShape(shape) ||
    groupIds(tree).length !== groups.length ||
    groups.some((g) => !groupIds(tree).includes(g.id))
  ) {
    return null
  }
  return { scope, shape }
}

const SEAM_LAYOUT_MOVE_FIELDS = ['groupsByWorktree', 'unifiedTabsByWorktree'] as const
async function moveTab(id: string, tabId: string, groupId: string) {
  const drop: TabDrop = { kind: 'move', tabId, groupId }
  const moved = () =>
    useAppStore
      .getState()
      .unifiedTabsByWorktree[id]?.some((t) => t.id === tabId && t.groupId === groupId)
  if (moved()) {
    return
  }
  const accepted = await new Promise<boolean>((resolve) => {
    const finish = (ok: boolean) => {
      unsubscribe()
      clearTimeout(timer)
      resolve(ok)
    }
    const check = () => {
      if (moved()) {
        finish(true)
      }
    }
    const timer = setTimeout(() => finish(false), 5000)
    const unsubscribe = subscribeAppStoreKeys(SEAM_LAYOUT_MOVE_FIELDS, check)
    const sent = dropTabThroughLayoutOwner(id, drop, {
      refused: () => finish(false),
      moveHere: (move) => {
        move()
        check()
      }
    })
    if (!sent && !applyTabDropAsToday(id, drop)) {
      finish(false)
    }
    check()
  })
  if (!accepted) {
    throw new Error('标签移动未确认，请重新检查分屏')
  }
}

type Restore = Extract<DeskQuery, { kind: 'restore' }>
function readCurrent(id: string, scope: string) {
  const layout = captureLayout()
  if (!layout || layout.scope !== scope || id !== useAppStore.getState().activeWorktreeId) {
    throw new Error('工作区已切换')
  }
  return layout.shape
}
async function reconcileGroups(id: string, request: Restore) {
  const { expected, shape: target } = request
  const current = () => readCurrent(id, expected.scope)
  const slots = assignSlots(target, expected.shape)
  const oldIds = groupIds(expected.shape.tree)
  const anchor = oldIds[0]!
  for (let index = 0; index < slots.length; index++) {
    if (slots[index]) {
      continue
    }
    current()
    const newId = appStoreActions.createEmptySplitGroup(id, anchor, 'right', {
      activate: false,
      landing: true
    })
    if (!newId || !(await waitForEmptyGroupCreated(newId))) {
      throw new Error('创建分屏未确认')
    }
    slots[index] = newId
  }
  const assigned = slots.filter((key): key is string => !!key)
  const known = new Set(expected.shape.tabs.flat())
  const destination = new Map<string, string>()
  if (!request.template) {
    target.tabs.forEach((tabs, index) => {
      for (const tab of tabs) {
        if (known.has(tab)) {
          destination.set(tab, assigned[index]!)
        }
      }
    })
  }
  const live = () => {
    const shape = current()
    return groupIds(shape.tree).map((key, i) => ({
      id: key,
      tabOrder: shape.tabs[i]!,
      selected: useAppStore.getState().groupsByWorktree[id]?.find((g) => g.id === key)?.activeTabId
    }))
  }
  for (const key of oldIds.filter((k) => !assigned.includes(k))) {
    current()
    const surplus = expected.shape.tabs[oldIds.indexOf(key)]
    for (const tab of surplus ?? []) {
      current()
      if (!known.has(tab)) {
        throw new Error('标签已改变')
      }
      await moveTab(id, tab, destination.get(tab) ?? assigned[0]!)
    }
    if (
      live().some((g) => g.id === key) &&
      !useAppStore.getState().unifiedTabsByWorktree[id]?.some((t) => t.groupId === key)
    ) {
      appStoreActions.closeEmptyGroup(id, key)
    }
  }
  // Only move from groups that keep another tab. A sole tab can otherwise retire its entire group.
  for (const key of assigned) {
    current()
    const group = live().find((g) => g.id === key)
    if (!group) {
      throw new Error('目标分屏不可用')
    }
    if (group.tabOrder.length) {
      continue
    }
    const source =
      live().find(
        (g) => g.tabOrder.length > 1 && g.tabOrder.some((t) => destination.get(t) === key)
      ) ??
      live()
        .filter((g) => g.tabOrder.length > 1)
        .sort((a, b) => b.tabOrder.length - a.tabOrder.length)[0]
    const tab =
      source?.tabOrder.find((t) => destination.get(t) === key) ??
      source?.tabOrder.findLast((t) => known.has(t) && t !== source.selected)
    if (tab) {
      await moveTab(id, tab, key)
    }
  }
  for (const [tab, to] of destination) {
    const source = useAppStore
      .getState()
      .groupsByWorktree[id]?.find((g) => g.tabOrder.includes(tab))
    if (source && source.id !== to) {
      current()
    }
    if (source && source.id !== to && source.tabOrder.length > 1) {
      await moveTab(id, tab, to)
    }
  }
  const after = current()
  const ids = groupIds(after.tree)
  const finalTabs = new Set(after.tabs.flat())
  if (
    ids.length !== assigned.length ||
    !assigned.every((k) => ids.includes(k)) ||
    known.size !== finalTabs.size ||
    [...known].some((t) => !finalTabs.has(t))
  ) {
    throw new Error('布局变化，请核实标签')
  }
  arrange(id, rebind(target.tree, assigned))
}
export async function layoutQuery(q: Extract<DeskQuery, { kind: 'layout' | 'restore' }>) {
  const active = captureLayout()
  if (q.kind === 'layout') {
    const state = useAppStore.getState()
    const id = state.activeWorktreeId
    if (!active || !id || applying.has(id)) {
      return false
    }
    const groups = state.groupsByWorktree[id] ?? []
    const palette = resolveSplitPaneAccentsByGroupId(active.shape.tree)
    const focus = groups.find((g) => g.id === state.activeGroupIdByWorktree[id]) ?? groups[0]
    const workspace = activeWorkspace(id)
    if (!workspace) {
      return false
    }
    return {
      state: active,
      project: deskProject(id),
      workspace,
      focus: focus?.id ?? null,
      activeTab: focus?.activeTabId ?? null,
      undo: lastShape(id),
      panes: groups.map(({ id: key, activeTabId: selected }) => {
        const tab = state.unifiedTabsByWorktree[id]?.find((t) => t.id === selected)
        return {
          id: key,
          color: palette.get(key)?.id,
          title: tab?.customLabel || tab?.generatedLabel || tab?.label || ''
        }
      })
    }
  }
  const id = useAppStore.getState().activeWorktreeId
  if (
    !active ||
    !id ||
    applying.has(id) ||
    !validShape(q.shape) ||
    JSON.stringify(active) !== JSON.stringify(q.expected)
  ) {
    return false
  }
  applying.add(id)
  try {
    // Swaps and their undo must not fill an empty pane or move a tab through the server.
    if (!q.template && samePaneContents(active.shape, q.shape)) {
      arrange(id, q.shape.tree)
    } else {
      await reconcileGroups(id, q)
    }
    if (q.win && !(await window.api.ownership?.deskBounds?.(q.win))) {
      return false
    }
    return true
  } finally {
    applying.delete(id)
    rememberShape(id, active.shape)
  }
}
