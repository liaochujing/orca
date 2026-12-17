import { useState } from 'react'
import { Files, GitBranch, ListChecks, Lock, Plug } from 'lucide-react'
import { SidebarToggleIcon } from '@/components/icons/SidebarToggleIcon'
import { defineFixture } from '../component-fixtures/component-fixture'
import type { ActiveRightSidebarTab } from '../../../shared/ui-chrome/ui-chrome-types'
import type { ActivityBarItem } from '@/components/right-sidebar/activity-bar/activity-bar-buttons'
import { RightSidebarTopActivityBar } from '@/components/right-sidebar/activity-bar/right-sidebar-top-activity-bar'
import { buildRightPanelTopLayout } from './right-panel-tabs'
import { rightPanelCopy } from './right-panel-copy'

const REPO_ITEMS: ActivityBarItem[] = [
  { id: 'explorer', icon: Files, title: 'Explorer', shortcut: 'Ctrl+Shift+E' },
  { id: 'vault', icon: Lock, title: 'Agents', shortcut: '' },
  { id: 'source-control', icon: GitBranch, title: 'Source Control', shortcut: 'Ctrl+Shift+G' },
  { id: 'checks', icon: ListChecks, title: 'Checks', shortcut: '' },
  { id: 'ports', icon: Plug, title: 'Ports', shortcut: '' }
]

function Bar({
  items,
  changed,
  activeTab: initialTab,
  windowChrome = true
}: {
  items: ActivityBarItem[]
  changed: number
  activeTab: ActiveRightSidebarTab
  windowChrome?: boolean
}): React.JSX.Element {
  const [activeTab, setActiveTab] = useState(initialTab)
  const props = {
    hasDesktopWindowChrome: windowChrome,
    topActivityStripRef: () => {},
    topActivityLayout: buildRightPanelTopLayout(items, changed, rightPanelCopy),
    effectiveTab: activeTab,
    onSelectTab: setActiveTab,
    checksStatus: 'failure' as const,
    closeButton: (
      <button type="button" className="sidebar-toggle mr-1" aria-label="Toggle right sidebar">
        <SidebarToggleIcon side="right" size={16} />
      </button>
    ),
    activityBarPosition: 'top' as const,
    onChangeActivityBarPosition: () => {},
    arrangementItems: items
  }
  return (
    <div className="bg-app-canvas text-foreground" style={{ width: 350 }}>
      <RightSidebarTopActivityBar {...props} />
      <div className="ml-pane-card-gap h-24 rounded-l-md border-y border-l border-sidebar-border bg-sidebar">
        {windowChrome ? <RightSidebarTopActivityBar {...props} placement="card" /> : null}
      </div>
    </div>
  )
}

async function openMore(frame: HTMLElement): Promise<void> {
  frame
    .querySelector('[data-slot="dropdown-menu-trigger"]')
    ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
  for (let tries = 0; tries < 60 && !document.querySelector('[role="menuitem"]'); tries++) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

export const repoTabs = defineFixture({
  width: 390,
  render: () => <Bar items={REPO_ITEMS} changed={7} activeTab="explorer" />
})

export const checksOpenFromMore = defineFixture({
  width: 390,
  render: () => <Bar items={REPO_ITEMS} changed={7} activeTab="checks" />,
  interact: openMore
})

export const folderWorkspace = defineFixture({
  width: 390,
  render: () => (
    <Bar
      items={REPO_ITEMS.filter((item) => item.id !== 'source-control' && item.id !== 'checks')}
      changed={0}
      activeTab="explorer"
    />
  )
})
