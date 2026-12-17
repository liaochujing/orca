import { toast } from 'sonner'
import { resolveTerminalCreatedShell } from '@/store/terminals/tabs/creation/terminal-created-shell'
import { launchCommandCopy } from './launch-command-copy'
import { useCallback, useMemo } from 'react'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import type { TabAgentLaunchOption } from '@/components/tab-bar/create-entry/tab-agent-launch-options'
import { focusTerminalTabSurface } from '@/components/terminal-pane/input/focus/focus-terminal-tab-surface'
import { resolveAgentLaunchExecutionContext } from '@/lib/agent-session/launch/new-tab/launch-agent-execution-context'
import { resolveWorktreeOperationRouteResult } from '@/lib/workspace/ownership/worktree-operation-route'
import {
  getKnownExecutionHostIdForWorktree,
  runtimeEnvironmentIdOrLocalUnlessTwin
} from '@/lib/workspace/ownership/worktree-runtime-owner'
import { useAppStore } from '@/store/index'
import { workspaceEditorFiles } from '@/store/slices/editor/tabs/workspace-editor-files'
import { useAppStoreWithHostStatusesWhen } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import type { AppState } from '@/store/types'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../shared/workspace/identity/floating-workspace-id'
import { parseWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'
import {
  getLaunchCommands,
  useLaunchCommands,
  type LaunchCommand,
  type LaunchCommandOs
} from './launch-commands'

export const LAUNCH_COMMAND_OPTION_ID_PREFIX = 'custom-launch:'

export type LaunchCommandExecutionOs = 'posix' | 'win32' | null

export function toLaunchCommandOptionId(id: string): string {
  return `${LAUNCH_COMMAND_OPTION_ID_PREFIX}${id}`
}

export function isLaunchCommandOptionId(id: string | undefined): id is string {
  return typeof id === 'string' && id.startsWith(LAUNCH_COMMAND_OPTION_ID_PREFIX)
}

export function findLaunchCommandByOptionId(optionId: string | undefined): LaunchCommand | null {
  if (!isLaunchCommandOptionId(optionId)) {
    return null
  }
  const id = optionId.slice(LAUNCH_COMMAND_OPTION_ID_PREFIX.length)
  return getLaunchCommands().find((entry) => entry.id === id) ?? null
}

function normalizeAlias(value: string): string {
  return value.trim().toLowerCase()
}

function compactAlias(value: string): string {
  return normalizeAlias(value).replace(/[\s_-]+/g, '')
}

function buildLaunchCommandAliases(entry: Pick<LaunchCommand, 'label' | 'command'>): string[] {
  // Omit the bare base agent name so typing "claude" still selects the default Claude option first.
  const aliases = new Set<string>([
    normalizeAlias(entry.label),
    compactAlias(entry.label),
    normalizeAlias(entry.command),
    compactAlias(entry.command)
  ])
  aliases.delete('')
  return [...aliases]
}

/** `waiting` while the host terminal or agent list is not ready, so Enter on a bare agent name
 *  never falls through to another account. */
export function buildLaunchCommandAgentOptions(
  entries: readonly LaunchCommand[],
  waiting = false
): TabAgentLaunchOption[] {
  return entries.map((entry) => ({
    id: toLaunchCommandOptionId(entry.id),
    agent: entry.agent,
    label: entry.label,
    aliases: buildLaunchCommandAliases(entry),
    reason: entry.command,
    // `disabled`, not `terminalWaiting`: the picker recomputes waiting from the row these lack.
    ...(waiting ? { disabled: true } : {})
  }))
}

export function resolveLaunchCommandExecutionOs(
  state: AppState,
  worktreeId: string
): LaunchCommandExecutionOs {
  if (!worktreeId || !getKnownExecutionHostIdForWorktree(state, worktreeId)) {
    return null
  }
  const context = resolveAgentLaunchExecutionContext(state, { worktreeId })
  if ('unavailable' in context) {
    return null
  }
  if (context.resolvedLaunchPlatform === 'linux' || context.resolvedLaunchPlatform === 'darwin') {
    return 'posix'
  }
  if (context.resolvedLaunchPlatform === 'win32') {
    // The shell a new terminal really gets, after the project's runtime choice.
    const shell = resolveTerminalCreatedShell(
      state,
      worktreeId,
      undefined,
      undefined,
      undefined
    ).createdShellOverride
    return shell && /(?:^|[\\/])(?:wsl|bash|git-bash)(?:\.exe)?$/i.test(shell) ? 'posix' : 'win32'
  }
  return null
}

export function matchesLaunchCommandOs(
  entryOs: LaunchCommandOs,
  executionOs: LaunchCommandExecutionOs
): boolean {
  if (entryOs === 'any' || executionOs === null) {
    return true
  }
  return entryOs === executionOs
}

export function useVisibleLaunchCommands(worktreeId: string): readonly LaunchCommand[] {
  const commands = useLaunchCommands()
  const needsPlatform = commands.some((entry) => entry.os !== 'any')
  const selectExecutionOs = useCallback(
    (state: AppState) => resolveLaunchCommandExecutionOs(state, worktreeId),
    [worktreeId]
  )
  const executionOs = useAppStoreWithHostStatusesWhen<LaunchCommandExecutionOs>(
    needsPlatform,
    selectExecutionOs,
    null
  )
  return useMemo(
    () =>
      executionOs === null
        ? commands
        : commands.filter((entry) => matchesLaunchCommandOs(entry.os, executionOs)),
    [commands, executionOs]
  )
}

export function useLaunchCommandAgentOptions(
  worktreeId: string,
  waiting: boolean
): TabAgentLaunchOption[] {
  const visible = useVisibleLaunchCommands(worktreeId)
  return useMemo(() => buildLaunchCommandAgentOptions(visible, waiting), [visible, waiting])
}

/** Opens the terminal and reports a refusal, since the + menu has already closed. */
export async function runLaunchCommand(args: {
  worktreeId: string
  groupId?: string
  entry: LaunchCommand
}): Promise<boolean> {
  const started = await startLaunchCommand(args).catch(() => false)
  if (!started) {
    toast.error(launchCommandCopy('launchFailed'))
  }
  return started
}

async function startLaunchCommand({
  worktreeId,
  groupId,
  entry
}: {
  worktreeId: string
  groupId?: string
  entry: LaunchCommand
}): Promise<boolean> {
  if (!worktreeId || !entry.command.trim()) {
    return false
  }
  const state = useAppStore.getState()
  const workspaceScope = parseWorkspaceKey(worktreeId)
  const worktreeRoute =
    worktreeId === FLOATING_TERMINAL_WORKTREE_ID || workspaceScope?.type === 'folder'
      ? null
      : resolveWorktreeOperationRouteResult(state, worktreeId)
  if (worktreeRoute && worktreeRoute.kind !== 'resolved') {
    return false
  }
  const runtimeEnvironmentId =
    worktreeId === FLOATING_TERMINAL_WORKTREE_ID
      ? null
      : worktreeRoute
        ? worktreeRoute.route.runtimeEnvironmentId
        : runtimeEnvironmentIdOrLocalUnlessTwin(state, worktreeId)
  if (runtimeEnvironmentId) {
    const { createWebRuntimeSessionTerminal } =
      await import('@/runtime/hosted-terminals/creation/web-runtime-terminal-creation')
    const outcome = await createWebRuntimeSessionTerminal(
      {
        worktreeId,
        environmentId: runtimeEnvironmentId,
        targetGroupId: groupId,
        command: entry.command,
        activate: true
      },
      { userAct: true }
    )
    return outcome.status === 'created'
  }
  if (isWebClientLocation() && worktreeId !== FLOATING_TERMINAL_WORKTREE_ID) {
    return false
  }
  const terminal = state.createTab(worktreeId, groupId, undefined, {
    quickCommandLabel: entry.label,
    pendingStartup: { command: entry.command }
  })
  const latest = useAppStore.getState()
  if (!(latest.tabsByWorktree[worktreeId] ?? []).some((tab) => tab.id === terminal.id)) {
    return true
  }
  latest.setActiveTab(terminal.id)
  latest.setActiveTabType('terminal', worktreeId)
  const currentTerminals = latest.tabsByWorktree[worktreeId] ?? []
  const currentEditors = workspaceEditorFiles(
    latest.openFiles,
    latest.unifiedTabsByWorktree[worktreeId]
  )
  const currentBrowsers = latest.browserTabsByWorktree[worktreeId] ?? []
  const stored = latest.tabBarOrderByWorktree[worktreeId]
  const validIds = new Set([
    ...currentTerminals.map((tab) => tab.id),
    ...currentEditors.map((tab) => tab.id),
    ...currentBrowsers.map((tab) => tab.id)
  ])
  const base = (stored ?? []).filter((id) => validIds.has(id))
  const inBase = new Set(base)
  for (const id of validIds) {
    if (!inBase.has(id)) {
      base.push(id)
    }
  }
  latest.setTabBarOrder(worktreeId, [...base.filter((id) => id !== terminal.id), terminal.id])
  focusTerminalTabSurface(terminal.id)
  return true
}
