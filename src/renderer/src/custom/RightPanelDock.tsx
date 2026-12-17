import React, { useEffect, useRef } from 'react'
import { Pin } from 'lucide-react'
import { SidebarToggleIcon } from '@/components/icons/SidebarToggleIcon'
import { cn } from '@/lib/class-names'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { keepPaneFocusPressProps } from '@/lib/overlay-interaction/focus-keeping-press'
import { useRightPanelCopy } from './right-panel-copy'
import { updateRightPanelPrefs, useRightPanelPref, type RightPanelMode } from './right-panel-prefs'

/** The panel floats over the workspace instead of taking its width. */
export function useRightPanelFloating(): boolean {
  return useRightPanelPref('rightPanelMode') === 'floating'
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  )
}

/** Esc inside the panel, or a press elsewhere in the window, closes the floating panel. */
function useFloatingDismiss(
  active: boolean,
  panelRef: React.RefObject<HTMLDivElement | null>
): void {
  useEffect(() => {
    if (!active) {
      return
    }
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      const panel = panelRef.current
      // Menus, dialogs, tooltips, toasts and drag overlays portal outside #root; they never dismiss.
      if (
        !(target instanceof Node) ||
        !panel ||
        panel.contains(target) ||
        !document.getElementById('root')?.contains(target) ||
        (target instanceof Element && target.closest('[data-right-panel-toggle]'))
      ) {
        return
      }
      appStoreActions.setRightSidebarOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      const panel = panelRef.current
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        event.isComposing ||
        isTyping(event.target) ||
        !panel ||
        !(event.target instanceof Node) ||
        !(panel.contains(event.target) || event.target === document.body)
      ) {
        return
      }
      appStoreActions.setRightSidebarOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [active, panelRef])
}

/**
 * Hosts the right sidebar. Docked, both wrappers are `display: contents`, so the layout is
 * upstream's. Floating, a zero-width anchor at the frame's right edge holds the panel over the
 * workspace, so terminals keep their size (and their PTYs) while it opens and closes.
 */
export function RightPanelDock({
  open,
  children
}: {
  open: boolean
  children: React.ReactNode
}): React.JSX.Element {
  const floating = useRightPanelFloating()
  const panelRef = useRef<HTMLDivElement | null>(null)
  useFloatingDismiss(floating && open, panelRef)
  return (
    <div data-right-panel-dock="" className={floating ? 'relative w-0 shrink-0' : 'contents'}>
      <div
        ref={panelRef}
        data-right-panel-floating={floating ? '' : undefined}
        // Above the workspace (pane layers are isolated at z-10), under the floating terminal (45),
        // toasts (47) and portaled dialogs, menus and tooltips.
        className={
          floating
            ? cn(
                'absolute inset-y-0 right-0 z-[44] flex bg-(--shell-frame)',
                open && 'shadow-floating'
              )
            : 'contents'
        }
      >
        {children}
      </div>
    </div>
  )
}

function choose(choice: RightPanelMode | 'hidden'): void {
  if (choice === 'hidden') {
    appStoreActions.setRightSidebarOpen(false)
    return
  }
  updateRightPanelPrefs({ rightPanelMode: choice })
  appStoreActions.setRightSidebarOpen(true)
}

/** Right-click on a sidebar toggle: docked, floating or hidden. Left click keeps toggling. */
export function RightPanelModeMenu({ children }: { children: React.ReactNode }): React.JSX.Element {
  const copy = useRightPanelCopy()
  const mode = useRightPanelPref('rightPanelMode')
  const open = useAppStoreKey('rightSidebarOpen')
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild data-right-panel-toggle="">
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-40" onCloseAutoFocus={(event) => event.preventDefault()}>
        <ContextMenuLabel>{copy('panelMode')}</ContextMenuLabel>
        <ContextMenuSeparator />
        <ContextMenuRadioGroup
          value={open ? mode : 'hidden'}
          onValueChange={(value) =>
            choose(value === 'floating' || value === 'docked' ? value : 'hidden')
          }
        >
          <ContextMenuRadioItem value="docked">{copy('docked')}</ContextMenuRadioItem>
          <ContextMenuRadioItem value="floating">{copy('floating')}</ContextMenuRadioItem>
          <ContextMenuRadioItem value="hidden">{copy('hidden')}</ContextMenuRadioItem>
        </ContextMenuRadioGroup>
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** Upstream's TooltipTrigger for the right-panel toggle, with the panel-mode menu on right-click. */
export function RightPanelModeTrigger({
  children
}: {
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <RightPanelModeMenu>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
    </RightPanelModeMenu>
  )
}

/**
 * Renders `as` inside RightPanelDock, standing in for an upstream element instead of wrapping it.
 * Use it for every branch at one spot so switching branches keeps the dock mounted. `as` and
 * `open` belong to the stand-in and never reach the component.
 */
export function RightPanelDocked<P extends object>({
  as: Component,
  open = true,
  ...props
}: { as: React.ComponentType<P>; open?: boolean } & Omit<P, 'as' | 'open'>): React.JSX.Element {
  return (
    <RightPanelDock open={open}>
      <Component {...(props as unknown as P)} />
    </RightPanelDock>
  )
}

/** The floating panel's pin: dock it, keeping it open. */
export function RightPanelPinButton(): React.JSX.Element | null {
  const copy = useRightPanelCopy()
  const floating = useRightPanelFloating()
  if (!floating) {
    return null
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className={cn('sidebar-toggle mr-0.5')}
          onClick={() => choose('docked')}
          {...keepPaneFocusPressProps}
          aria-label={copy('pinDocked')}
        >
          <Pin size={14} />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        {copy('pinDocked')}
      </TooltipContent>
    </Tooltip>
  )
}

/** A second tooltip line on the sidebar toggles: right-click picks how the panel shows. */
export function RightPanelModeHint(): React.JSX.Element {
  const copy = useRightPanelCopy()
  return <div className="opacity-70">{copy('modeHint')}</div>
}

/** The open panel's header toggle, as upstream draws it, plus the pin and the mode menu. */
export function RightPanelCloseButton({
  onToggle,
  label,
  tooltip
}: {
  onToggle: () => void
  label: string
  tooltip: string
}): React.JSX.Element {
  return (
    <>
      <RightPanelPinButton />
      <Tooltip>
        <RightPanelModeMenu>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="sidebar-toggle mr-1"
              onClick={onToggle}
              {...keepPaneFocusPressProps}
              aria-label={label}
            >
              <SidebarToggleIcon side="right" size={16} />
            </button>
          </TooltipTrigger>
        </RightPanelModeMenu>
        <TooltipContent side="bottom" sideOffset={6}>
          {tooltip}
          <RightPanelModeHint />
        </TooltipContent>
      </Tooltip>
    </>
  )
}
