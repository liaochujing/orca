import { readTerminalClipboardSelection } from '@/components/terminal-pane/clipboard/terminal-clipboard-selection-text'
import { Clipboard, FolderOpen, Pencil, Quote } from 'lucide-react'
import { DropdownMenuItem, DropdownMenuShortcut } from '@/components/ui/dropdown-menu'
import type { TerminalTarget } from './terminal-registry'
export function TerminalToolsMenu({
  draftTarget,
  paths
}: {
  draftTarget: TerminalTarget | null
  paths?: { open: () => void; paste?: () => void }
}) {
  return (
    <>
      {draftTarget?.pane.terminal.hasSelection() && (
        <DropdownMenuItem
          onSelect={() => {
            const text = readTerminalClipboardSelection(draftTarget.pane.terminal)
            void import('./QuoteMenu').then((m) => m.quoteSelection(draftTarget, text))
          }}
        >
          <Quote />
          引用到其他终端…
        </DropdownMenuItem>
      )}
      {draftTarget && (
        <DropdownMenuItem
          onSelect={() => {
            void import('@/custom/TerminalDraft').then((m) => m.editTerminalDraft(draftTarget))
          }}
        >
          <Pencil />
          编辑终端输入…<DropdownMenuShortcut>Ctrl+Shift+F8</DropdownMenuShortcut>
        </DropdownMenuItem>
      )}
      {paths?.paste && (
        <DropdownMenuItem onSelect={paths.paste}>
          <Clipboard />
          粘贴为 WSL 路径…
        </DropdownMenuItem>
      )}
      {paths && (
        <DropdownMenuItem onSelect={paths.open}>
          <FolderOpen />
          在资源管理器中打开当前目录
        </DropdownMenuItem>
      )}
    </>
  )
}
