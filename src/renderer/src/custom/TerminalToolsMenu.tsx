import { terminalPaths } from './terminal-paths'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { useDeskCopy } from '@/custom/desktop-copy'
import { startQuote, openDraft } from '@/custom/desk-actions'
import { Clipboard, FolderOpen, Pencil, Quote } from 'lucide-react'
import { DropdownMenuItem, DropdownMenuShortcut } from '@/components/ui/dropdown-menu'
import type { TerminalTarget } from './terminal-registry'
export function TerminalToolsMenu({ draftTarget }: { draftTarget: TerminalTarget | null }) {
  const word = useDeskCopy()
  const paths = draftTarget
    ? terminalPaths(draftTarget.context, draftTarget.pane, draftTarget.context.paneCwdRef)
    : undefined
  return (
    <>
      {draftTarget?.pane.terminal.hasSelection() && (
        <DropdownMenuItem
          onSelect={() => {
            startQuote(draftTarget)
          }}
        >
          <Quote />
          {word('quoteMenu')}
        </DropdownMenuItem>
      )}
      {draftTarget && (
        <DropdownMenuItem
          onSelect={() => {
            openDraft(draftTarget)
          }}
        >
          <Pencil />
          {word('editMenu')}
          <DropdownMenuShortcut>
            <ShortcutKeyCombo keys={['Ctrl', 'Shift', 'F8']} size="compact" />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
      )}
      {paths?.paste && (
        <DropdownMenuItem onSelect={paths.paste}>
          <Clipboard />
          {word('pastePath')}
        </DropdownMenuItem>
      )}
      {paths && (
        <DropdownMenuItem onSelect={paths.open}>
          <FolderOpen />
          {word('explore')}
        </DropdownMenuItem>
      )}
    </>
  )
}
