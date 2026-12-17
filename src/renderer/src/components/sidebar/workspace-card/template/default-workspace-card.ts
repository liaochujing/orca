import {
  cardTemplateSchema,
  type CardTemplate
} from '../../../../../../shared/workspace-cards/card-template-schema'
import defaultCardJson from './default-workspace-card.json'
import { patchWorkspaceCardTemplate } from '@/custom/card-template-patch'

/** Today's card, as the built-in card template. */
export const DEFAULT_WORKSPACE_CARD_TEMPLATE: CardTemplate = cardTemplateSchema.parse(
  patchWorkspaceCardTemplate(defaultCardJson)
)
