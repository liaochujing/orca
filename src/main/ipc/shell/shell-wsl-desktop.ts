import { shell } from 'electron'
import { statWithoutArchiveLock } from '../../filesystem/asar-transparent-fs'
import { resolveWindowsPathAccess } from '../../windows/windows-path-access-host'
import { resolveOwnedPathTarget } from './shell-owned-path-target'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import type { RuntimeStore } from '../../runtime/construction/runtime-store-contract'
export function registerWindowsDirectoryHandlers(ipc: IpcHandleRegistrar, store: RuntimeStore) {
  ipc.handle(
    'shell:wslPathDistro',
    async (_event, host: unknown) => (await resolveWindowsPathAccess(host))?.wslDistro ?? null
  )
  ipc.handle('shell:openTerminalDirectory', async (_event, path: string, host: unknown) => {
    if (process.platform !== 'win32' || typeof path !== 'string') {
      return false
    }
    const target = await resolveOwnedPathTarget(path, host, store)
    if (!target.ok || !(await statWithoutArchiveLock(target.path)).isDirectory()) {
      return false
    }
    return (await shell.openPath(target.path)) === ''
  })
}
