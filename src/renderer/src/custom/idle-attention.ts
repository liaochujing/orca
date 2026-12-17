import type { RuntimeTerminalListResultWithoutPreview } from '../../../shared/terminal/runtime/runtime-terminal-contracts'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import {
  getRemoteRuntimeTerminalHandle,
  getRemoteRuntimePtyEnvironmentId
} from '@/runtime/hosted-terminals/identity/remote-runtime-pty-owner'
import { useAppStore } from '@/store/index'
import { parsePaneKey } from '../../../shared/workspace-layout/stable-pane-id'
import { noInputSinceOpenOrClear } from './idle-state'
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

const receipts = new Map<string, { since: number; stamp: number }>()
export async function rememberClearReceipt(scope: string, since: number): Promise<void> {
  const pane = parsePaneKey(scope)
  if (!pane) {
    return
  }
  const state = useAppStore.getState()
  const pty = state.terminalLayoutsByTabId[pane.tabId]?.ptyIdsByLeafId?.[pane.leafId]
  const worktreeId = Object.keys(state.tabsByWorktree).find((id) =>
    state.tabsByWorktree[id]?.some((tab) => tab.id === pane.tabId)
  )
  if (!pty || !worktreeId) {
    return
  }
  const proof = await attention({
    pty,
    worktreeId,
    environment: getRemoteRuntimePtyEnvironmentId(pty) ?? undefined
  })
  if (typeof proof?.lastInputAt === 'number' && noInputSinceOpenOrClear(proof.lastInputAt, since)) {
    const first = receipts.keys().next().value
    if (first && receipts.size >= 512) {
      receipts.delete(first)
    }
    if ((receipts.get(pty)?.since ?? 0) <= since) {
      receipts.set(pty, { since, stamp: proof.lastInputAt })
    }
  }
}

export function matchesClearReceipt(pty: string, since: number, stamp: number | null) {
  const receipt = receipts.get(pty)
  return receipt?.since === since && receipt.stamp === stamp
}
