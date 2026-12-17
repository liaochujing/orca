import { toast } from 'sonner'
import {
  claimWindowItems,
  currentWindowKey,
  getWindowOwnershipSnapshot,
  ownerWindowKeyOfWorkspace,
  releaseWindowItems
} from '@/lib/workspace/ownership/window-ownership-client'
import {
  MAIN_WINDOW_KEY,
  isNonFloatingWindowClaim,
  type WindowClaim,
  type WindowOwnershipSnapshot,
  type WorkspaceWindowClaim
} from '../../../shared/window-ownership/window-claims'
import type {
  ClaimResult,
  WindowDropPoint
} from '../../../shared/window-ownership/window-ownership-contracts'
import { getRepoIdFromWorktreeId } from '../../../shared/worktree/id'
import { desktopCopy } from './desktop-copy'

type DropResult = ClaimResult | boolean

function primaryClaim(snapshot: WindowOwnershipSnapshot, target: string): WindowClaim | undefined {
  return snapshot.claims.find((entry) => entry.windowKey === target)?.claims[0]
}

function workspaceClaims(claims: readonly WindowClaim[]): claims is WorkspaceWindowClaim[] {
  return claims.length > 0 && claims.every((claim) => claim.kind === 'workspace')
}

/** Only a popped-out workspace window keeps more workspaces; project, bot and tab windows hold one item. */
export function windowTakesWorkspaces(
  snapshot: WindowOwnershipSnapshot,
  target: string,
  claims: readonly WindowClaim[]
): boolean {
  const first = primaryClaim(snapshot, target)
  return (
    target !== MAIN_WINDOW_KEY &&
    workspaceClaims(claims) &&
    first?.kind === 'workspace' &&
    isNonFloatingWindowClaim(first)
  )
}

/**
 * Workspaces of a project another window holds return there when released, as the context menu's
 * Move to Window does; a mixed secondary window has no single parent for upstream's drop to read.
 */
export function windowHoldsTheirProject(
  snapshot: WindowOwnershipSnapshot,
  target: string,
  claims: readonly WindowClaim[]
): boolean {
  const first = primaryClaim(snapshot, target)
  return (
    first?.kind === 'project' &&
    workspaceClaims(claims) &&
    claims.every(
      (claim) =>
        claim.hostId === first.hostId &&
        claim.workspaceKey.includes('::') &&
        getRepoIdFromWorktreeId(claim.workspaceKey) === first.repoId
    )
  )
}

// Main seeds the view only of a window it opens; an open one keeps its workspace until told.
async function claimAndShow(
  claims: readonly WorkspaceWindowClaim[],
  target: string,
  dropPoint: WindowDropPoint
): Promise<ClaimResult> {
  const result = await claimWindowItems(claims, { windowKey: target }, { dropPoint, select: true })
  const ownership = window.api?.ownership
  if (!result.ok || !ownership) {
    return result
  }
  try {
    // Main may skip or fold a card (archived, a child following its parent); show one it kept.
    const snapshot = await ownership.get()
    const shown = claims.find(
      (claim) => ownerWindowKeyOfWorkspace(claim.workspaceKey, claim.hostId, snapshot) === target
    )
    if (shown) {
      await ownership.select(
        { hostId: shown.hostId, workspaceKey: shown.workspaceKey },
        { focus: true }
      )
    }
  } catch {
    // The move itself succeeded; the target window is focused and lists the card.
  }
  return result
}

/**
 * A sidebar card released over another Orca window joins that window and is shown there, so a
 * secondary screen can switch between the workspaces dragged onto it. Main is left to the release
 * path upstream already offers.
 */
export function dropIntoWindow(
  claims: readonly WindowClaim[],
  target: string,
  dropPoint: WindowDropPoint
): Promise<DropResult> | undefined {
  if (target === MAIN_WINDOW_KEY) {
    return undefined
  }
  const snapshot = getWindowOwnershipSnapshot()
  if (currentWindowKey() !== MAIN_WINDOW_KEY && windowHoldsTheirProject(snapshot, target, claims)) {
    return releaseWindowItems(claims)
  }
  if (!workspaceClaims(claims) || !windowTakesWorkspaces(snapshot, target, claims)) {
    toast.error(desktopCopy('dropRefused'))
    return Promise.resolve(true)
  }
  return claimAndShow(claims, target, dropPoint)
}
