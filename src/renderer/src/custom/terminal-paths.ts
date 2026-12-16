import { desktopCopy } from '@/custom/desktop-copy'
import { paneIsCoveredByNativeChat } from '@/components/terminal-pane/chat/native-chat-covered-pane'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { getLocalWslDropTarget } from '@/components/terminal-pane/input/file-drop/terminal-drop-local-wsl'
import { captureTerminalDropTransportOwner } from '@/components/terminal-pane/input/file-drop/terminal-drop-transport-owner'
import {
  resolveSplitCwd,
  type PaneCwdMap
} from '@/components/terminal-pane/layout/split/resolve-split-cwd'
import {
  executeTerminalPaneMenuPasteText,
  type TerminalPaneMenuPasteContext
} from '@/components/terminal-pane/input/paste/terminal-pane-menu-paste'
import type { ManagedPane } from '@/lib/pane-manager/pane-manager-types'
import { isWindowsDesktopClient } from '@/lib/files/os-open/windows-path-access'
import { shellEscapePath } from '../../../shared/shell/launch/shell-path-quoting'
import { toRuntimeExecutionHostId } from '../../../shared/execution-host/execution-host'
import { toWindowsWslPath } from '../../../shared/file-access/wsl-paths'
import { desktopDistro, onWindowsWsl } from './wsl-desktop'
import { wslSpelling } from './wsl-paths'
import { previewPaths } from './PathPreview'

export function terminalPaths(
  context: TerminalPaneMenuPasteContext,
  pane: ManagedPane | null,
  cwdRef: React.RefObject<PaneCwdMap>
) {
  if (!pane || !isWindowsDesktopClient() || paneIsCoveredByNativeChat(pane)) {
    return
  }
  const transport = context.paneTransportsRef.current.get(pane.id)
  const ptyId = transport?.getPtyId()
  if (!transport || !ptyId) {
    return
  }
  const owner = captureTerminalDropTransportOwner(transport)
  if (!owner || owner.connectionId) {
    return
  }
  const host = owner.runtimeEnvironmentId
    ? toRuntimeExecutionHostId(owner.runtimeEnvironmentId)
    : owner.executionHostId
  if (host !== 'local' && !onWindowsWsl(host)) {
    return
  }
  const cwd = context.cwd ?? ''
  const local =
    host === 'local' ? getLocalWslDropTarget(useAppStore.getState(), context.worktreeId, cwd) : null
  const isWsl = !!local || host !== 'local'
  async function perform(operation: 'open' | 'paste') {
    if (!pane || !transport || !owner) {
      return
    }
    const distro = local?.distro ?? (isWsl ? await desktopDistro(host) : null)
    const check = () => {
      owner.assertCurrent()
      if (
        !context.managerRef.current
          ?.getPanes()
          .some((p) => p.terminal === pane.terminal && p.leafId === pane.leafId) ||
        transport !== context.paneTransportsRef.current.get(pane.id) ||
        transport.getPtyId() !== ptyId ||
        !transport.isConnected() ||
        paneIsCoveredByNativeChat(pane)
      ) {
        throw new Error('Terminal changed')
      }
    }
    if (operation === 'open') {
      const dir = await resolveSplitCwd({
        paneCwdMap: cwdRef.current,
        sourcePaneId: pane.id,
        sourcePtyId: ptyId ?? null,
        fallbackCwd: cwd
      })
      check()
      const path =
        host === 'local' && distro && dir.startsWith('/') ? toWindowsWslPath(dir, distro) : dir
      if (!path || !(await window.api.shell.openTerminalDirectory?.(path, host))) {
        toast.error(desktopCopy('noDirectory'))
      }
      return
    }
    const clip = await window.api.ui.readClipboardPasteContent()
    const raw = clip.filePaths.length
      ? clip.filePaths
      : clip.text
          .trim()
          .split(/\r?\n/)
          .map((line) => line.trim().replace(/^"(.*)"$/, '$1'))
    const paths = raw.map((path) => wslSpelling(path, distro))
    if (!paths.length || paths.some((p) => !p)) {
      toast.error(desktopCopy('absolutePath'))
      return
    }
    const clean = paths.filter((p): p is string => !!p)
    check()
    const choice = await previewPaths(clean)
    if (!choice) {
      return
    }
    check()
    const text =
      (choice === 'cd' ? 'cd -- ' : '') + clean.map((p) => shellEscapePath(p, 'posix')).join(' ')
    await executeTerminalPaneMenuPasteText(context, pane, 'context-menu', text)
  }
  return {
    open: () => void perform('open').catch(() => toast.error(desktopCopy('directoryChanged'))),
    paste: isWsl
      ? () => void perform('paste').catch(() => toast.error(desktopCopy('pasteFailed')))
      : undefined
  }
}
