import { readHostBots } from '@/lib/bot-catalog-snapshot'
import { dropOutsideWindow } from '@/lib/workspace/ownership/window-drop'
import { useAppStore } from '@/store'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type {
  ProjectWindowClaim,
  WorkspaceWindowClaim
} from '../../../../../../shared/window-ownership/window-claims'
import { folderWorkspaceKey } from '../../../../../../shared/workspace/identity/workspace-scope'
import type { WindowDropPoint } from '../../../../../../shared/window-ownership/window-ownership-contracts'
import { dropWriteRows, type DraggedWorktreeCopies } from './dragged-worktree-copies'
import { moveSidebarClaims } from '@/custom/desk-drop'
import { moveProjectHeader } from '@/custom/desk-drop-headers'

// Custom desk-drop keeps upstream's new-window and way-back rules and adds joining another window.
function moveClaims(
  claims: (ProjectWindowClaim | WorkspaceWindowClaim)[],
  target: string | null,
  dropPoint: WindowDropPoint
) {
  return moveSidebarClaims(claims, target, dropPoint)
}

export function dropProjectOutsideWindow(event: PointerEvent, repo: Repo): boolean {
  return dropOutsideWindow(event, (target, point) =>
    moveProjectHeader(
      { kind: 'project', hostId: getRepoExecutionHostId(repo), repoId: repo.id },
      target,
      point
    )
  )
}

/** The window claims a sidebar card drag carries; null when one of the cards cannot change windows. */
export function sidebarWorkspaceClaims(
  copies: DraggedWorktreeCopies
): WorkspaceWindowClaim[] | null {
  const rows = dropWriteRows(useAppStore.getState(), copies)
  const claims: WorkspaceWindowClaim[] = []
  for (const copy of copies) {
    const row = rows.status(copy.id).find((candidate) => candidate.hostId === copy.hostId)
    if (!row || row.isArchived) {
      return null
    }
    const hostId = row.hostId ?? LOCAL_EXECUTION_HOST_ID
    if (readHostBots(hostId).some((bot) => folderWorkspaceKey(bot.folderWorkspaceId) === row.id)) {
      return null
    }
    claims.push({
      kind: 'workspace',
      hostId,
      workspaceKey: row.id,
      ...(row.instanceId ? { instanceId: row.instanceId } : {})
    })
  }
  return claims
}

export function dropWorkspacesOutsideWindow(
  event: PointerEvent,
  copies: DraggedWorktreeCopies
): boolean {
  return dropOutsideWindow(event, (target, point) => {
    const claims = sidebarWorkspaceClaims(copies)
    return claims ? moveClaims(claims, target, point) : undefined
  })
}
