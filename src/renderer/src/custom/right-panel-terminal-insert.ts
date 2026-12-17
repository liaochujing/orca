import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { getConnectionId } from '@/lib/workspace/ownership/connection-context'
import { isResolvedWorkspaceFileDragExecutionHost } from '@/lib/files/drop/workspace-file-drag'
import { resolveAgentStagingWorktreePath } from '@/runtime/files/imports/agent-file-staging'
import { getFileExplorerOperationExecutionHostId } from '@/components/right-sidebar/file-explorer/navigation/file-explorer-operation-owner'
import type { FileExplorerOperationOwner } from '@/components/right-sidebar/file-explorer/tree/file-explorer-types'
import { captureTerminalDropTarget } from '@/components/terminal-pane/input/file-drop/terminal-drop-target'
import {
  resolveTerminalDropTargetShell,
  type TerminalTargetShell
} from '@/components/terminal-pane/input/file-drop/terminal-drop-shell'
import { writeTerminalDropPathsToCapturedTarget } from '@/components/terminal-pane/input/file-drop/terminal-drop-path-writer'
import { showTerminalDropWriteFailure } from '@/components/terminal-pane/input/file-drop/terminal-drop-write-failure'
import {
  getLocalWslDropTarget,
  toLocalWslDropPath
} from '@/components/terminal-pane/input/file-drop/terminal-drop-local-wsl'
import { recordTerminalUserInputForLeaf } from '@/components/terminal-pane/input/terminal-input-activity'
import { invalidateDeskLineForLeaf } from '@/custom/idle-input'
import { isWslShellOverride } from '@/components/terminal-pane/input/paste/terminal-paste-runtime'
import { parseWslUncPath } from '../../../shared/file-access/wsl-paths'
import type { PtyTransport } from '@/components/terminal-pane/pty-transport/pty-transport-types'
import { isWindowsDesktopClient } from '@/lib/files/os-open/windows-path-access'
import {
  parseExecutionHostId,
  toRuntimeExecutionHostId
} from '../../../shared/execution-host/execution-host'
import { liveTerminals, type TerminalTarget } from './terminal-registry'
import { rightPanelCopy, type RightPanelWord } from './right-panel-copy'

/**
 * The workspace's current terminal: the shown tab of its active split first, then of its other
 * splits, then its last focused terminal tab. Within a tab, the pane that had focus.
 */
export function activeTerminalOf(worktreeId: string | null): TerminalTarget | null {
  if (!worktreeId || !isWindowsDesktopClient()) {
    return null
  }
  const state = useAppStore.getState()
  const groups = state.groupsByWorktree[worktreeId] ?? []
  const activeGroup = groups.find((group) => group.id === state.activeGroupIdByWorktree[worktreeId])
  const tabs = state.unifiedTabsByWorktree[worktreeId] ?? []
  const terminalTabIds = [activeGroup, ...groups].flatMap((group) => {
    const tab = group ? tabs.find((entry) => entry.id === group.activeTabId) : undefined
    return tab?.contentType === 'terminal' ? [tab.entityId] : []
  })
  const lastTerminal = state.activeTabIdByWorktree[worktreeId]
  if (lastTerminal) {
    terminalTabIds.push(lastTerminal)
  }
  const live = liveTerminals().filter((target) => target.context.worktreeId === worktreeId)
  for (const tabId of terminalTabIds) {
    const inTab = live.filter((target) => target.context.tabId === tabId)
    const focused = inTab.find(
      (target) => target.context.managerRef.current?.getActivePane()?.leafId === target.pane.leafId
    )
    if (focused ?? inTab[0]) {
      return focused ?? inTab[0]
    }
  }
  return null
}

type InsertPlan =
  | { ok: true; path: string; targetShell: TerminalTargetShell; transport: PtyTransport }
  | {
      ok: false
      reason: Extract<
        RightPanelWord,
        'terminalOtherHost' | 'insertUnsafe' | 'noTerminal' | 'shellUnknown'
      >
    }

function hasControlChar(value: string): boolean {
  return Array.from(value).some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f)
}

/**
 * The drop pipeline's rules for an explorer path (terminal-drop-handler): the file and the PTY must
 * share one host, a local WSL shell gets the Linux spelling, and the shell picks the quoting. A path
 * that cannot be spelled safely for that shell (control bytes; `$`, `` ` ``, `%`, `"` or the curly
 * quotes PowerShell also reads as quotes in a Windows shell, which may be PowerShell; a spelling
 * left for the other OS) is refused, never guessed.
 */
export function planTerminalInsert(
  target: TerminalTarget,
  path: string,
  owner: FileExplorerOperationOwner
): InsertPlan {
  const { context, pane } = target
  const transport = context.paneTransportsRef.current.get(pane.id)
  if (!transport || !target.current()) {
    return { ok: false, reason: 'noTerminal' }
  }
  const host = parseExecutionHostId(transport.getExecutionHostId?.())
  const runtimeEnvironmentId =
    transport.getRuntimeEnvironmentId?.() ?? (host?.kind === 'runtime' ? host.environmentId : null)
  // A paired host's local terminal belongs to that host, not this desktop.
  const terminalHostId =
    host?.kind === 'local' && runtimeEnvironmentId
      ? toRuntimeExecutionHostId(runtimeEnvironmentId)
      : host?.id
  const fileHostId = getFileExplorerOperationExecutionHostId(owner)
  const fileRuntimeEnvironmentId = owner.kind === 'runtime' ? owner.environmentId : null
  if (
    !fileHostId ||
    !isResolvedWorkspaceFileDragExecutionHost(fileHostId) ||
    fileHostId !== terminalHostId ||
    fileRuntimeEnvironmentId !== runtimeEnvironmentId ||
    (host?.kind === 'runtime' && runtimeEnvironmentId !== host.environmentId)
  ) {
    return { ok: false, reason: 'terminalOtherHost' }
  }
  const worktreePath = resolveAgentStagingWorktreePath(
    context.worktreeId,
    runtimeEnvironmentId ? undefined : context.cwd,
    host?.id,
    runtimeEnvironmentId
  )
  const connectionId = getConnectionId(context.worktreeId)
  if (!worktreePath || (!runtimeEnvironmentId && connectionId === undefined)) {
    return { ok: false, reason: 'noTerminal' }
  }
  const localPty = !runtimeEnvironmentId && connectionId === null
  let localWsl = localPty
    ? getLocalWslDropTarget(useAppStore.getState(), context.worktreeId, worktreePath)
    : null
  if (localPty && !localWsl) {
    // A plain folder (no repo runtime, no UNC root) says nothing about the shell; the PTY's own
    // launch does. Without it the shell is unknown, so refuse rather than guess a Windows one.
    const metadata = transport.getLocalSessionMetadata?.()
    if (!metadata) {
      return { ok: false, reason: 'shellUnknown' }
    }
    const cwdDistro = metadata.cwd ? (parseWslUncPath(metadata.cwd)?.distro ?? null) : null
    if (cwdDistro || isWslShellOverride(metadata.shellOverride)) {
      localWsl = { distro: cwdDistro }
    }
  }
  const targetShell = localWsl
    ? 'posix'
    : resolveTerminalDropTargetShell({
        activeRuntimeEnvironmentId: runtimeEnvironmentId,
        worktreePath,
        connectionId
      })
  const spelled = localWsl ? toLocalWslDropPath(path, localWsl) : path
  const unsafe =
    hasControlChar(spelled) ||
    (targetShell === 'posix'
      ? !spelled.startsWith('/')
      : spelled.startsWith('/') || /[$`%"\u201C\u201D\u201E]/.test(spelled))
  return unsafe
    ? { ok: false, reason: 'insertUnsafe' }
    : { ok: true, path: spelled, targetShell, transport }
}

/** Types the quoted path and a space into the terminal, without Enter, as a drop would. */
export async function insertPathIntoTerminal(
  target: TerminalTarget,
  path: string,
  owner: FileExplorerOperationOwner
): Promise<void> {
  const plan = planTerminalInsert(target, path, owner)
  const manager = target.context.managerRef.current
  if (!plan.ok || !manager) {
    toast.error(rightPanelCopy(plan.ok ? 'noTerminal' : plan.reason))
    return
  }
  const result = await writeTerminalDropPathsToCapturedTarget({
    dropTarget: captureTerminalDropTarget(target.pane, plan.transport),
    manager,
    paneTransports: target.context.paneTransportsRef.current,
    paths: [plan.path],
    targetShell: plan.targetShell
  })
  showTerminalDropWriteFailure(result.failureReason)
  if (result.sentAnyPath) {
    recordTerminalUserInputForLeaf(target.context.tabId, target.pane.leafId)
    invalidateDeskLineForLeaf(target.context.tabId, target.pane.leafId)
  }
  if (result.targetCurrent) {
    target.pane.terminal.focus()
  }
}
