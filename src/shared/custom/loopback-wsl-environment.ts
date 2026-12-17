import type {
  KnownRuntimeEnvironment,
  OrcadDeploymentLink
} from '../remote-runtime/host-catalog/runtime-environment-schemas'

const LOOPBACK_WS_ENDPOINT_PATTERN =
  /^wss?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i

type LoopbackWslEnvironment = {
  name?: string | null
  orcadDeployment?: OrcadDeploymentLink | null
  sshAccess?: KnownRuntimeEnvironment['sshAccess'] | null
  connectionDependency?: KnownRuntimeEnvironment['connectionDependency']
  endpoints?: readonly { endpoint: string }[] | null
}

export function isLoopbackWslCandidate(environment: LoopbackWslEnvironment): boolean {
  if (environment.orcadDeployment || environment.sshAccess) {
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

/** Loopback alone cannot distinguish a paired WSL from a tunnel to a different computer. */
export function isLoopbackWslRuntimeEnvironment(environment: LoopbackWslEnvironment): boolean {
  return !environment.connectionDependency && isLoopbackWslCandidate(environment)
}
