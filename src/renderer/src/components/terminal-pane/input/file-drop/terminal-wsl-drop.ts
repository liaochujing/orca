import { desktopCopy } from '@/custom/desktop-copy'
import { previewPaths } from '@/custom/PathPreview'
import { desktopDistro, onWindowsWsl } from '@/custom/wsl-desktop'
import { wslSpelling } from '@/custom/wsl-paths'
import { isWindowsDesktopClient } from '@/lib/files/os-open/windows-path-access'
import { toRuntimeExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { shellEscapePath } from '../../../../../../shared/shell/launch/shell-path-quoting'
import { writeTerminalPastePtyInput } from '../paste/terminal-pty-paste-writer'
import { toast } from 'sonner'

import type {
  deliverNativeTerminalFileDrop,
  pasteResolvedDropPaths
} from './terminal-native-file-drop'
import { getCurrentTerminalDropTransport } from './terminal-drop-target'
import { recordTerminalUserInputForLeaf } from '../terminal-input-activity'
import { invalidateDeskLineForLeaf } from '@/custom/idle-input'
export async function handleWslDrop(
  args: Parameters<typeof deliverNativeTerminalFileDrop>[0],
  insert: typeof pasteResolvedDropPaths
) {
  const { manager, paneTransports, tabId, pane, dataPaths, dropTarget, owner, localWslDrop } = args
  const runtimeHost = owner?.runtimeEnvironmentId
    ? toRuntimeExecutionHostId(owner.runtimeEnvironmentId)
    : null
  if (
    owner &&
    !owner.connectionId &&
    isWindowsDesktopClient() &&
    (runtimeHost ? onWindowsWsl(runtimeHost) : localWslDrop)
  ) {
    const distro = runtimeHost ? await desktopDistro(runtimeHost) : (localWslDrop?.distro ?? null)
    const paths = dataPaths.map((p) => wslSpelling(p, distro)).filter((p): p is string => !!p)
    if (paths.length > 0 && paths.length === dataPaths.length) {
      const choice = await previewPaths(paths, !!runtimeHost)
      if (!choice) {
        return true
      }
      owner.assertCurrent()
      if (choice === 'cd') {
        const transport = getCurrentTerminalDropTransport(manager, paneTransports, dropTarget)
        if (
          !transport ||
          !(await writeTerminalPastePtyInput(
            transport,
            `cd -- ${shellEscapePath(paths[0]!, 'posix')}`,
            'driving'
          ))
        ) {
          toast.error(desktopCopy('dropChanged'))
        } else {
          recordTerminalUserInputForLeaf(tabId, pane.leafId)
          invalidateDeskLineForLeaf(tabId, pane.leafId)
        }
        return true
      }
      if (choice === 'insert') {
        await insert({
          ...args,
          paths,
          targetShell: 'posix',
          previewPaths: dataPaths,
          assertCurrent: owner.assertCurrent
        })
        return true
      }
    }
  }
  return false
}
