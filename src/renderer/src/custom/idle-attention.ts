import type { RuntimeTerminalListResultWithoutPreview } from '../../../shared/terminal/runtime/runtime-terminal-contracts'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import { getRemoteRuntimeTerminalHandle } from '@/runtime/hosted-terminals/identity/remote-runtime-pty-owner'
export async function attention({
  worktreeId,
  pty,
  environment,
  revision,
  runtime
}: {
  worktreeId: string
  pty: string
  environment?: string
  revision?: number
  runtime?: string
}) {
  if (!pty) {
    return null
  }
  if (!environment) {
    return (await window.api.pty.getTerminalAttention([pty]))[pty]
  }
  const handle = getRemoteRuntimeTerminalHandle(pty)
  if (!handle) {
    return null
  }
  const result = await callRuntimeRpc<RuntimeTerminalListResultWithoutPreview>(
    { kind: 'environment', environmentId: environment },
    'terminal.list',
    {
      worktree: toRuntimeWorktreeSelector(worktreeId),
      handles: [handle],
      limit: 64,
      requireFreshPtyLiveness: true,
      includeVisualLayouts: false,
      includePreview: false,
      includeAttention: true
    },
    {
      background: true,
      timeoutMs: 5000,
      expectedEnvironmentPairingRevision: revision,
      expectedEnvironmentRuntimeId: runtime
    }
  )
  if (result.truncated) {
    return null
  }
  const live = result.terminals.filter(
    (t) => t.handle === handle && t.worktreeId === worktreeId && t.connected && !t.orphaned
  )
  return live.length === 1 ? live[0]?.attention : null
}
