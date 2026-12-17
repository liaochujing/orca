import type { PublicKnownRuntimeEnvironment } from './runtime-environments'
import { isLoopbackWslCandidate } from '../../custom/loopback-wsl-environment'
import type { RuntimeHostStatusSnapshot } from '../host-status/runtime-host-status'

type Pairing = Pick<PublicKnownRuntimeEnvironment, 'id'> & Partial<PublicKnownRuntimeEnvironment>

export function loopbackWslIdentity(
  env: Pairing | undefined,
  snapshot: RuntimeHostStatusSnapshot | null | undefined
): string | null {
  if (
    !env ||
    env.connectionDependency !== 'ssh-tunnel' ||
    !isLoopbackWslCandidate(env) ||
    snapshot?.environmentId !== env.id ||
    snapshot.retired ||
    snapshot.sharedHost ||
    snapshot.verification !== 'verified' ||
    snapshot.pairingRevision !== (env.pairingRevision ?? env.createdAt) ||
    snapshot.status?.hostPlatform !== 'linux'
  ) {
    return null
  }
  return snapshot.status.hostDescriptor?.installationId || null
}
