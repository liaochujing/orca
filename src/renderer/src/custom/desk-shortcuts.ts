import { installAutoClose } from './idle-auto'
import {
  openDeskMap,
  openDeskQueue,
  openDeskLayouts,
  nextDeskTask,
  deskReturn,
  openDraft
} from '@/custom/desk-actions'
import { installInputCue } from './input-cue'
import { installTerminalBorderStyle } from './terminal-border-style'
import { installTabSelectionMemory } from './tab-selection-memory'
import { useEffect } from 'react'
import { isWindowsDesktopClient } from '@/lib/files/os-open/windows-path-access'
import { deskPanelOpen } from './DeskPanel'
import { listenDeskRequests } from './desk-requests'
import { liveTerminals } from './terminal-registry'
import { checkLocalWsl } from '@/lib/files/os-open/verified-local-wsl'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appRuntimeStatusSubscriptions } from '@/store/slices/runtime-status/views/runtime-status-owner'

export function useDeskShortcuts() {
  const environments = useAppStoreKey('runtimeEnvironments')
  useEffect(() => {
    if (!isWindowsDesktopClient()) {
      return
    }
    const refresh = () => checkLocalWsl(environments)
    refresh()
    return environments.some((env) => env.connectionDependency)
      ? appRuntimeStatusSubscriptions().subscribeStatuses(refresh)
      : undefined
  }, [environments])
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
      if (
        !/^F(?:[5-9]|10)$/.test(e.key) ||
        document.querySelector(
          '[role="dialog"][data-state="open"],[role="alertdialog"][data-state="open"]'
        )
      ) {
        return
      }
      if (e.key === 'F7') {
        e.preventDefault()
        e.stopImmediatePropagation()
        openDeskQueue()
        return
      }
      if (e.key === 'F6') {
        e.preventDefault()
        e.stopImmediatePropagation()
        openDeskMap()
        return
      }
      if (e.key === 'F5') {
        e.preventDefault()
        e.stopImmediatePropagation()
        openDeskLayouts()
        return
      }
      if (e.key === 'F9' || e.key === 'F10') {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (e.key === 'F9') {
          nextDeskTask()
        } else {
          deskReturn()
        }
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
        openDraft(target)
      }
    }
    const removeCue = installInputCue()
    const removeBorderStyle = installTerminalBorderStyle()
    const unsubscribe = listenDeskRequests()
    const stopAutoClose = installAutoClose()
    const stopTabMemory = installTabSelectionMemory()
    window.addEventListener('keydown', handle, true)
    return () => {
      stopTabMemory()
      removeCue()
      removeBorderStyle()
      stopAutoClose()
      unsubscribe?.()
      window.removeEventListener('keydown', handle, true)
    }
  }, [])
}
