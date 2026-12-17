import { createContext, useContext } from 'react'
import type { WindowControlsOverlayState } from './use-window-controls-overlay'

export type TrailingWindowControlsInput = {
  nativeControls: WindowControlsOverlayState
  hasCustomTitleBar: boolean
  tilingControls: boolean
  isFullScreen: boolean
}

/** True when native or renderer window caption controls occupy the window's top-right corner. */
export function hasTrailingWindowControls({
  nativeControls,
  hasCustomTitleBar,
  tilingControls,
  isFullScreen
}: TrailingWindowControlsInput): boolean {
  if (nativeControls.active) {
    return nativeControls.trailing > 0
  }
  return hasCustomTitleBar && !tilingControls && !isFullScreen
}

export type WorkspaceTopChromeInput = {
  hasTrailingWindowControls: boolean
  leftTitlebarShouldMount: boolean
  stackedSidebarOpen: boolean
  connectedToRightSidebar: boolean
}

/**
 * Keep workspace and creation cards below a 36px shell-frame row when top-right window controls
 * would otherwise overlap the top-right card border, corner radius, or flowing activity border.
 */
export function shouldShowWorkspaceTopChromeBar({
  hasTrailingWindowControls: trailingControls,
  leftTitlebarShouldMount,
  stackedSidebarOpen,
  connectedToRightSidebar
}: WorkspaceTopChromeInput): boolean {
  return (
    trailingControls && leftTitlebarShouldMount && !stackedSidebarOpen && !connectedToRightSidebar
  )
}

/** True inside [data-workspace-shell-content] when AppWorkspaceShell renders a top frame chrome row above it. */
export const WorkspaceTopChromeContext = createContext(false)

export function useWorkspaceHasTopChromeBar(): boolean {
  return useContext(WorkspaceTopChromeContext)
}
