import type { TerminalTarget } from './terminal-registry'
export const openDeskMap = () => void import('./MissionControl').then((m) => m.overview())
export const openDeskLayouts = () => void import('./Layouts').then((m) => m.openLayouts())
export const openDeskQueue = () =>
  void import('./MissionControl').then((m) => m.overview('attention'))
export const deskReturn = () => void import('./desk-visits').then((m) => m.returnToOrigin())
export const nextDeskTask = () => void import('./desk-visits').then((m) => m.nextTask())
export const openDraft = (target: TerminalTarget) =>
  void import('./TerminalDraft').then((m) => m.editTerminalDraft(target))
export function panelLock() {
  let active = false
  return {
    busy: () => active,
    change: (busy: boolean) => {
      active = busy
    }
  }
}
