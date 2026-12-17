import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { parseRoutableExecutionHostId } from '../../shared/execution-host/execution-host'
import {
  windowsPathAccess,
  type WindowsPathAccess
} from '../../shared/file-access/windows-path-access'
import { join } from 'node:path'
import { isLoopbackWslCandidate } from '../../shared/custom/loopback-wsl-environment'
import { loopbackWslIdentity } from '../../shared/remote-runtime/host-catalog/loopback-wsl-identity'
import { listEnvironments } from '../../shared/remote-runtime/host-store/runtime-environment-store'
import { resolveWslDefaultDistro } from '../wsl/discovery/wsl-default-distro'
import { getWslHostService } from '../wsl/host-lifecycle/wsl-host-service-instance'

async function resolveLoopbackWslDistro(environmentId: string): Promise<string | null> {
  try {
    const environments = await listEnvironments(getAppEnvironment().getPath('userData'))
    const env = environments.find((entry) => entry.id === environmentId)
    if (!env || !isLoopbackWslCandidate(env)) {
      return null
    }
    const defaultDistro = await resolveWslDefaultDistro()
    if (typeof defaultDistro !== 'string' || !defaultDistro.trim()) {
      return null
    }
    const distro = defaultDistro.trim()
    if (!env.connectionDependency) {
      return distro
    }
    const { getRuntimeEnvironmentStatusSnapshot } =
      await import('../ipc/runtime-environments/connections/runtime-environment-request-connections')
    const identity = () =>
      loopbackWslIdentity(env, getRuntimeEnvironmentStatusSnapshot(environmentId))
    const expected = identity()
    if (!expected) {
      return null
    }
    const { isWslDistroRunningForBackgroundWork } =
      await import('../wsl/discovery/wsl-background-distro-gate')
    if (!(await isWslDistroRunningForBackgroundWork(distro))) {
      return null
    }
    const { wslHomeUnlessStopped } = await import('../wsl/discovery/wsl-home-unless-stopped')
    const home = await wslHomeUnlessStopped(distro)
    if (!home) {
      return null
    }
    const { readExistingHostInstallationId } =
      await import('../runtime/hosts/platform-probe/host-descriptor')
    const id = await readExistingHostInstallationId(join(home, '.orca'))
    return id === expected && identity() === expected ? distro : null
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
