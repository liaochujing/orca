import { useAppStore } from '@/store/index'
import { buildTabWindowMenuModel } from '@/components/tab-bar/pane-actions/tab-window-menu-model'
import { getWindowOwnershipSnapshot } from '@/lib/workspace/ownership/window-ownership-client'
import { moveTabsToWindow } from '@/lib/workspace/ownership/tab-window-moves'
import type { DeskQuery } from '../../../shared/window-ownership/desktop-tools'
import { locationOf } from './desk-navigation'

export async function moveFromHere({
  location,
  destination
}: Extract<DeskQuery, { kind: 'move' }>) {
  const { worktreeId, tabId, createdAt, host } = location
  const state = useAppStore.getState()
  const tab = state.unifiedTabsByWorktree[worktreeId]?.find(
    (t) => t.id === tabId && t.createdAt === createdAt
  )
  if (!tab || locationOf(tab)?.host !== host) {
    return false
  }
  const model = buildTabWindowMenuModel(getWindowOwnershipSnapshot(), {
    scope: 'tab',
    worktreeId,
    tabId,
    groupId: tab.groupId
  })
  if (
    !model ||
    model.workspace.hostId !== host ||
    !model.destinations.some((d) => d.windowKey === destination)
  ) {
    return false
  }
  return (await moveTabsToWindow(model.workspace, [tabId], destination)).ok
}
