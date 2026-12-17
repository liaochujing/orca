import { useEffect } from 'react'
import type { TabGroupLayoutNode } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { isStructuredTab } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import { useAppStore } from '../../store/index'
import type { AppState } from '../../store/types'
import {
  resolveTitleBarOverlaySurface,
  syncTitleBarOverlayColors
} from './sync-title-bar-overlay-colors'
import { useRightPanelFloating } from '@/custom/RightPanelDock'
import type { AppChromeLayout } from './use-app-chrome-layout'
import type { WindowControlsOverlayState } from './use-window-controls-overlay'
import { shouldShowWorkspaceTopChromeBar } from './workspace-top-chrome'

const ROOT_THEME_ATTRIBUTES = [
  'class',
  'style',
  'data-plugin-app-theme',
  'data-terminal-pane-scheme',
  'data-window-material',
  'data-theme-background'
]

function findTopRightGroupId(node: TabGroupLayoutNode | undefined): string | null {
  let current = node
  while (current && current.type !== 'leaf') {
    current = current.direction === 'horizontal' ? current.second : current.first
  }
  return current?.groupId ?? null
}

function selectTopRightTabStripKey(state: AppState): string | null {
  const worktreeId = state.activeWorktreeId
  if (!worktreeId) {
    return null
  }
  const groups = state.groupsByWorktree[worktreeId]
  const layout = state.layoutByWorktree[worktreeId]
  const topRightGroupId = findTopRightGroupId(layout) ?? groups?.[0]?.id ?? null
  if (!topRightGroupId) {
    return null
  }
  const group = groups?.find((candidate) => candidate.id === topRightGroupId)
  const activeTabId = group?.activeTabId ?? null
  const activeTab = activeTabId
    ? state.unifiedTabsByWorktree[worktreeId]?.find(
        (candidate) => candidate.groupId === topRightGroupId && candidate.id === activeTabId
      )
    : undefined
  const tabKind =
    activeTab && (isStructuredTab(activeTab) || activeTab.contentType === 'room')
      ? 'chat'
      : activeTab?.contentType === 'terminal'
        ? 'terminal'
        : 'default'
  const layoutKind = layout?.type === 'split' ? 'split' : 'single'
  return `${topRightGroupId}:${tabKind}:${layoutKind}`
}

/** Single owner that keeps the native Window Controls Overlay matched to the surface painted behind it. */
export function TitleBarOverlaySync({
  layout,
  nativeControls
}: {
  layout: AppChromeLayout
  nativeControls: WindowControlsOverlayState
}): null {
  const rightPanelFloating = useRightPanelFloating()
  const connectedToRightSidebar =
    layout.showRightSidebarControls && layout.rightSidebarOpen && !rightPanelFloating
  const workspaceTopChromeBar = shouldShowWorkspaceTopChromeBar({
    hasTrailingWindowControls: nativeControls.trailing > 0,
    leftTitlebarShouldMount: layout.leftTitlebarChromeLayout.shouldMount,
    stackedSidebarOpen: layout.stackedSidebarOpen,
    connectedToRightSidebar
  })
  const cardBelowHeader =
    !workspaceTopChromeBar && layout.appRailWidth > 0 && layout.leftTitlebarChromeLayout.isFloating
  const surface = resolveTitleBarOverlaySurface({
    leadingOnly: nativeControls.leading > 0 && nativeControls.trailing === 0,
    showSidebar: layout.showSidebar,
    sidebarOpen: layout.sidebarOpen,
    showRightSidebarControls: layout.showRightSidebarControls,
    rightSidebarOpen: layout.rightSidebarOpen,
    workspaceChromeActive: layout.workspaceChromeActive,
    creationLayoutActive: layout.creationLayoutActive,
    cardBelowHeader,
    workspaceTopChromeBar,
    stackedSidebarOpen: layout.stackedSidebarOpen
  })
  const tabStripKey = useAppStore((state) =>
    surface === 'tab-strip' ? selectTopRightTabStripKey(state) : null
  )
  const topRightGroupId = tabStripKey ? tabStripKey.slice(0, tabStripKey.indexOf(':')) : null
  const leftSidebarTint =
    surface === 'left-titlebar' ? layout.leftSidebarStyle?.['--worktree-sidebar'] : undefined

  useEffect(() => {
    syncTitleBarOverlayColors({ surface, topRightGroupId })
  }, [surface, topRightGroupId, tabStripKey, leftSidebarTint])

  useEffect(() => {
    // Re-sync when root theme, plugin palette, terminal pane surface, or window backdrop attributes change.
    const observer = new MutationObserver(() => {
      syncTitleBarOverlayColors()
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ROOT_THEME_ATTRIBUTES
    })
    return () => observer.disconnect()
  }, [])

  return null
}
