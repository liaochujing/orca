import type {
  KnownRuntimeEnvironment,
  OrcadDeploymentLink
} from '../remote-runtime/host-catalog/runtime-environment-schemas'

const LOOPBACK_WS_ENDPOINT_PATTERN =
  /^wss?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i

/** A manually paired loopback WSL environment on the same Windows host (without a managed wsl-host deployment). */
export function isLoopbackWslRuntimeEnvironment(environment: {
  name?: string | null
  orcadDeployment?: OrcadDeploymentLink | null
  sshAccess?: KnownRuntimeEnvironment['sshAccess'] | null
  connectionDependency?: KnownRuntimeEnvironment['connectionDependency']
  endpoints?: readonly { endpoint: string }[] | null
}): boolean {
  if (environment.orcadDeployment || environment.sshAccess || environment.connectionDependency) {
    return false
  }
  if (!environment.name || !/\bwsl\b/i.test(environment.name)) {
    return false
  }
  return Boolean(
    environment.endpoints?.length &&
    environment.endpoints.every((ep) => LOOPBACK_WS_ENDPOINT_PATTERN.test(ep.endpoint))
  )
}
