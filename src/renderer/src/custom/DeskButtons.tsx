import { useDeskCopy } from '@/custom/desktop-copy'
import { openDeskMap, openDeskLayouts, openDeskQueue, deskReturn } from '@/custom/desk-actions'
import { Laptop, Network, Undo2, ListChecks, PanelsTopLeft, Monitor } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAgentBucketCounts } from '@/components/dashboard/bucket-counts/useAgentBucketCounts'
import { Badge } from '@/components/ui/badge'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/workspace/ownership/resolved-worktree-execution-host'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import { parseRoutableExecutionHostId } from '../../../shared/execution-host/execution-host'
import {
  getWindowsPathAccess,
  isLoopbackWslRuntimeHost,
  isWindowsDesktopClient
} from '@/lib/files/os-open/windows-path-access'
import { useOrigin } from './return-point'

function WorkspaceHostBadge() {
  const word = useDeskCopy()
  const location = useAppStoreFields(workspaceOwnerKeys, (state) => {
    if (!state.activeWorktreeId) {
      return null
    }
    const id =
      getResolvedExecutionHostIdForWorktree(state, state.activeWorktreeId) ??
      state.activeWorkspaceExecutionHostId
    const host = parseRoutableExecutionHostId(id)
    if (!host) {
      return null
    }
    if (host.kind === 'runtime') {
      const entries = state.runtimeEnvironments
      if (!entries.some((entry) => entry.id === host.environmentId)) {
        return null
      }
      return getWindowsPathAccess(id, entries) || isLoopbackWslRuntimeHost(id, entries)
        ? 'localHost'
        : 'remoteHost'
    }
    return host.kind === 'local' ? 'localHost' : 'remoteHost'
  })
  if (!location) {
    return null
  }
  return (
    <Badge variant="compactMuted">
      {location === 'localHost' ? <Laptop aria-hidden="true" /> : <Network aria-hidden="true" />}
      {word(location)}
    </Badge>
  )
}

function Controls() {
  const word = useDeskCopy()
  const back = useOrigin()
  const counts = useAgentBucketCounts()
  return (
    <div className="flex items-center gap-1">
      <WorkspaceHostBadge />
      <Button variant="ghost" size="xs-compact" onClick={() => openDeskMap()}>
        <Monitor className="size-3.5" />
        {word('overview')}
      </Button>
      <Button variant="ghost" size="xs-compact" onClick={() => openDeskLayouts()}>
        <PanelsTopLeft className="size-3.5" />
        {word('layout')}
      </Button>
      <Button
        size="xs-compact"
        variant="ghost"

        onClick={() => openDeskQueue()}
      >
        <ListChecks className="size-3.5" />
        {counts.attention ? (
          <span className="text-agent-question-text">
            {word('attention')} {counts.attention}
          </span>
        ) : (
          word('queue')
        )}
      </Button>
      {back && (
        <Button size="xs-compact" variant="ghost" onClick={() => deskReturn()}>
          <Undo2 className="size-3.5" />
          {word('back')}
        </Button>
      )}
    </div>
  )
}
export function DeskButtons() {
  return isWindowsDesktopClient() ? <Controls /> : null
}
