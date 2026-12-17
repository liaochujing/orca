import { useLayoutEffect, useRef } from 'react'
import { SYNC_FIT_PANES_EVENT } from '@/constants/terminal'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { showsFloatingRightSidebarToggle } from '@/components/right-sidebar/visibility/right-sidebar-visibility'
import {
  hasCustomTitleBar,
  supportsLinuxTilingWindowMode
} from '@/app-shell/chrome/app-window-chrome'
import {
  CollapsedSidebarHeaderSpacer,
  CollapsedSidebarHeaderWidthContext
} from '@/app-shell/chrome/CollapsedSidebarHeaderSpacer'
import { RightSidebarToggle } from '@/app-shell/chrome/RightSidebarToggle'
import type { AppChromeLayout } from '@/app-shell/chrome/use-app-chrome-layout'
import { useWindowControlsOverlay } from '@/app-shell/chrome/use-window-controls-overlay'
import {
  hasTrailingWindowControls,
  shouldShowWorkspaceTopChromeBar,
  WorkspaceTopChromeContext
} from '@/app-shell/chrome/workspace-top-chrome'

export { useWorkspaceHasTopChromeBar } from '@/app-shell/chrome/workspace-top-chrome'

/**
 * Whether the workspace column needs a 36px frame row so window controls stay off the card's corner.
 * Call it from AppWorkspaceShell: the refit below must run after the right sidebar's layout effect.
 */
export function useWorkspaceTopChromeBar(
  layout: AppChromeLayout,
  connectedToRightSidebar: boolean
): boolean {
  // Why: the same reads App makes for the window controls, kept here so App itself stays untouched.
  const tilingWindowMode = useAppStoreKey(
    'settings',
    (settings) => supportsLinuxTilingWindowMode && settings?.linuxTilingWindowMode === true
  )
  const nativeControls = useWindowControlsOverlay()
  const show = shouldShowWorkspaceTopChromeBar({
    hasTrailingWindowControls: hasTrailingWindowControls({
      nativeControls,
      hasCustomTitleBar,
      tilingControls: tilingWindowMode && !nativeControls.active,
      isFullScreen: layout.isFullScreen
    }),
    leftTitlebarShouldMount: layout.leftTitlebarChromeLayout.shouldMount,
    stackedSidebarOpen: layout.stackedSidebarOpen,
    connectedToRightSidebar
  })
  // Why: in AppWorkspaceShell's own layout effects, after children such as the right sidebar have
  // written their widths, so panes refit once to the final size instead of an intermediate one.
  const previousShow = useRef(show)
  useLayoutEffect(() => {
    if (previousShow.current === show) {
      return
    }
    previousShow.current = show
    window.dispatchEvent(new CustomEvent(SYNC_FIT_PANES_EVENT))
  }, [show])
  return show
}

type WorkspaceShellContentProps = React.ComponentProps<'div'> & {
  topChrome: boolean
  layout: AppChromeLayout
  'data-shell-card-below-header'?: string
}

/**
 * Stands in for AppWorkspaceShell's [data-workspace-shell-content] div: with top chrome it adds the
 * frame row above the card, so upstream's page tree inside keeps its own indentation.
 */
export function WorkspaceShellContent({
  topChrome,
  layout,
  children,
  'data-shell-card-below-header': belowHeader,
  ...contentProps
}: WorkspaceShellContentProps): React.JSX.Element {
  return (
    <div className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden">
      {topChrome ? (
        <div
          data-workspace-top-chrome=""
          className="flex h-(--app-header-height) min-h-(--app-header-height) shrink-0 items-center select-none"
        >
          {/* Keep the floating left controls' drag/no-drag regions clear in DOM order. */}
          {layout.leftTitlebarChromeLayout.isFloating ? <CollapsedSidebarHeaderSpacer /> : null}
          <div className="workspace-top-chrome-drag flex flex-1 min-w-0 self-stretch" />
          {showsFloatingRightSidebarToggle(layout) ? (
            <div className="flex shrink-0 items-center [-webkit-app-region:no-drag]">
              <RightSidebarToggle />
            </div>
          ) : null}
          <div className="workspace-top-chrome-controls-spacer shrink-0" aria-hidden />
        </div>
      ) : null}
      <WorkspaceTopChromeContext.Provider value={topChrome}>
        <CollapsedSidebarHeaderWidthContext.Provider
          value={topChrome ? 0 : (layout.collapsedSidebarHeaderWidth ?? 0)}
        >
          <div
            {...contentProps}
            // The top row already places the card below the 36px header.
            data-shell-card-below-header={topChrome ? undefined : belowHeader}
          >
            {children}
          </div>
        </CollapsedSidebarHeaderWidthContext.Provider>
      </WorkspaceTopChromeContext.Provider>
    </div>
  )
}
