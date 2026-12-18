// Custom fork (UX-32): a project or project group header stands for the workspaces under it, so it
// can be dragged onto a secondary window like their cards. Only what the sidebar lists there on the
// header's own host counts: no archived workspace or folder, no hidden project, no bot home. A
// project brings every checkout of it on that host; a group, its folders and projects and those of
// its subgroups. A header whose id another host also uses is left out (nothing is collected), since
// a drop cannot tell which host's rows it carries.
import { useAppStore } from '@/store'
import { readHostBots } from '@/lib/bot-catalog-snapshot'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../shared/execution-host/execution-host'
import { getFolderWorkspaceHostId } from '../../../shared/folder-workspaces/folder-workspace-host-id'
import { isRepoHiddenFromProjects } from '../../../shared/project/catalog/hidden-projects'
import { getProjectIdentityKey } from '../../../shared/project/host-setup/project-host-setup-projection'
import type { Repo } from '../../../shared/repository/repo-types'
import type {
  ProjectWindowClaim,
  WorkspaceWindowClaim
} from '../../../shared/window-ownership/window-claims'
import { folderWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'

/** A dragged header: a project (repo) header, or a project group header. */
export type HeaderDrag =
  | { readonly project: ProjectWindowClaim }
  | {
      readonly projectGroupId: string
      /** In host sections, the section's host; null when not known. Absent without sections. */
      readonly sectionHostId?: string | null
    }

type State = ReturnType<typeof useAppStore.getState>

function worktreeCards(state: State, repo: Repo, hostId: ExecutionHostId): WorkspaceWindowClaim[] {
  if (isRepoHiddenFromProjects(repo)) {
    return []
  }
  return (state.worktreesByRepo?.[repo.id] ?? [])
    .filter((worktree) => !worktree.isArchived && (worktree.hostId ?? hostId) === hostId)
    .map((worktree) => ({
      kind: 'workspace',
      hostId,
      workspaceKey: worktree.id,
      ...(worktree.instanceId ? { instanceId: worktree.instanceId } : {})
    }))
}

function projectCards(state: State, project: ProjectWindowClaim): WorkspaceWindowClaim[] {
  const repos = state.repos ?? []
  const hostId = project.hostId ?? LOCAL_EXECUTION_HOST_ID
  const anchor = repos.find((repo) => repo.id === project.repoId)
  if (!anchor) {
    return []
  }
  const identity = getProjectIdentityKey(anchor)
  const checkouts = repos.filter((repo) => getProjectIdentityKey(repo) === identity)
  if (checkouts.some((repo) => getRepoExecutionHostId(repo) !== hostId)) {
    return []
  }
  return checkouts.flatMap((repo) => worktreeCards(state, repo, hostId))
}

function groupCards(
  state: State,
  groupId: string,
  sectionHostId: string | null | undefined
): WorkspaceWindowClaim[] {
  const groups = state.projectGroups ?? []
  const named = groups.filter((group) => group.id === groupId)
  const root = named[0]
  if (!root || named.length > 1) {
    return []
  }
  const hostId = getRepoExecutionHostId(root)
  // One group shows in every host section that lists its members; only its own host's counts.
  if (sectionHostId !== undefined && sectionHostId !== hostId) {
    return []
  }
  // The group and every group under it on its host.
  const tree = new Set([groupId])
  for (let grew = true; grew;) {
    grew = false
    for (const group of groups) {
      if (
        group.parentGroupId &&
        tree.has(group.parentGroupId) &&
        !tree.has(group.id) &&
        getRepoExecutionHostId(group) === hostId
      ) {
        tree.add(group.id)
        grew = true
      }
    }
  }
  const bots = new Set(readHostBots(hostId).map((bot) => folderWorkspaceKey(bot.folderWorkspaceId)))
  const cards: WorkspaceWindowClaim[] = []
  for (const workspace of state.folderWorkspaces ?? []) {
    const key = folderWorkspaceKey(workspace.id)
    if (
      !workspace.isArchived &&
      tree.has(workspace.projectGroupId) &&
      getFolderWorkspaceHostId(workspace, groups) === hostId &&
      !bots.has(key)
    ) {
      cards.push({ kind: 'workspace', hostId, workspaceKey: key })
    }
  }
  for (const repo of state.repos ?? []) {
    if (
      repo.projectGroupId &&
      tree.has(repo.projectGroupId) &&
      getRepoExecutionHostId(repo) === hostId
    ) {
      cards.push(...worktreeCards(state, repo, hostId))
    }
  }
  return cards
}

/** A dragged project header, named the way its own drop names the project. */
export function repoHeaderDrag(repo: Repo): HeaderDrag {
  return { project: { kind: 'project', hostId: getRepoExecutionHostId(repo), repoId: repo.id } }
}

/** The workspace cards a dragged header stands for; none when it is not clear which. */
export function headerCards(drag: HeaderDrag): WorkspaceWindowClaim[] {
  const state = useAppStore.getState()
  return 'project' in drag
    ? projectCards(state, drag.project)
    : groupCards(state, drag.projectGroupId, drag.sectionHostId)
}

let lastGroupDrag: Extract<HeaderDrag, { projectGroupId: string }> | null = null

/**
 * A dragged group header. With the sidebar in host sections, the section host is the root header's
 * (`rootHeaderHostId`); a nested header's is not known. Remembered for the release that ends it.
 */
export function groupHeaderDrag(groupId: string, rootHeaderHostId?: string): HeaderDrag {
  const sectioned =
    document.querySelector(
      '[data-root-project-header-host]:not([data-root-project-header-host=""])'
    ) !== null
  lastGroupDrag = sectioned
    ? { projectGroupId: groupId, sectionHostId: rootHeaderHostId || null }
    : { projectGroupId: groupId }
  return lastGroupDrag
}

/** The group drag the latest move described, for its release. */
export function groupDragOf(groupId: string): HeaderDrag {
  return lastGroupDrag?.projectGroupId === groupId ? lastGroupDrag : groupHeaderDrag(groupId)
}
