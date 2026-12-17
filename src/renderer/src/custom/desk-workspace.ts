import { useAppStore } from '@/store/index'
import { selectActiveProjectBadgeInfo } from '@/app-shell/chrome/CollapsedSidebarProjectBadge'
import { getEffectiveLayoutForWorktree } from '@/components/terminal/workspace-mounting/split-group-mount'

export function deskProject(id: string | null) {
  if (!id) {
    return 'Orca'
  }
  const { repos, worktreesByRepo, folderWorkspaces, projectGroups } = useAppStore.getState()
  const info = selectActiveProjectBadgeInfo({
    repos,
    worktreesByRepo,
    folderWorkspaces,
    projectGroups,
    activeWorktreeId: id,
    activeWorkspaceKey: null
  })
  return info ? [info.projectName, info.subLabel].filter(Boolean).join(' / ') : id
}

export function visibleLayout(id: string) {
  const state = useAppStore.getState()
  return getEffectiveLayoutForWorktree(
    id,
    state.layoutByWorktree,
    state.groupsByWorktree,
    state.activeGroupIdByWorktree
  )
}
