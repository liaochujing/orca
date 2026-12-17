import type { TerminalTarget } from './terminal-registry'
import { takeQuoteDrag } from './terminal-quote-drag'
import { readTerminalClipboardSelection } from '@/components/terminal-pane/clipboard/terminal-clipboard-selection-text'
export const openDeskMap = () => void import('./MissionControl').then((m) => m.overview())
export const openDeskLayouts = () => void import('./Layouts').then((m) => m.openLayouts())
export const openDeskQueue = () => void import('./Queue').then((m) => m.openQueue())
export const deskReturn = () => void import('./Queue').then((m) => m.returnToOrigin())
export const nextDeskTask = () => void import('./Queue').then((m) => m.nextTask())
export const openDraft = (target: TerminalTarget) =>
  void import('./TerminalDraft').then((m) => m.editTerminalDraft(target))
export function startQuote(target: TerminalTarget, saved?: string) {
  const drag = takeQuoteDrag(target)
  const text = saved ?? (readTerminalClipboardSelection(target.pane.terminal) || drag)
  void import('./QuoteMenu').then((m) => m.quoteSelection(target, text))
}
export function panelLock() {
  let active = false
  return {
    busy: () => active,
    change: (busy: boolean) => {
      active = busy
    }
  }
}
