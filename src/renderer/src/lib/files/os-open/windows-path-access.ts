import {
  parseRoutableExecutionHostId,
  toRuntimeExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import {
  windowsPathAccess,
  type WindowsPathAccess
} from '../../../../../shared/file-access/windows-path-access'
import type { PublicKnownRuntimeEnvironment } from '../../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { isLoopbackWslRuntimeEnvironment } from '../../../../../shared/custom/loopback-wsl-environment'
import { isWebClientLocation } from '../../../app-shell/platform/web-client-location'

type WslEnvironmentSource = readonly (Pick<
  PublicKnownRuntimeEnvironment,
  'id' | 'orcadDeployment'
> &
  Partial<Pick<PublicKnownRuntimeEnvironment, 'name' | 'endpoints' | 'sshAccess'>>)[]

// Why an accessor, not an import of the store: path guards load from inside store slices.
let readKnownEnvironments: () => WslEnvironmentSource = () => []

export function registerWindowsPathAccessEnvironments(read: () => WslEnvironmentSource): void {
  readKnownEnvironments = read
}

/** The desktop's own OS; a web client has no Windows shell to hand paths to. */
function getDesktopPlatform(): NodeJS.Platform | null {
  if (isWebClientLocation() || typeof navigator === 'undefined') {
    return null
  }
  return navigator.userAgent.includes('Windows') ? 'win32' : null
}

/** A Windows desktop can add a Windows drive folder as a project on this computer. */
export function isWindowsDesktopClient(): boolean {
  return getDesktopPlatform() === 'win32'
}

/** True when a path spells a local Windows drive (`C:\...` / `D:/...`) while running on Windows Desktop. */
export function isClientLocalWindowsDrivePath(pathValue: string): boolean {
  return isWindowsDesktopClient() && /^[A-Za-z]:[\\/]/.test(pathValue)
}

/** True for a manually paired loopback WSL environment on this Windows desktop (main resolves the real distro). */
export function isLoopbackWslRuntimeHost(
  ownerHostId: string | null | undefined,
  environments?: WslEnvironmentSource
): boolean {
  if (!isWindowsDesktopClient() || !ownerHostId) {
    return false
  }
  const host = parseRoutableExecutionHostId(ownerHostId)
  if (host?.kind !== 'runtime') {
    return false
  }
  const entry = (environments ?? readKnownEnvironments()).find((e) => e.id === host.environmentId)
  return Boolean(entry && isLoopbackWslRuntimeEnvironment(entry))
}

/** {@link windowsPathAccess} for the owner host, from the WSL hosts the renderer knows. */
export function getWindowsPathAccess(
  ownerHostId: string | null | undefined,
  environments?: WslEnvironmentSource
): WindowsPathAccess | null {
  return windowsPathAccess(ownerHostId, {
    platform: getDesktopPlatform(),
    wslDistroForEnvironment: (environmentId) => {
      const deployment = (environments ?? readKnownEnvironments()).find(
        (entry) => entry.id === environmentId
      )?.orcadDeployment
      return deployment?.kind === 'wsl' ? deployment.distro : null
    }
  })
}

export type WslHostWindowsPathAccess = { environmentId: string; access: WindowsPathAccess }

/** Each WSL host whose paths Windows reaches; none off Windows or while the experiment is off. */
export function listWslHostWindowsPathAccess(
  environments: WslEnvironmentSource,
  wslHostsEnabled: boolean
): WslHostWindowsPathAccess[] {
  if (!wslHostsEnabled) {
    return []
  }
  return environments.flatMap((environment) => {
    const access = getWindowsPathAccess(toRuntimeExecutionHostId(environment.id), environments)
    return access ? [{ environmentId: environment.id, access }] : []
  })
}
