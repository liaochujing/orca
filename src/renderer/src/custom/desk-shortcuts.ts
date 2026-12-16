import { useEffect } from 'react'
import { isWindowsDesktopClient } from '@/lib/files/os-open/windows-path-access'
import { deskPanelOpen } from './DeskPanel'
import { liveTerminals } from './terminal-registry'

export function useDeskShortcuts() {
  useEffect(() => {
    if (!isWindowsDesktopClient()) {
      return
    }
    const handle = (e: KeyboardEvent) => {
      if (
        !e.ctrlKey ||
        !e.shiftKey ||
        e.altKey ||
        e.metaKey ||
        e.isComposing ||
        e.repeat ||
        e.defaultPrevented ||
        deskPanelOpen()
      ) {
        return
      }
      if (e.key === 'F8') {
        const target = liveTerminals().find((t) =>
          t.pane.container.contains(document.activeElement)
        )
        if (!target) {
          return
        }
        e.preventDefault()
        e.stopImmediatePropagation()
        void import('./TerminalDraft').then((m) => m.editTerminalDraft(target))
      }
    }
    window.addEventListener('keydown', handle, true)
    return () => window.removeEventListener('keydown', handle, true)
  }, [])
}
