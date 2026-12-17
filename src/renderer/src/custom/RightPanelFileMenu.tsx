import React from 'react'
import { Code2, Copy, FolderOpen, TerminalSquare } from 'lucide-react'
import { ContextMenuItem, ContextMenuSeparator } from '@/components/ui/context-menu'
import {
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useRightPanelCopy } from './right-panel-copy'
import { updateRightPanelPrefs, useRightPanelPref } from './right-panel-prefs'
import {
  activeTerminalOf,
  copyPathForm,
  insertPathIntoTerminal,
  isClientLocalOwner,
  openInVsCode,
  pathFormsFor,
  revealInExplorer,
  vsCodeAvailability,
  type FileOwner
} from './right-panel-file-actions'

function Hint({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <span className="ml-auto shrink-0 pl-3 text-[11px] text-muted-foreground">{children}</span>
}

/** VS Code, Explorer, both path spellings and the active terminal, for one explorer row. */
export function RightPanelFileMenuItems({
  path,
  owner,
  workspaceId
}: {
  path: string
  owner: FileOwner
  workspaceId: string | null
}): React.JSX.Element {
  const t = useTranslate()
  const copy = useRightPanelCopy()
  const vsCode = vsCodeAvailability(owner, workspaceId, t)
  const forms = pathFormsFor(path, owner)
  // Read when the menu opens; a terminal that closes meanwhile is caught when inserting.
  const terminal = activeTerminalOf(workspaceId)
  return (
    <>
      <ContextMenuSeparator />
      <ContextMenuItem
        disabled={vsCode.disabled}
        onSelect={() => void openInVsCode(path, owner, workspaceId)}
        title={vsCode.reason}
      >
        <Code2 />
        <span className="flex min-w-0 flex-col">
          <span>{copy('openInVsCode')}</span>
          {vsCode.reason ? (
            <span className="max-w-60 whitespace-normal text-[11px] text-muted-foreground">
              {vsCode.reason}
            </span>
          ) : null}
        </span>
        {vsCode.metadata ? <Hint>{vsCode.metadata}</Hint> : null}
      </ContextMenuItem>
      {isClientLocalOwner(owner) ? (
        <ContextMenuItem onSelect={() => revealInExplorer(path, owner)}>
          <FolderOpen />
          {copy('revealExplorer')}
        </ContextMenuItem>
      ) : null}
      {forms.wsl ? (
        <ContextMenuItem onSelect={() => void copyPathForm(path, owner, 'wsl')}>
          <Copy />
          {copy('copyWslPath')}
        </ContextMenuItem>
      ) : null}
      {forms.windows ? (
        <ContextMenuItem onSelect={() => void copyPathForm(path, owner, 'windows')}>
          <Copy />
          {copy('copyWindowsPath')}
        </ContextMenuItem>
      ) : null}
      <ContextMenuItem
        disabled={!terminal}
        onSelect={() => {
          if (terminal) {
            void insertPathIntoTerminal(terminal, path, owner)
          }
        }}
      >
        <TerminalSquare />
        {copy('insertTerminal')}
        {terminal ? <Hint>{terminal.title}</Hint> : <Hint>{copy('noTerminal')}</Hint>}
      </ContextMenuItem>
    </>
  )
}

/** The explorer toolbar's choice of what a double-clicked file opens in. */
export function DoubleClickOpenMenuItems(): React.JSX.Element {
  const copy = useRightPanelCopy()
  const value = useRightPanelPref('doubleClickOpen')
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuLabel>{copy('doubleClickOpen')}</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={value}
        onValueChange={(next) =>
          updateRightPanelPrefs({ doubleClickOpen: next === 'orca' ? 'orca' : 'vscode' })
        }
      >
        <DropdownMenuRadioItem value="vscode">{copy('openWithVsCode')}</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="orca">{copy('openWithOrca')}</DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </>
  )
}
