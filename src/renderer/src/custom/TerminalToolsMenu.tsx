import { terminalPaths } from './terminal-paths'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { useDeskCopy } from '@/custom/desktop-copy'
import { openDraft } from '@/custom/desk-actions'
import { Clipboard, FolderOpen, Pencil, Quote } from 'lucide-react'
import { DropdownMenuItem, DropdownMenuShortcut } from '@/components/ui/dropdown-menu'
import type { TerminalTarget } from './terminal-registry'
export function TerminalToolsMenu({
  draftTarget,
  onQuote
}: {
  draftTarget: TerminalTarget | null
  onQuote: (target: TerminalTarget) => void
}) {
  const word = useDeskCopy()
  const paths = draftTarget
    ? terminalPaths(draftTarget.context, draftTarget.pane, draftTarget.context.paneCwdRef)
    : undefined
  return (
    <>
      {draftTarget && (
        <DropdownMenuItem
          onSelect={() => {
            onQuote(draftTarget)
          }}
        >
          <Quote />
          {word('quoteMenu')}
          <DropdownMenuShortcut>
            <ShortcutKeyCombo keys={['Ctrl', 'Shift', 'F4']} size="compact" />
          </DropdownMenuShortcut>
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
