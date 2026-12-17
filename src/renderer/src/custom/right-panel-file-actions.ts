import { useCallback } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import { useShallow } from '@/store/shallow'
import type { Translate } from '@/i18n/use-translate'
import {
  getLocalPathOpenOwnerHostId,
  getRouteForLocalPathOpenOwner
} from '@/lib/files/os-open/local-path-open-guard'
import {
  getWindowsPathAccess,
  isLoopbackWslRuntimeHost,
  isWindowsDesktopClient
} from '@/lib/files/os-open/windows-path-access'
import { revealInFileManager } from '@/lib/files/os-open/reveal-in-file-manager'
import { getFileExplorerOperationOwnerFromState } from '@/components/right-sidebar/file-explorer/navigation/file-explorer-operation-owner'
import type { FileExplorerOperationOwner } from '@/components/right-sidebar/file-explorer/tree/file-explorer-types'
import type { AppState } from '@/store/types'
import { getExternalEditorOpenCapability } from '@/lib/files/os-open/external-editor-open-capability'
import { getWorkspaceEditorSshHost } from '@/components/file-actions/workspace-editor-ssh-target'
import {
  getOpenInEntryAvailability,
  type OpenInMenuEntry
} from '@/components/sidebar/workspace-actions/open/WorktreeOpenInMenu'
import { showOpenFailureToast } from '@/components/sidebar/workspace-actions/open/worktree-open-failure-toast'
import { parseWslUncPath } from '../../../shared/file-access/wsl-paths'
import { BUILT_IN_EDITOR_COMMANDS } from '../../../shared/editor/launch/open-in-applications'
import {
  toRuntimeExecutionHostId,
  toSshExecutionHostId,
  type ExecutionHostId
} from '../../../shared/execution-host/execution-host'
import { desktopDistro, onWindowsWsl } from './wsl-desktop'
import { pathVariants, wslSpelling } from './wsl-paths'
import { rightPanelCopy } from './right-panel-copy'
import { useRightPanelPref } from './right-panel-prefs'

/** The host that owns an explorer path, for this computer's apps; 'unresolved' blocks them. */
export type FileOwner = ExecutionHostId | 'unresolved'

/**
 * From the explorer's operation owner, which keeps a nested host: an SSH host behind a (local WSL)
 * server is that SSH host's file, never the server's same-named path, so it gets no local route.
 */
export function fileOwnerOf(owner: FileExplorerOperationOwner | undefined): FileOwner {
  switch (owner?.kind) {
    case 'local':
      return 'local'
    case 'ssh':
      return toSshExecutionHostId(owner.connectionId)
    case 'runtime': {
      const serverHost = toRuntimeExecutionHostId(owner.environmentId)
      return owner.executionHostId === serverHost ? serverHost : 'unresolved'
    }
    default:
      return 'unresolved'
  }
}

export function workspaceOperationOwner(
  state: AppState,
  worktreeId: string | null
): FileExplorerOperationOwner {
  return worktreeId
    ? getFileExplorerOperationOwnerFromState(state, worktreeId)
    : { kind: 'unresolved' }
}

/** A row's own owner when the tree stamped one, else the workspace's. */
export function useNodeOperationOwner(
  operationOwner: FileExplorerOperationOwner | undefined,
  worktreeId: string | null
): FileExplorerOperationOwner {
  const workspaceOwner = useAppStore(useShallow((s) => workspaceOperationOwner(s, worktreeId)))
  return operationOwner ?? workspaceOwner
}

const DRIVE_PATH = /^[A-Za-z]:[\\/]/

function savedVsCode() {
  const apps = useAppStore.getState().settings?.openInApplications ?? []
  return apps.find((app) => app.id === 'vscode') ?? apps.find((app) => app.command === 'code')
}

/**
 * A loopback pairing UX-2 confirms as this computer's WSL, owning the file itself: `fileOwnerOf`
 * keeps a runtime owner only when the file sits on that server (`at === 'local'`), never a nested
 * SSH host. Upstream's Open in still refuses these hosts; only this panel's entries accept them.
 */
function isOwnLoopbackWsl(owner: FileOwner): boolean {
  return owner !== 'unresolved' && !getWindowsPathAccess(owner) && isLoopbackWslRuntimeHost(owner)
}

/** Whether VS Code on this computer can open the path, with the reason shown when it cannot. */
export function vsCodeAvailability(
  owner: FileOwner,
  workspaceId: string | null,
  t: Translate
): { disabled: boolean; reason?: string; metadata?: string } {
  if (isOwnLoopbackWsl(owner)) {
    return {
      disabled: false,
      metadata: t('auto.components.sidebar.WorktreeOpenInMenu.wsl', 'WSL')
    }
  }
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
  if ((!capability.allowed && !isOwnLoopbackWsl(owner)) || owner === 'unresolved') {
    showOpenFailureToast(
      {
        ok: false,
        reason:
          capability.allowed || capability.reason !== 'local-only-editor'
            ? 'remote-runtime-unsupported'
            : 'remote-editor-unsupported'
      },
      true,
      'path'
    )
    return
  }
  const connectionId =
    (capability.allowed ? capability.sshTargetId : undefined) ?? route.connectionId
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

/** Both spellings only for this Windows computer or its WSL (UX-6); elsewhere Copy Path covers it. */
export function pathFormsFor(path: string, owner: FileOwner): { wsl: boolean; windows: boolean } {
  const local = isClientLocalOwner(owner)
  return {
    wsl: local && (path.startsWith('/') || DRIVE_PATH.test(path) || !!parseWslUncPath(path)),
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

/** The explorer's double-click: VS Code for files when chosen and reachable, else upstream's pin. */
export function useDoubleClickOpen<
  T extends { path: string; isDirectory: boolean; operationOwner?: FileExplorerOperationOwner }
>(fallback: (node: T) => void): (node: T) => void {
  const mode = useRightPanelPref('doubleClickOpen')
  return useCallback(
    (node: T) => {
      const state = useAppStore.getState()
      const workspaceId = state.activeWorktreeId
      const owner = fileOwnerOf(node.operationOwner ?? workspaceOperationOwner(state, workspaceId))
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
    [fallback, mode]
  )
}
