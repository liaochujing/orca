import { defineFixture } from '../component-fixtures/component-fixture'
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import type { FileExplorerOperationOwner } from '@/components/right-sidebar/file-explorer/tree/file-explorer-types'
import { DoubleClickOpenMenuItems, RightPanelFileMenuItems } from './RightPanelFileMenu'

function asWindowsDesktop(): void {
  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Orca'
  })
}

function Row({
  path,
  owner
}: {
  path: string
  owner: FileExplorerOperationOwner
}): React.JSX.Element {
  return (
    <div className="h-[300px] bg-background p-2 text-foreground">
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div data-row="" className="rounded-sm px-2 py-1 text-xs">
            Makefile
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="min-w-64">
          <RightPanelFileMenuItems path={path} operationOwner={owner} workspaceId={null} />
        </ContextMenuContent>
      </ContextMenu>
    </div>
  )
}

function openMenu(frame: HTMLElement): Promise<void> {
  const row = frame.querySelector<HTMLElement>('[data-row]')
  const rect = row?.getBoundingClientRect()
  row?.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      clientX: (rect?.left ?? 0) + 8,
      clientY: (rect?.top ?? 0) + 8
    })
  )
  return new Promise((resolve) => setTimeout(resolve, 300))
}

export const localWindowsFile = defineFixture({
  width: 380,
  setup: asWindowsDesktop,
  render: () => <Row path={'D:\\Work Space\\demo\\Makefile'} owner={{ kind: 'local' }} />,
  interact: openMenu
})

export const remoteServerFile = defineFixture({
  width: 380,
  setup: asWindowsDesktop,
  render: () => (
    <Row
      path="/home/user/code/demo/Makefile"
      owner={{
        kind: 'runtime',
        environmentId: 'office-wsl',
        executionHostId: 'runtime:office-wsl'
      }}
    />
  ),
  interact: openMenu
})

// An SSH host managed by a WSL server: none of this computer's routes apply.
export const nestedSshFile = defineFixture({
  width: 380,
  setup: asWindowsDesktop,
  render: () => (
    <Row
      path="/home/user/code/demo/Makefile"
      owner={{ kind: 'runtime', environmentId: 'local-wsl', executionHostId: 'ssh:build-box' }}
    />
  ),
  interact: openMenu
})

export const doubleClickChoice = defineFixture({
  width: 300,
  render: () => (
    <div className="h-[160px] bg-background p-2 text-foreground">
      <DropdownMenu>
        <DropdownMenuTrigger data-trigger="">More</DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-[12rem]">
          <DoubleClickOpenMenuItems />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  ),
  interact: async (frame) => {
    frame
      .querySelector('[data-trigger]')
      ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
})
