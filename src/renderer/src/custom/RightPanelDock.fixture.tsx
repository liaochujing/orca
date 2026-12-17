import { useState } from 'react'
import { defineFixture } from '../component-fixtures/component-fixture'
import { TooltipProvider } from '@/components/ui/tooltip'
import { RightPanelCloseButton, RightPanelDock } from './RightPanelDock'
import { updateRightPanelPrefs } from './right-panel-prefs'

// The shell's frame, card and the sidebar root's open/closed shape, so main.css applies as in the app.
function Frame(): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex h-[260px] flex-col bg-background text-foreground">
      <button type="button" data-toggle="" className="text-xs" onClick={() => setOpen((v) => !v)}>
        toggle
      </button>
      <div
        className="app-shell-frame flex min-h-0 flex-1 flex-row overflow-hidden"
        data-shell-card=""
      >
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div
            className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
            data-workspace-shell-content=""
          >
            <div className="p-2 font-mono text-[11px]" data-terminal="">
              $ claude — terminal pane (its width must not change)
            </div>
            <pre data-results="" className="px-2 text-[11px]" />
          </div>
        </div>
        <RightPanelDock open={open}>
          <div
            data-right-sidebar-open={open ? '' : undefined}
            className={
              open
                ? 'relative flex flex-shrink-0 flex-row overflow-visible'
                : 'relative flex flex-shrink-0 flex-row overflow-hidden'
            }
            style={{ width: open ? 180 : 0 }}
          >
            <div data-right-sidebar-panel-column="" className="flex min-w-0 flex-1 flex-col">
              <div className="h-8 border-b border-sidebar-border px-2 text-xs">Files · Changes</div>
              <div className="flex-1 bg-sidebar p-2 text-xs">panel</div>
            </div>
          </div>
        </RightPanelDock>
      </div>
    </div>
  )
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 60))

export const widthStaysPut = defineFixture({
  width: 520,
  render: () => <Frame />,
  interact: async (frame) => {
    const toggle = frame.querySelector<HTMLButtonElement>('[data-toggle]')
    const content = frame.querySelector<HTMLElement>('[data-workspace-shell-content]')
    const width = () => content?.getBoundingClientRect().width ?? -1
    const lines: string[] = []
    updateRightPanelPrefs({ rightPanelMode: 'docked' })
    await tick()
    lines.push(`docked  closed: ${width()}`)
    toggle?.click()
    await tick()
    lines.push(`docked  open:   ${width()}`)
    toggle?.click()
    updateRightPanelPrefs({ rightPanelMode: 'floating' })
    await tick()
    lines.push(`floating closed: ${width()}`)
    toggle?.click()
    await tick()
    lines.push(`floating open:   ${width()}`)
    const results = frame.querySelector('[data-results]')
    if (results) {
      results.textContent = lines.join('\n')
    }
  }
})

export const floatingHeaderModeMenu = defineFixture({
  width: 320,
  store: { rightSidebarOpen: true },
  setup: () => updateRightPanelPrefs({ rightPanelMode: 'floating' }),
  render: () => (
    <div className="h-[200px] bg-background p-2 text-foreground">
      <TooltipProvider>
        <div className="flex items-center justify-end border-b border-sidebar-border pb-1">
          <RightPanelCloseButton onToggle={() => {}} label="Toggle right sidebar" tooltip="" />
        </div>
      </TooltipProvider>
    </div>
  ),
  interact: async (frame) => {
    const toggle = frame.querySelector<HTMLElement>('[data-right-panel-toggle]')
    const rect = toggle?.getBoundingClientRect()
    toggle?.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        clientX: (rect?.left ?? 0) - 120,
        clientY: (rect?.bottom ?? 0) + 4
      })
    )
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
})
