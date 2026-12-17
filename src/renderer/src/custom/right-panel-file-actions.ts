import { useCallback } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import type { Translate } from '@/i18n/use-translate'
import {
  getLocalPathOpenOwnerHostId,
  getRouteForLocalPathOpenOwner
} from '@/lib/files/os-open/local-path-open-guard'
import {
  getWindowsPathAccess,
  isWindowsDesktopClient
} from '@/lib/files/os-open/windows-path-access'
import {
  getWorkspaceFileRevealOwner,
  revealInFileManager
} from '@/lib/files/os-open/reveal-in-file-manager'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { getExternalEditorOpenCapability } from '@/lib/files/os-open/external-editor-open-capability'
import { getWorkspaceEditorSshHost } from '@/components/file-actions/workspace-editor-ssh-target'
import {
  getOpenInEntryAvailability,
  type OpenInMenuEntry
} from '@/components/sidebar/workspace-actions/open/WorktreeOpenInMenu'
import { showOpenFailureToast } from '@/components/sidebar/workspace-actions/open/worktree-open-failure-toast'
import { executeTerminalPaneMenuPasteText } from '@/components/terminal-pane/input/paste/terminal-pane-menu-paste'
import { shellEscapePath } from '../../../shared/shell/launch/shell-path-quoting'
import { parseWslUncPath } from '../../../shared/file-access/wsl-paths'
import { BUILT_IN_EDITOR_COMMANDS } from '../../../shared/editor/launch/open-in-applications'
import type { ExecutionHostId } from '../../../shared/execution-host/execution-host'
import { desktopDistro, onWindowsWsl } from './wsl-desktop'
import { pathVariants, wslSpelling } from './wsl-paths'
import { liveTerminals, type TerminalTarget } from './terminal-registry'
import { rightPanelCopy } from './right-panel-copy'
import { useRightPanelPref } from './right-panel-prefs'

/** The host that owns an explorer path, as the explorer's own Reveal and Open in resolve it. */
export type FileOwner = ExecutionHostId | 'unresolved'

const DRIVE_PATH = /^[A-Za-z]:[\\/]/

function savedVsCode() {
  const apps = useAppStore.getState().settings?.openInApplications ?? []
  return apps.find((app) => app.id === 'vscode') ?? apps.find((app) => app.command === 'code')
}

/** Whether VS Code on this computer can open the path, with the reason shown when it cannot. */
export function vsCodeAvailability(
  owner: FileOwner,
  workspaceId: string | null,
  t: Translate
): { disabled: boolean; reason?: string; metadata?: string } {
  const route = getRouteForLocalPathOpenOwner(owner)
  const entry: OpenInMenuEntry = {
    id: 'vscode',
    label: 'VS Code',
    target: 'external-editor',
    command: savedVsCode()?.command ?? BUILT_IN_EDITOR_COMMANDS.vscode
  }
  const availability = getOpenInEntryAvailability(
    entry,
    route.connectionId,
    route.runtimeEnvironmentId,
    route.ownerUnresolved,
    getWorkspaceEditorSshHost(useAppStore.getState(), workspaceId ? { workspaceId } : null),
    t
  )
  return {
    disabled: availability.disabled,
    reason: availability.disabled
      ? (availability.disabledReason ?? availability.metadata)
      : undefined,
    metadata: availability.disabled ? undefined : availability.metadata
  }
}

/** Opens a file or folder in VS Code through the workspace Open in chain; main re-checks the owner. */
export async function openInVsCode(
  path: string,
  owner: FileOwner,
  workspaceId: string | null
): Promise<void> {
  const app = savedVsCode()
  const route = getRouteForLocalPathOpenOwner(owner)
  const capability = getExternalEditorOpenCapability({
    connectionId: route.connectionId,
    command: app?.command ?? BUILT_IN_EDITOR_COMMANDS.vscode,
    runtimeEnvironmentId: route.runtimeEnvironmentId,
    ownerUnresolved: route.ownerUnresolved,
    runtimeSshHost: getWorkspaceEditorSshHost(
      useAppStore.getState(),
      workspaceId ? { workspaceId } : null
    )
  })
  if (!capability.allowed || owner === 'unresolved') {
    showOpenFailureToast(
      {
        ok: false,
        reason:
          capability.allowed || capability.reason === 'remote-runtime'
            ? 'remote-runtime-unsupported'
            : 'remote-editor-unsupported'
      },
      true,
      'path'
    )
    return
  }
  const connectionId = capability.sshTargetId ?? route.connectionId
  const result = await window.api.shell.openInExternalEditor({
    path,
    ...(app ? { openInApplicationId: app.id } : { builtInEditorId: 'vscode' }),
    connectionId,
    ownerHostId: owner
  })
  if (!result.ok) {
    showOpenFailureToast(result, Boolean(connectionId?.trim()), 'path')
  }
}

/** This Windows computer or a WSL it runs (UX-2/UX-6 rules): Explorer and drive paths apply. */
export function isClientLocalOwner(owner: FileOwner): boolean {
  const host = getLocalPathOpenOwnerHostId(owner)
  return (
    isWindowsDesktopClient() && host !== 'unresolved' && (host === 'local' || onWindowsWsl(host))
  )
}

export function revealInExplorer(path: string, owner: FileOwner): void {
  void revealInFileManager(path, owner)
}

async function distroFor(path: string, owner: FileOwner): Promise<string | null> {
  const unc = parseWslUncPath(path)
  if (unc) {
    return unc.distro
  }
  const host = getLocalPathOpenOwnerHostId(owner)
  if (host === 'unresolved' || host === 'local' || !onWindowsWsl(host)) {
    return null
  }
  return getWindowsPathAccess(host)?.wslDistro ?? (await desktopDistro(host))
}

/** Which path spellings the menu offers: Linux for POSIX paths and local drives, Windows only locally. */
export function pathFormsFor(path: string, owner: FileOwner): { wsl: boolean; windows: boolean } {
  const local = isClientLocalOwner(owner)
  return {
    wsl: path.startsWith('/') || (local && (DRIVE_PATH.test(path) || !!parseWslUncPath(path))),
    windows: local
  }
}

export async function copyPathForm(
  path: string,
  owner: FileOwner,
  form: 'wsl' | 'windows'
): Promise<void> {
  try {
    const distro = await distroFor(path, owner)
    const text =
      form === 'wsl'
        ? wslSpelling(path, distro)
        : DRIVE_PATH.test(path) || parseWslUncPath(path)
          ? path
          : pathVariants(path, path, distro)?.win
    if (!text) {
      toast.error(rightPanelCopy('noDistro'))
      return
    }
    await window.api.ui.writeClipboardText(text)
    toast.success(`${rightPanelCopy('copied')} ${text}`)
  } catch {
    toast.error(rightPanelCopy('copyFailed'))
  }
}

export async function copyText(text: string): Promise<void> {
  try {
    await window.api.ui.writeClipboardText(text)
    toast.success(`${rightPanelCopy('copied')} ${text}`)
  } catch {
    toast.error(rightPanelCopy('copyFailed'))
  }
}

/**
 * The workspace's current terminal: the shown tab of its active split first, then of its other
 * splits, then its last focused terminal tab. Within a tab, the pane that had focus.
 */
export function activeTerminalOf(worktreeId: string | null): TerminalTarget | null {
  if (!worktreeId) {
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

/** Pastes the quoted path into the terminal without Enter, in the spelling its shell reads. */
export async function insertPathIntoTerminal(
  target: TerminalTarget,
  path: string,
  owner: FileOwner
): Promise<void> {
  try {
    const terminalOnWsl = target.host !== 'local' && onWindowsWsl(target.host)
    const linux =
      path.startsWith('/') || terminalOnWsl ? wslSpelling(path, await distroFor(path, owner)) : null
    const text = linux ? shellEscapePath(linux, 'posix') : shellEscapePath(path, 'windows')
    if (!target.current()) {
      throw new Error('Terminal changed')
    }
    if (await executeTerminalPaneMenuPasteText(target.context, target.pane, 'programmatic', text)) {
      target.pane.terminal.focus()
    }
  } catch {
    toast.error(rightPanelCopy('insertFailed'))
  }
}

/** The explorer's double-click: VS Code for files when chosen and reachable, else upstream's pin. */
export function useDoubleClickOpen<T extends { path: string; isDirectory: boolean }>(
  fallback: (node: T) => void,
  connectionId: string | null
): (node: T) => void {
  const mode = useRightPanelPref('doubleClickOpen')
  return useCallback(
    (node: T) => {
      const state = useAppStore.getState()
      const workspaceId = state.activeWorktreeId
      const owner = getWorkspaceFileRevealOwner(state, workspaceId, {
        connectionId,
        runtimeEnvironmentId: runtimeEnvironmentIdOrLocalUnlessTwin(state, workspaceId)
      })
      if (
        mode !== 'vscode' ||
        node.isDirectory ||
        vsCodeAvailability(owner, workspaceId, translate).disabled
      ) {
        fallback(node)
        return
      }
      void openInVsCode(node.path, owner, workspaceId)
    },
    [connectionId, fallback, mode]
  )
}
