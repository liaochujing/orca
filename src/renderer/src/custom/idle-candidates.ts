import { readRuntimeHostStatusEntry } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { getRuntimeEnvironmentRevision } from '@/runtime/rpc/environment-revisions/runtime-environment-revision'
import { toRuntimeExecutionHostId } from '../../../shared/execution-host/execution-host'
import type { Tab } from '../../../shared/workspace-layout/tab-groups/tab-types'
import type { IdleSession } from '../../../shared/window-ownership/desktop-tools'
import { isTerminalLeafId, makePaneKey } from '../../../shared/workspace-layout/stable-pane-id'
import { parseRemoteRuntimePtyId } from '../../../shared/remote-runtime/remote-runtime-pty-id'
import { parseAppSshPtyId } from '../../../shared/remote-runtime/ssh/ssh-pty-id'
import { useAppStore } from '@/store/index'
import { getDriverForPty } from '@/lib/pane-manager/mobile-driver-state'
import { collectTabPtyIds } from '@/components/terminal/tab-lifecycle/terminal-close-ptys'
import { getForegroundTerminalTabIds } from '@/components/terminal-pane/parking/retention/foreground-terminal-tabs'
import { readNativeChatComposerDraft } from '@/components/native-chat/drafts/native-chat-composer-draft-store'
import { load } from '@/components/native-chat/drafts/native-chat-composer-draft-memory'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/drafts/native-chat-draft-scope'
import {
  getStructuredAgentSessionPendingSends,
  structuredAgentSessionSendOut,
  structuredAgentSessionSendsHeld
} from '@/components/native-chat/session/structured/delivery/structured-agent-session-pending-sends'
import { getStructuredAgentSessionStatusFeed } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
import { structuredAgentSessionTargetForTab } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { isBotChatTab } from '@/components/bots/bot-workspace'
import { isFloatingWorkspaceId } from '../../../shared/workspace/identity/floating-workspace-worktree'
import { locationOf } from './desk-navigation'
import { deskProject } from './desk-workspace'
import { deskDraftHeld, inputBoundary } from './idle-input'
import { knownHostClear } from './idle-host-facts'
import { idleStart, openedWithCommand } from './idle-state'
import {
  isPaneSleepRecord,
  type SleepingAgentSessionRecord
} from '../../../shared/agent-session/lifecycle/agent-session-resume'

function slept(record: SleepingAgentSessionRecord | undefined): boolean {
  return record !== undefined && isPaneSleepRecord(record)
}

export type Candidate = {
  item: IdleSession
  entity: string
  revision?: number
  runtime?: string
  pty?: string
  environment?: string
  agent?: string
  /** Opened to run a command; only an explicit batch may close it. */
  startup?: boolean
  /** The host `/clear` this candidate was timed from; undefined until the host was asked. */
  hostClear?: number | null
  /** The terminal's pane key. */
  scope?: string
}

function emptyDraft(scope: string) {
  const draft = readNativeChatComposerDraft(scope)
  return (
    !draft.text &&
    !draft.images.length &&
    !draft.targetSelection &&
    !Object.keys(draft.pastedTextFiles ?? {}).length
  )
}

function chat(tab: Tab) {
  const state = useAppStore.getState()
  const target = structuredAgentSessionTargetForTab(state, tab)
  if (!target || isBotChatTab(tab, state)) {
    return null
  }
  const id = tab.entityId
  const feed = getStructuredAgentSessionStatusFeed(target)
  const status = feed.getSnapshot().get(id)
  const scope = structuredAgentSessionDraftScopeKey(id)
  const boundary = inputBoundary(scope)
  if (
    !status ||
    status.workspaceId !== tab.worktreeId ||
    feed.getSessionObservation(id) !== 'live' ||
    (status.status !== null && !(boundary && status.status === 'idle')) ||
    (!boundary && status.latestPrompt) ||
    status.lastAssistantMessage ||
    status.forkedFrom ||
    status.keepRunningOnClose ||
    status.awaitsAnswer ||
    status.children?.length ||
    status.backgroundTasks?.length ||
    status.stopping ||
    status.sleptAt ||
    status.hostExecutionPhase === 'starting' ||
    structuredAgentSessionSendOut(id) ||
    structuredAgentSessionSendsHeld(id) ||
    getStructuredAgentSessionPendingSends(id).length ||
    !emptyDraft(scope)
  ) {
    return null
  }
  return {
    boundary,
    version: status.updatedAt,
    environment: target.kind === 'environment' ? target.environmentId : undefined
  }
}

// A terminal started by a launch command may have no hook entry; read its foreground agent as upstream does.
function foregroundAgent(state: ReturnType<typeof useAppStore.getState>, scope: string) {
  const foreground = state.paneForegroundAgentByPaneKey[scope]
  return foreground && !foreground.shellForeground && !foreground.routingRevoked
    ? (foreground.agent ?? undefined)
    : undefined
}

function terminal(tab: Tab) {
  const state = useAppStore.getState()
  const id = tab.entityId
  const record = state.tabsByWorktree[tab.worktreeId]?.find((t) => t.id === id)
  const layout = state.terminalLayoutsByTabId[id]
  if (
    !record ||
    record.isPinned ||
    record.pendingActivationSpawn ||
    record.recovery ||
    layout?.root?.type !== 'leaf'
  ) {
    return null
  }
  const leaf = layout.root.leafId
  const pty = layout.ptyIdsByLeafId?.[leaf]
  if (
    !pty ||
    collectTabPtyIds(state, id).length !== 1 ||
    (record.ptyId && pty !== record.ptyId) ||
    parseAppSshPtyId(pty) ||
    getDriverForPty(pty).kind === 'mobile'
  ) {
    return null
  }
  if (!isTerminalLeafId(leaf) || !id || id.includes(':')) {
    return null
  }
  const scope = makePaneKey(id, leaf)
  const entry = state.agentStatusByPaneKey.get(scope)
  // Typing is judged by the host, which sees every client's keystrokes and no pointer reports;
  // this is the `/clear` it last reported, which only times the pane: checked() re-reads it and
  // applies the filters that depend on it (terminalHasConversation) before anything is shown.
  const hostClear = knownHostClear(pty)
  // Another device may have cleared before this one first saw the tab: time from the later.
  const boundary = typeof hostClear === 'number' ? Math.max(hostClear, tab.createdAt) : undefined
  if (
    // Only a slept pane; a running agent keeps a 'live' record for crash resume and may be idle.
    slept(state.sleepingAgentSessionsByPaneKey[scope]) ||
    !emptyDraft(scope) ||
    deskDraftHeld(scope, pty)
  ) {
    return null
  }
  if (
    entry &&
    (entry.state !== 'done' ||
      entry.restoredUnconfirmed ||
      entry.interactivePrompt ||
      entry.orchestration ||
      entry.children?.length ||
      entry.subagents?.length ||
      entry.executionHost === 'shared')
  ) {
    return null
  }
  const remote = parseRemoteRuntimePtyId(pty)
  if (remote && !remote.environmentId) {
    return null
  }
  return {
    boundary,
    hostClear,
    scope,
    version: entry?.updatedAt,
    pty,
    environment: remote?.environmentId ?? undefined,
    agent: entry?.agentType ?? foregroundAgent(state, scope),
    // A startup command can run inside the shell, where no process proof can see it.
    startup: openedWithCommand(record)
  }
}

/** A terminal's agent shows a conversation since the host's last `/clear` (or ever, without one). */
export function terminalHasConversation(c: Candidate, clearedAt: number | null): boolean {
  const state = useAppStore.getState()
  const { worktreeId } = c.item.location
  const record = state.tabsByWorktree[worktreeId]?.find((t) => t.id === c.entity)
  const entry = c.scope ? state.agentStatusByPaneKey.get(c.scope) : undefined
  if (
    entry &&
    !entry.sessionBoundary &&
    (clearedAt === null || (entry.evidenceObservedAt ?? entry.updatedAt) > clearedAt) &&
    (entry.prompt || entry.lastAssistantMessage || entry.turnStartedAt)
  ) {
    return true
  }
  return (
    clearedAt === null &&
    Boolean(entry?.prompt || entry?.lastCompletedAssistantMessage || record?.restoredFromSession)
  )
}

export function candidate(tab: Tab, now = Date.now()): Candidate | null {
  const state = useAppStore.getState()
  const kind = tab.contentType
  if (
    !load.hydrated ||
    load.gaveUp ||
    !state.workspaceSessionReady ||
    tab.isPinned ||
    (kind !== 'terminal' && kind !== 'agent-session') ||
    !idleStart(tab.createdAt, undefined, now)
  ) {
    return null
  }
  const location = locationOf(tab)
  if (!location) {
    return null
  }
  const info = kind === 'terminal' ? terminal(tab) : chat(tab)
  if (
    !info ||
    location.host !== (info.environment ? toRuntimeExecutionHostId(info.environment) : 'local')
  ) {
    return null
  }
  if (info.boundary === 0) {
    return null
  }
  const since = idleStart(tab.createdAt, info.boundary, now)
  if (!since) {
    return null
  }
  const revision = info.environment ? getRuntimeEnvironmentRevision(info.environment) : undefined
  const runtime = info.environment
    ? readRuntimeHostStatusEntry(info.environment)?.status?.runtimeId
    : undefined
  if (info.environment && !runtime) {
    return null
  }
  const pty = 'pty' in info && typeof info.pty === 'string' ? info.pty : undefined
  const agent = 'agent' in info && typeof info.agent === 'string' ? info.agent : undefined
  const startup = 'startup' in info && info.startup === true
  const hostClear = 'hostClear' in info ? info.hostClear : undefined
  const scope = 'scope' in info ? info.scope : undefined
  const knownGroup = state.groupsByWorktree[tab.worktreeId]?.find((g) => g.id === tab.groupId)
  // The floating panel shows its tabs over any project, so count them as on screen.
  const visible =
    isFloatingWorkspaceId(tab.worktreeId) ||
    !knownGroup ||
    !knownGroup.tabOrder.includes(tab.id) ||
    (state.activeWorktreeId === tab.worktreeId &&
      state.groupsByWorktree[tab.worktreeId]?.some((g) => g.activeTabId === tab.id)) ||
    (kind === 'terminal' && getForegroundTerminalTabIds().includes(tab.entityId))
  return {
    entity: tab.entityId,
    revision,
    runtime,
    item: {
      location,
      kind,
      visible,
      project: deskProject(tab.worktreeId),
      guarded: false,
      since,
      reset: !!info.boundary,
      identity: JSON.stringify([
        location.key,
        location.host,
        tab.worktreeId,
        tab.id,
        tab.entityId,
        tab.createdAt,
        pty,
        kind,
        since,
        revision,
        runtime,
        info.version
      ])
    },
    pty,
    environment: info.environment,
    agent,
    startup,
    hostClear,
    scope
  }
}
