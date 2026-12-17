import React from 'react'
import { CornerUpLeft } from 'lucide-react'
import { toast } from 'sonner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAppStore } from '@/store/index'
import {
  currentWindowKey,
  isWorkspaceWindow,
  releaseWindowItem,
  useWindowOwnershipSnapshot
} from '@/lib/workspace/ownership/window-ownership-client'
import {
  isNonFloatingWindowClaim,
  type WindowOwnershipSnapshot,
  type WorkspaceWindowClaim
} from '../../../shared/window-ownership/window-claims'
import { getRepoIdFromWorktreeId } from '../../../shared/worktree/id'
import { getRepoExecutionHostId } from '../../../shared/execution-host/execution-host'
import { skipClosedScreen, unskipClosedScreen } from './closed-screens'
import { moveDestinationsOf, projectWindowOf } from './desk-drop'
import { useDropCopy } from './desk-drop-copy'

/** The workspace claims this window holds itself; lineage children ride on their parent's claim. */
export function ownWorkspaceClaims(
  snapshot: WindowOwnershipSnapshot,
  windowKey: string
): WorkspaceWindowClaim[] {
  const claims = snapshot.claims.find((entry) => entry.windowKey === windowKey)?.claims ?? []
  return claims.filter(
    (claim): claim is WorkspaceWindowClaim =>
      claim.kind === 'workspace' && isNonFloatingWindowClaim(claim)
  )
}

/** In a popped-out workspace window, sends one card back while the others stay. */
export function ReturnHomeButton({
  worktreeId,
  hostId
}: {
  worktreeId: string
  hostId: string | null | undefined
}): React.JSX.Element | null {
  const snapshot = useWindowOwnershipSnapshot()
  const word = useDropCopy()
  const repos = useAppStore((s) => s.repos)
  if (!isWorkspaceWindow()) {
    return null
  }
  const key = currentWindowKey()
  const own = ownWorkspaceClaims(snapshot, key)
  const claim = own.find(
    (candidate) => candidate.workspaceKey === worktreeId && (!hostId || candidate.hostId === hostId)
  )
  if (!claim) {
    return null
  }
  const last = own.length === 1
  const repoId = projectWindowOf(claim) ? getRepoIdFromWorktreeId(claim.workspaceKey) : null
  const repoName = repoId
    ? repos.find((repo) => repo.id === repoId && getRepoExecutionHostId(repo) === claim.hostId)
        ?.displayName
    : undefined
  const back = moveDestinationsOf(claim, repoName ?? '')?.destinations[0]
  const tip =
    back && back.kind !== 'main'
      ? `${word('returnTo')} ${back.label || word('returnProjectWindow')}`
      : word(last ? 'returnHomeLast' : 'returnHome')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={tip}
          data-return-home=""
          className="inline-flex size-4 shrink-0 items-center justify-center rounded-[4px] text-muted-foreground hover:bg-accent hover:text-foreground"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            if (last) {
              // Closing by choice: no offer to bring this window back.
              skipClosedScreen(key)
            }
            void releaseWindowItem(key, claim)
              .then((ok) => {
                if (!ok) {
                  unskipClosedScreen(key)
                  toast.error(word('returnFailed'))
                }
              })
              .catch(() => {
                unskipClosedScreen(key)
                toast.error(word('returnFailed'))
              })
          }}
        >
          <CornerUpLeft className="size-3" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        {tip}
      </TooltipContent>
    </Tooltip>
  )
}
