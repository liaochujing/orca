import { isRemoteSshEditorCommand } from '../../../../../shared/editor/launch/remote-ssh-editor-launcher'
import { toRuntimeExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { getWindowsPathAccess, isLoopbackWslRuntimeHost } from './windows-path-access'
import type { WorkspaceEditorSshHost } from '../../../components/file-actions/workspace-editor-ssh-target'

export type ExternalEditorOpenCapability =
  | {
      allowed: true
      remote: boolean
      wsl?: true
      /** SSH host a server's files open through, when that server owns the path. */
      sshTargetId?: string
    }
  | { allowed: false; reason: 'remote-runtime' | 'local-only-editor' }

export function getExternalEditorOpenCapability(context: {
  connectionId?: string | null
  command?: string
  runtimeEnvironmentId?: string | null
  /** The path's owner could not be placed; a null runtime then proves nothing about locality. */
  ownerUnresolved?: boolean
  /** From getWorkspaceEditorSshHost: set only when the server's own SSH host holds the files. */
  runtimeSshHost?: WorkspaceEditorSshHost | null
}): ExternalEditorOpenCapability {
  const runtimeEnvironmentId = context.runtimeEnvironmentId?.trim()
  if (context.ownerUnresolved) {
    return { allowed: false, reason: 'remote-runtime' }
  }
  if (runtimeEnvironmentId) {
    // Why: a WSL host's files open from Windows; main sends VS Code and Cursor `--remote wsl+`.
    // A loopback pairing confirmed as this computer's WSL (UX-2) counts too; main re-resolves it.
    const host = toRuntimeExecutionHostId(runtimeEnvironmentId)
    if (getWindowsPathAccess(host) || isLoopbackWslRuntimeHost(host)) {
      return { allowed: true, remote: false, wsl: true }
    }
    const sshHost = context.runtimeSshHost
    if (sshHost?.environmentId !== runtimeEnvironmentId) {
      return { allowed: false, reason: 'remote-runtime' }
    }
    return isRemoteSshEditorCommand(context.command)
      ? { allowed: true, remote: true, sshTargetId: sshHost.sshTargetId }
      : { allowed: false, reason: 'local-only-editor' }
  }
  if (!context.connectionId?.trim()) {
    return { allowed: true, remote: false }
  }
  return isRemoteSshEditorCommand(context.command)
    ? { allowed: true, remote: true }
    : { allowed: false, reason: 'local-only-editor' }
}
