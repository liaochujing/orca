// Custom fork (UX-32): a project or project group header dragged onto another window moves the
// workspaces under it there, as dragging their cards would; desk-drop-projects.ts lists them.
import { toast } from 'sonner'
import { dropOutsideWindow } from '@/lib/workspace/ownership/window-drop'
import {
  currentWindowKey,
  getWindowOwnershipSnapshot,
  ownerWindowKeyOfWorkspace,
  releaseWindowItems
} from '@/lib/workspace/ownership/window-ownership-client'
import {
  MAIN_WINDOW_KEY,
  type ProjectWindowClaim,
  type WorkspaceWindowClaim
} from '../../../shared/window-ownership/window-claims'
import type {
  ClaimResult,
  WindowDropPoint
} from '../../../shared/window-ownership/window-ownership-contracts'
import {
  claimAndShow,
  moveSidebarClaims,
  noteEmptiedByChoice,
  projectWindowOf,
  windowTakesWorkspaces,
  type DropVerdict
} from './desk-drop'
import { dropCopy } from './desk-drop-copy'
import { groupDragOf, headerCards, type HeaderDrag } from './desk-drop-projects'

type DropResult = ClaimResult | boolean

export type HeaderMove = { readonly cards: WorkspaceWindowClaim[]; readonly release: boolean }

/**
 * What releasing a header over `target` moves: the cards under it, as their own drags would. From
 * main, every card the target does not hold yet, another secondary window's included, so the
 * project gathers there; from a secondary window, the cards it holds, back to main or on to
 * another window. Null: a release the header's cards cannot make (a window that takes no
 * workspaces, blank desktop), left to the header's own rules; so is anything a project window
 * takes part in, whose way back upstream's per-project rules decide.
 */
export function planHeaderMove(
  cards: readonly WorkspaceWindowClaim[],
  target: string | null
): HeaderMove | null {
  const here = currentWindowKey()
  if (target === null || target === here || cards.length === 0) {
    return null
  }
  const snapshot = getWindowOwnershipSnapshot()
  const holdsProject = (key: string) =>
    snapshot.claims.find((entry) => entry.windowKey === key)?.claims[0]?.kind === 'project'
  if (
    holdsProject(here) ||
    holdsProject(target) ||
    cards.some((card) => projectWindowOf(card) !== null)
  ) {
    return null
  }
  const owner = (card: WorkspaceWindowClaim) =>
    ownerWindowKeyOfWorkspace(card.workspaceKey, card.hostId, snapshot)
  if (here === MAIN_WINDOW_KEY) {
    return windowTakesWorkspaces(snapshot, target, cards)
      ? { cards: cards.filter((card) => owner(card) !== target), release: false }
      : null
  }
  const mine = cards.filter((card) => owner(card) === here)
  if (mine.length === 0) {
    return null
  }
  if (target === MAIN_WINDOW_KEY) {
    return { cards: mine, release: true }
  }
  return windowTakesWorkspaces(snapshot, target, mine) ? { cards: mine, release: false } : null
}

/** Moves a dropped header's cards; undefined when the header's own rules apply instead. */
export function moveHeader(
  drag: HeaderDrag,
  target: string | null,
  dropPoint: WindowDropPoint
): Promise<DropResult> | undefined {
  const plan = planHeaderMove(headerCards(drag), target)
  if (!plan || target === null) {
    return undefined
  }
  if (plan.cards.length === 0) {
    // Every card is already there: nothing moves, the release is still answered.
    return Promise.resolve(true)
  }
  if (plan.release) {
    noteEmptiedByChoice(plan.cards)
    return releaseWindowItems(plan.cards)
  }
  return claimAndShow(plan.cards, target, dropPoint)
}

/** The hint for releasing a header here; null leaves a project header to its own rules. */
export function headerVerdict(
  drag: HeaderDrag,
  target: string | null,
  decision: 'cancel' | 'transfer'
): DropVerdict | null {
  if (target === currentWindowKey()) {
    return { where: 'source', tone: 'muted', word: 'dropOverlap' }
  }
  const cards = headerCards(drag)
  const plan = planHeaderMove(cards, target)
  if (plan) {
    if (plan.cards.length === 0) {
      return { where: 'target', tone: 'muted', word: 'dropAlreadyThere' }
    }
    return plan.release
      ? { where: 'target', tone: 'ok', word: 'dropBack' }
      : { where: 'target', tone: 'ok', word: 'dropJoinProject' }
  }
  if ('project' in drag) {
    return null
  }
  // A project group has no window of its own: it only joins a window that takes workspaces.
  if (target === null) {
    return {
      where: 'source',
      tone: 'muted',
      word: decision === 'cancel' ? 'dropFurther' : 'dropGroupNoWindow'
    }
  }
  return {
    where: 'target',
    tone: 'refuse',
    word:
      cards.length > 0 && refusesWorkspaces(target, cards) ? 'dropRefusedHint' : 'dropGroupNothing'
  }
}

function refusesWorkspaces(target: string, cards: readonly WorkspaceWindowClaim[]): boolean {
  return (
    target !== MAIN_WINDOW_KEY &&
    !windowTakesWorkspaces(getWindowOwnershipSnapshot(), target, cards)
  )
}

/** A project group header released outside its window: its workspaces move as one card drag. */
export function dropProjectGroupOutsideWindow(event: PointerEvent, groupId: string): boolean {
  return dropOutsideWindow(event, (target, point) => {
    const drag = groupDragOf(groupId)
    const moved = moveHeader(drag, target, point)
    const cards = moved || target === null ? [] : headerCards(drag)
    if (target !== null && cards.length > 0 && refusesWorkspaces(target, cards)) {
      // Cards dropped there say why; so does their header.
      toast.error(dropCopy('dropRefused'))
      return Promise.resolve(true)
    }
    return moved
  })
}

/** A project header's release: its workspaces join a secondary window, else the project's own rules. */
export function moveProjectHeader(
  project: ProjectWindowClaim,
  target: string | null,
  dropPoint: WindowDropPoint
): Promise<DropResult> | undefined {
  return (
    moveHeader({ project }, target, dropPoint) ?? moveSidebarClaims([project], target, dropPoint)
  )
}
