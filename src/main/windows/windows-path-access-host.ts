import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { parseRoutableExecutionHostId } from '../../shared/execution-host/execution-host'
import {
  windowsPathAccess,
  type WindowsPathAccess
} from '../../shared/file-access/windows-path-access'
import { isLoopbackWslRuntimeEnvironment } from '../../shared/custom/loopback-wsl-environment'
import { listEnvironments } from '../../shared/remote-runtime/host-store/runtime-environment-store'
import { resolveWslDefaultDistro } from '../wsl/discovery/wsl-default-distro'
import { getWslHostService } from '../wsl/host-lifecycle/wsl-host-service-instance'

async function resolveLoopbackWslDistro(environmentId: string): Promise<string | null> {
  try {
    const environments = await listEnvironments(getAppEnvironment().getPath('userData'))
    const env = environments.find((entry) => entry.id === environmentId)
    if (!env || !isLoopbackWslRuntimeEnvironment(env)) {
      return null
    }
    const defaultDistro = await resolveWslDefaultDistro()
    return typeof defaultDistro === 'string' && defaultDistro.trim().length > 0
      ? defaultDistro.trim()
      : null
  } catch {
    return null
  }
}

export async function resolveWindowsPathAccess(
  ownerHostId: unknown,
  platform: NodeJS.Platform = process.platform
): Promise<WindowsPathAccess | null> {
  if (typeof ownerHostId !== 'string') {
    return null
  }
  const host = parseRoutableExecutionHostId(ownerHostId)
  let distro: string | null = null
  if (platform === 'win32' && host?.kind === 'runtime') {
    distro =
      (await getWslHostService()?.recordForEnvironment(host.environmentId))?.distro ??
      (await resolveLoopbackWslDistro(host.environmentId))
  }
  return windowsPathAccess(ownerHostId, {
    platform,
    wslDistroForEnvironment: () => distro
  })
}
