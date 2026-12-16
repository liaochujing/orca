import { desktopCopy } from '@/custom/desktop-copy'
import { toast } from 'sonner'
import {
  getWindowsPathAccess,
  isLoopbackWslRuntimeHost,
  isWindowsDesktopClient
} from '@/lib/files/os-open/windows-path-access'
import {
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../../shared/execution-host/execution-host'
import { parseWslUncPath } from '../../../shared/file-access/wsl-paths'
import { pathVariants } from './wsl-paths'

export function onWindowsWsl(host: string | null | undefined): boolean {
  return !!getWindowsPathAccess(host) || isLoopbackWslRuntimeHost(host)
}
export async function desktopDistro(host: ExecutionHostId): Promise<string | null> {
  return (
    getWindowsPathAccess(host)?.wslDistro ?? (await window.api.shell.wslPathDistro?.(host)) ?? null
  )
}
export function pathCopyActions(
  path: string,
  root: string,
  environment: string | null,
  distro?: string | null
) {
  if (!isWindowsDesktopClient()) {
    return []
  }
  const host = environment ? toRuntimeExecutionHostId(environment) : null
  if (host && !onWindowsWsl(host)) {
    return []
  }
  const known = host
    ? getWindowsPathAccess(host)?.wslDistro
    : (distro ?? parseWslUncPath(root)?.distro)
  if (!host && !known && !/^[A-Za-z]:[\\/]/.test(path)) {
    return []
  }
  const formats = {
    win: desktopCopy('windowsPath'),
    linux: desktopCopy('wslPath'),
    relative: desktopCopy('relativePath')
  }
  const initial = pathVariants(path, root, known ?? null)
  if (!initial && !known && !host) {
    return []
  }
  return (['win', 'linux', 'relative'] as const).flatMap((key) => {
    if (key === 'relative' && !initial?.relative) {
      return []
    }
    return [
      {
        label: `${desktopCopy('copy')} ${formats[key]}`,
        run: async () => {
          try {
            const name = known ?? (host ? await desktopDistro(host) : null)
            const text = pathVariants(path, root, name)?.[key]
            if (!text) {
              toast.error(desktopCopy('noDistro'))
              return
            }
            await window.api.ui.writeClipboardText(text)
            toast.success(`${desktopCopy('copied')} ${formats[key]}`)
          } catch {
            toast.error(desktopCopy('copyFailed'))
          }
        }
      }
    ]
  })
}
