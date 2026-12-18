import { toast } from 'sonner'
import {
  claimWindowItems,
  currentWindowKey,
  getWindowMoveDestinations,
  getWindowOwnershipSnapshot,
  ownerWindowKeyOfProject,
  ownerWindowKeyOfWorkspace,
  releaseWindowItems
} from '@/lib/workspace/ownership/window-ownership-client'
import {
  MAIN_WINDOW_KEY,
  claimItemIdentity,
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
import { skipClosedScreen } from './closed-screens'
import { dropCopy, type DropWord } from './desk-drop-copy'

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

/** The window holding this card's project, when that is not main: where a release really sends it. */
export function projectWindowOf(claim: WindowClaim): string | null {
  if (claim.kind !== 'workspace' || !claim.workspaceKey.includes('::')) {
    return null
  }
  const repoId = getRepoIdFromWorktreeId(claim.workspaceKey)
  const owner = repoId ? ownerWindowKeyOfProject(claim.hostId, repoId) : MAIN_WINDOW_KEY
  return owner === MAIN_WINDOW_KEY ? null : owner
}

/**
 * Move targets as the context menu reads them. A secondary window holding cards of several
 * projects has no single parent, so name each card's project window as the context menu does.
 */
export function moveDestinationsOf(claim: WindowClaim, label = '') {
  const windowKey = projectWindowOf(claim)
  return getWindowMoveDestinations(
    claim,
    windowKey ? { enclosingProjectWindow: { windowKey, label } } : undefined
  )
}

export type SidebarMove = 'ignore' | 'new-window' | 'release' | 'join'

/**
 * What releasing these cards over `target` (null: no Orca window) does. Upstream's rules: only
 * cards this window owns move, blank desktop opens a new window, a way back releases. Any other
 * window is a join, which upstream ignored.
 */
export function planSidebarMove(
  claims: readonly WindowClaim[],
  target: string | null
): SidebarMove {
  if (claims.length === 0) {
    return 'ignore'
  }
  let release = target !== null
  for (const claim of claims) {
    const resolved = moveDestinationsOf(claim)
    if (!resolved || resolved.currentOwnerWindowKey !== currentWindowKey()) {
      return 'ignore'
    }
    if (target === null) {
      if (!resolved.canOpenInNewWindow) {
        return 'ignore'
      }
    } else if (!resolved.destinations.some(({ windowKey }) => windowKey === target)) {
      release = false
    }
  }
  return target === null ? 'new-window' : release ? 'release' : 'join'
}

export function moveSidebarClaims(
  claims: readonly WindowClaim[],
  target: string | null,
  dropPoint: WindowDropPoint
): Promise<DropResult> | undefined {
  switch (planSidebarMove(claims, target)) {
    case 'new-window':
      return claimWindowItems(claims, 'new-window', { dropPoint })
    case 'release':
      noteEmptiedByChoice(claims)
      return releaseWindowItems(claims)
    case 'join':
      return target === null ? undefined : dropIntoWindow(claims, target, dropPoint)
    case 'ignore':
      return undefined
  }
}

// Dragging a secondary window's last cards away closes it by choice; do not offer it back.
export function noteEmptiedByChoice(claims: readonly WindowClaim[]): void {
  const key = currentWindowKey()
  const held = getWindowOwnershipSnapshot()
    .claims.find((entry) => entry.windowKey === key)
    ?.claims.filter(isNonFloatingWindowClaim)
  const moving = new Set(claims.map((claim) => claimItemIdentity(claim)))
  if (key !== MAIN_WINDOW_KEY && held?.every((claim) => moving.has(claimItemIdentity(claim)))) {
    skipClosedScreen(key)
  }
}

export type DropVerdict = {
  /** Drawn over the window under the pointer, or only in the window the drag started from. */
  readonly where: 'target' | 'source'
  readonly tone: 'ok' | 'refuse' | 'muted'
  readonly word: DropWord
}

/** The hint for a release at this point; mirrors moveSidebarClaims and dropOutsideWindow. */
export function dropVerdict(
  claims: readonly WindowClaim[],
  target: string | null,
  decision: 'cancel' | 'transfer'
): DropVerdict {
  // dropTarget answers with the asking window when windows overlap there.
  if (target === currentWindowKey()) {
    return { where: 'source', tone: 'muted', word: 'dropOverlap' }
  }
  if (target === null) {
    if (decision === 'cancel') {
      return { where: 'source', tone: 'muted', word: 'dropFurther' }
    }
    return planSidebarMove(claims, null) === 'new-window'
      ? { where: 'source', tone: 'ok', word: 'dropNewWindow' }
      : { where: 'source', tone: 'muted', word: 'dropNothing' }
  }
  const plan = planSidebarMove(claims, target)
  if (plan === 'release') {
    return { where: 'target', tone: 'ok', word: 'dropBack' }
  }
  if (plan === 'ignore') {
    return { where: 'target', tone: 'refuse', word: 'dropNothing' }
  }
  if (target === MAIN_WINDOW_KEY) {
    return { where: 'target', tone: 'refuse', word: 'dropNotMain' }
  }
  const snapshot = getWindowOwnershipSnapshot()
  if (currentWindowKey() !== MAIN_WINDOW_KEY && windowHoldsTheirProject(snapshot, target, claims)) {
    return { where: 'target', tone: 'ok', word: 'dropBack' }
  }
  return windowTakesWorkspaces(snapshot, target, claims)
    ? { where: 'target', tone: 'ok', word: 'dropJoin' }
    : { where: 'target', tone: 'refuse', word: 'dropRefusedHint' }
}

// Main seeds the view only of a window it opens; an open one keeps its workspace until told.
export async function claimAndShow(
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
    toast.error(dropCopy('dropRefused'))
    return Promise.resolve(true)
  }
  return claimAndShow(claims, target, dropPoint)
}
