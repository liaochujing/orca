import type { AgentSessionHistoryResult } from '../../../shared/agent-session/agent-session-wire'
import { isAgentSessionContextClear } from '../../../shared/agent-session/conversation-context/agent-session-context-clear'
import { structuredSessionBackgroundTasksHoldWork } from '../../../shared/agent-session/view/structured-session-background-tasks-view'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { admitStructuredAgentSession } from '@/lib/agent-session/structured-agent-session-busy'
import { useAppStore } from '@/store/index'
import type { Candidate } from './idle-candidates'

// The summary's latestPrompt can predate /clear. Require the host's actual divider at the tail.
export async function confirmChat(c: Candidate, automatic: boolean): Promise<boolean> {
  if (automatic) {
    if (c.environment) {
      return false
    }
    const [mobile, desktop] = await Promise.all([
      window.api.mobile.listDevices(),
      window.api.mobile.listRuntimeAccessGrants()
    ])
    if (mobile.devices.length || desktop.grants.length) {
      return false
    }
  }
  const result = await callRuntimeRpc<AgentSessionHistoryResult>(
    c.environment ? { kind: 'environment', environmentId: c.environment } : { kind: 'local' },
    'agentSession.history',
    { sessionId: c.entity, direction: 'tail', limit: 1 },
    {
      timeoutMs: 3500,
      background: true,
      expectedEnvironmentPairingRevision: c.revision,
      expectedEnvironmentRuntimeId: c.runtime
    }
  )
  if (!result.ok) {
    return false
  }
  const { page } = result
  if (
    page.hasNewer ||
    page.working !== false ||
    page.nextQueuedMessageId !== null ||
    page.queuedMessages?.length ||
    page.backgroundTasks === undefined ||
    structuredSessionBackgroundTasksHoldWork(page.backgroundTasks) ||
    page.actionablePromptIds?.length !== 0 ||
    page.latestTurn === undefined ||
    page.latestTurn?.turn.state === 'running' ||
    page.latestTurn?.turn.state === 'unverifiable'
  ) {
    return false
  }
  if (c.item.reset && isAgentSessionContextClear(page.items.at(-1)?.body)) {
    return true
  }
  return (
    page.latestTurn === null &&
    !page.hasOlder &&
    !page.submissions.length &&
    !page.items.some((row) => row.body.kind === 'message')
  )
}

export async function closeEmptyChat(c: Candidate, allowed: () => boolean): Promise<boolean> {
  const { worktreeId, tabId } = c.item.location
  const tab = useAppStore.getState().unifiedTabsByWorktree[worktreeId]?.find((t) => t.id === tabId)
  if (!tab || tab.entityId !== c.entity || !tab.executionHostId) {
    return false
  }
  let accepted = false
  await admitStructuredAgentSession(worktreeId, tab, 'close', (busy, attempt) => {
    if (!busy && attempt.current() && allowed()) {
      accepted = useAppStore.getState().closeUnifiedTab(tab.id) !== null
    }
  })
  return accepted
}
