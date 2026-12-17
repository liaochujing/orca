import { readAppRuntimeStatuses } from '@/store/slices/runtime-status/views/app-runtime-status-binding'
import { toRuntimeExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { loopbackWslIdentity } from '../../../../../shared/remote-runtime/host-catalog/loopback-wsl-identity'
import type { PublicKnownRuntimeEnvironment } from '../../../../../shared/remote-runtime/host-catalog/runtime-environments'

type Pairing = Pick<PublicKnownRuntimeEnvironment, 'id'> & Partial<PublicKnownRuntimeEnvironment>
const checks = new Map<string, { key: string; local: boolean }>()
const listeners = new Set<() => void>()

function keyFor(env: Pairing) {
  if (!env.connectionDependency) {
    return null
  }
  const snapshot = readAppRuntimeStatuses().get(env.id)?.snapshot
  const id = loopbackWslIdentity(env, snapshot)
  return (
    id && JSON.stringify([env.pairingRevision ?? env.createdAt, id, snapshot?.status?.runtimeId])
  )
}

export function verifiedLocalWsl(env: Pairing): boolean {
  const check = checks.get(env.id)
  return !!check?.local && check.key === keyFor(env)
}

export function subscribeLocalWsl(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// Recheck on a new pairing or server instance, never on each hover or status heartbeat.
export function checkLocalWsl(environments: readonly Pairing[]) {
  const current = new Set<string>()
  for (const env of environments) {
    const key = keyFor(env)
    if (!key) {
      continue
    }
    current.add(env.id)
    const previous = checks.get(env.id)
    if (previous?.key === key) {
      continue
    }
    const check = { key, local: false }
    checks.set(env.id, check)
    if (previous?.local) {
      listeners.forEach((notify) => notify())
    }
    void window.api.shell
      .wslPathDistro?.(toRuntimeExecutionHostId(env.id))
      .then((distro) => {
        if (distro && checks.get(env.id) === check && keyFor(env) === key) {
          check.local = true
          listeners.forEach((notify) => notify())
        }
      })
      .catch(() => {})
  }
  for (const [id, check] of checks) {
    if (!current.has(id)) {
      checks.delete(id)
      if (check.local) {
        listeners.forEach((notify) => notify())
      }
    }
  }
}
