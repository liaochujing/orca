import { attention } from './idle-attention'
import { hostInputFacts, hostSaysUntouched, rememberHostClear } from './idle-host-facts'
import { closeEmptyChat, confirmChat } from './idle-chat'
import { useAppStore } from '@/store/index'
import { readLastTerminalInputAt } from '@/lib/terminal/input/terminal-input-activity-coalescing'
import { readKeyedTerminalInputAt } from '@/store/keyed-subscriptions/terminal-input-activity-store'
import { dispatchWorkspaceTabCommand } from '@/lib/workspace/tabs/workspace-tab-commands'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import { runtimeEnvironmentSupportsCapability } from '@/runtime/rpc/compatibility/runtime-capability-proof'
import { inspectRuntimeTerminalProcess } from '@/runtime/hosted-terminals/inspection/runtime-terminal-process-inspection'
import { getRemoteRuntimeTerminalHandle } from '@/runtime/hosted-terminals/identity/remote-runtime-pty-owner'
import { resolveHostSessionTabIdForWebSessionTab } from '@/runtime/web-session-tabs-sync/identity/tracking-mappings'
import { toHostSessionTabId } from '../../../shared/workspace-layout/terminal-surface-id'
import { SESSION_TABS_CONTINUE_TERMINAL_IN_CHAT_RUNTIME_CAPABILITY } from '../../../shared/remote-runtime/protocol/session-tabs-runtime-capabilities'
import type { RuntimeMobileSessionTabCloseResult } from '../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import type { IdleSession, IdleSkip } from '../../../shared/window-ownership/desktop-tools'
import { desktopLiteAvailable } from './desktop-lite'
import { candidate, lastIdleSkip, type Candidate } from './idle-candidates'
import { terminalConversation } from './idle-conversation'
import type { IdleSkipReason } from './idle-skip'
import { locationOf } from './desk-navigation'
import { deskProject } from './desk-workspace'
import { processAllowsClose } from './idle-state'
import { deskPanelOpen } from './DeskPanel'

const closing = new Set<string>()
function tabOf(item: IdleSession) {
  const { worktreeId, tabId } = item.location
  return useAppStore.getState().unifiedTabsByWorktree[worktreeId]?.find((t) => t.id === tabId)
}

function rebuild(item: IdleSession) {
  const tab = tabOf(item)
  return (tab && candidate(tab)) || null
}

function current(item: IdleSession) {
  const latest = rebuild(item)
  return latest?.item.identity === item.identity ? latest : null
}

type Miss = (reason: IdleSkipReason, at?: number) => void

async function checked(
  c: Candidate,
  automatic: boolean,
  miss: Miss = () => {}
): Promise<IdleSession | null> {
  const { item, pty } = c
  if (automatic && item.visible) {
    return null
  }
  if (item.kind === 'agent-session') {
    // The status feed confirms turns but cannot attest to the absence of a remote viewer.
    if (await confirmChat(c, automatic)) {
      return item
    }
    miss('chat')
    return null
  }
  if (!pty) {
    miss('noPty')
    return null
  }
  const proof = await attention({ ...c, pty, worktreeId: item.location.worktreeId })
  const facts = hostInputFacts(proof)
  if (!proof) {
    miss('unreachable')
    return null
  }
  if (typeof proof.shownRemotely !== 'boolean' || !facts) {
    miss('oldHost')
    return null
  }
  // The pane was timed from the `/clear` the list knew; a first or different answer re-times it.
  const fresh = rememberHostClear(pty, facts) ? rebuild(item) : c
  if (!fresh) {
    // A closed tab never reached candidate(): what lastIdleSkip holds is another tab's.
    miss((tabOf(item) && lastIdleSkip()) || 'changed')
    return null
  }
  if (fresh.pty !== pty || fresh.hostClear !== facts.clearedAt) {
    miss('changed')
    return null
  }
  if (!hostSaysUntouched(facts)) {
    if (facts.typedInputAt === null) {
      miss('unsure')
    } else {
      miss('typed', facts.typedInputAt)
    }
    return null
  }
  const conversation = terminalConversation(fresh, facts.clearedAt)
  if (conversation) {
    miss(conversation)
    return null
  }
  if (proof.shownRemotely) {
    return automatic ? null : { ...fresh.item, guarded: true }
  }
  return fresh.item
}

function candidates(skipped?: IdleSkip[]) {
  if (!desktopLiteAvailable) {
    return []
  }
  const list: Candidate[] = []
  const now = Date.now()
  for (const tabs of Object.values(useAppStore.getState().unifiedTabsByWorktree)) {
    for (const tab of tabs ?? []) {
      const c = candidate(tab, now)
      const reason = lastIdleSkip()
      if (c) {
        list.push(c)
      } else if (skipped && reason) {
        const location = locationOf(tab)
        if (location && (tab.contentType === 'terminal' || tab.contentType === 'agent-session')) {
          const project = deskProject(tab.worktreeId)
          skipped.push({ location, project, kind: tab.contentType, reason })
        }
      }
    }
  }
  return list
}

/** This window's idle terminals and chats, and why each of its others is left out. */
export async function idleSessions(): Promise<{ idle: IdleSession[]; skipped: IdleSkip[] }> {
  const idle: IdleSession[] = []
  const skipped: IdleSkip[] = []
  const todo = candidates(skipped)
  const worker = async () => {
    while (todo.length) {
      const next = todo.pop()
      if (!next) {
        break
      }
      const { location, project, kind } = next.item
      const miss: Miss = (reason, at) =>
        skipped.push({ location, project, kind, reason, ...(at ? { at } : {}) })
      const item = await checked(next, false, miss).catch(() => {
        miss('unreachable')
        return null
      })
      if (item && current(item)) {
        idle.push(item)
      } else if (item) {
        miss('changed')
      }
    }
  }
  await Promise.all([worker(), worker()])
  return { idle, skipped }
}

// Any input this window saw (pointer included) while a close is being checked calls it off.
function localInputAt(c: Candidate): number | undefined {
  if (!c.scope) {
    return undefined
  }
  // Keystroke stamps live in the keyed input store, plus any stamps still pending the old map.
  const stored = readLastTerminalInputAt(
    useAppStore.getState().lastTerminalInputAtByPaneKey,
    c.scope
  )
  return readKeyedTerminalInputAt({ [c.scope]: stored }, c.scope)
}

async function safeProcess(c: Candidate, automatic: boolean) {
  if (!c.pty) {
    return false
  }
  const process = await inspectRuntimeTerminalProcess(c.pty, { scanChildProcesses: true })
  return processAllowsClose(process, automatic, c.agent)
}

export async function closeIdle(
  item: IdleSession,
  automatic: boolean,
  enabled = () => true
): Promise<boolean> {
  if (!desktopLiteAvailable || item.guarded || closing.has(item.identity)) {
    return false
  }
  const original = current(item)
  // A paired host's terminal carries no startup mark, so only this computer's terminals close on their own.
  const unmarkedRemote = original?.item.kind === 'terminal' && !!original.environment
  if (!original || (automatic && (original.item.visible || original.startup || unmarkedRemote))) {
    return false
  }
  closing.add(item.identity)
  const inputBefore = localInputAt(original)
  try {
    const { environment, pty } = original
    if (pty) {
      // Check the owner before a process probe so disused or disconnected hosts stay asleep.
      if (automatic && environment && !(await checked(original, true))) {
        return false
      }
      if (
        environment &&
        !(await runtimeEnvironmentSupportsCapability(
          environment,
          SESSION_TABS_CONTINUE_TERMINAL_IN_CHAT_RUNTIME_CAPABILITY
        ))
      ) {
        return false
      }
      if (!(await safeProcess(original, automatic))) {
        return false
      }
    }
    const verified = await checked(original, automatic)
    const fresh = current(item)
    if (
      !verified ||
      verified.guarded ||
      !fresh ||
      localInputAt(fresh) !== inputBefore ||
      !enabled() ||
      (automatic && (fresh.item.visible || deskPanelOpen())) ||
      (!item.visible && fresh.item.visible)
    ) {
      return false
    }
    const { worktreeId, tabId } = item.location
    if (item.kind === 'agent-session') {
      return await closeEmptyChat(fresh, () => {
        const live = current(item)
        return (
          !!live &&
          enabled() &&
          (!automatic || !deskPanelOpen()) &&
          (!live.item.visible || (!automatic && item.visible))
        )
      })
    }
    if (environment && pty) {
      // Bind the close to this exact PTY; no optimistic prune, force or replay on a reconnect.
      const terminal = getRemoteRuntimeTerminalHandle(pty)
      const tab = useAppStore
        .getState()
        .unifiedTabsByWorktree[worktreeId]?.find((t) => t.id === tabId)
      if (!terminal || !tab) {
        return false
      }
      const hostTab =
        resolveHostSessionTabIdForWebSessionTab({
          environmentId: environment,
          worktreeId,
          tabId: tab.entityId
        }) ?? toHostSessionTabId(tab.entityId)
      const result = await callRuntimeRpc<RuntimeMobileSessionTabCloseResult>(
        { kind: 'environment', environmentId: environment },
        'session.tabs.close',
        {
          worktree: toRuntimeWorktreeSelector(worktreeId),
          tabId: hostTab,
          terminal,
          reason: 'user'
        },
        {
          timeoutMs: 6000,
          expectedEnvironmentPairingRevision: fresh.revision,
          expectedEnvironmentRuntimeId: fresh.runtime
        }
      )
      return result.closed === true && !result.refused
    }
    return dispatchWorkspaceTabCommand({
      type: 'close',
      target: { kind: 'tab', worktreeId, tabId },
      bulk: true
    })
  } finally {
    closing.delete(item.identity)
  }
}

// A refused automatic close is not retried until its identity changes or the pause ends.
const refused = new Map<string, number>()
const REFUSED_PAUSE_MS = 15 * 60_000

export async function closeBackgroundIdle(enabled: () => boolean) {
  if (deskPanelOpen()) {
    return
  }
  const now = Date.now()
  for (const [identity, until] of refused) {
    if (until <= now) {
      refused.delete(identity)
    }
  }
  for (const c of candidates()) {
    if (!enabled() || deskPanelOpen()) {
      return
    }
    if (c.item.visible || c.startup || c.environment || refused.has(c.item.identity)) {
      continue
    }
    if (!(await closeIdle(c.item, true, enabled).catch(() => false)) && enabled()) {
      refused.set(c.item.identity, Date.now() + REFUSED_PAUSE_MS)
    }
  }
}
