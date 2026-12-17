import type { WorktreeCardController } from '@/components/sidebar/workspace-card/controller/use-worktree-card-controller'
import { cardElement } from '@/components/sidebar/workspace-card/template/card-template-compiler'
import { WorkspaceScreenBadge } from './screen-presence'
import { MergedProjectScanIndicator } from './merged-project-rows'
import { ReturnHomeButton } from './return-home'

const part = cardElement<WorktreeCardController>

/** Custom card elements the patched template names (see card-template-patch.ts). */
export const CUSTOM_CARD_PARTS = {
  MergedScanIndicator: part([], () => <MergedProjectScanIndicator />),
  ScreenBadge: part([], (_props, _children, card) => (
    <>
      <WorkspaceScreenBadge worktreeId={card.worktree.id} hostId={card.worktree.hostId} />
      <ReturnHomeButton worktreeId={card.worktree.id} hostId={card.worktree.hostId} />
    </>
  ))
}
