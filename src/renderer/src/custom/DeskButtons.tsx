import { isSingleWorkspaceWindow } from '@/lib/workspace/ownership/window-ownership-identity'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { keepPaneFocusPressProps } from '@/lib/overlay-interaction/focus-keeping-press'
import { useDeskCopy } from '@/custom/desktop-copy'
import { openDeskMap, openDeskLayouts, deskReturn } from '@/custom/desk-actions'
import { Laptop, Network, Undo2, PanelsTopLeft, Monitor } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/workspace/ownership/resolved-worktree-execution-host'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import { parseRoutableExecutionHostId } from '../../../shared/execution-host/execution-host'
import {
  getWindowsPathAccess,
  isLoopbackWslRuntimeHost,
  isWindowsDesktopClient
} from '@/lib/files/os-open/windows-path-access'
import { useOrigin } from './return-point'
import { useSyncExternalStore } from 'react'
import { subscribeLocalWsl, verifiedLocalWsl } from '@/lib/files/os-open/verified-local-wsl'

function WorkspaceHostBadge() {
  const word = useDeskCopy()
  const id = useAppStoreFields(workspaceOwnerKeys, (state) => {
    if (!state.activeWorktreeId) {
      return null
    }
    return (
      getResolvedExecutionHostIdForWorktree(state, state.activeWorktreeId) ??
      state.activeWorkspaceExecutionHostId
    )
  })
  const host = parseRoutableExecutionHostId(id)
  const env = useAppStoreKey('runtimeEnvironments', (entries) =>
    host?.kind === 'runtime' ? entries.find((e) => e.id === host.environmentId) : undefined
  )
  const verified = useSyncExternalStore(subscribeLocalWsl, () => !!env && verifiedLocalWsl(env))
  if (!host || (host.kind === 'runtime' && !env)) {
    return null
  }
  const location =
    host.kind === 'local' ||
    (env && (verified || getWindowsPathAccess(id, [env]) || isLoopbackWslRuntimeHost(id, [env])))
      ? 'localHost'
      : 'remoteHost'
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

export function DeskHeaderActions() {
  const word = useDeskCopy()
  const back = useOrigin()
  if (!isWindowsDesktopClient() || !isSingleWorkspaceWindow()) {
    return null
  }
  const buttons = [
    { icon: Monitor, text: word('overviewTitle'), action: openDeskMap },
    { icon: PanelsTopLeft, text: word('layoutsTitle'), action: openDeskLayouts }
  ]
  if (back) {
    buttons.push({ icon: Undo2, text: word('back'), action: deskReturn })
  }
  return (
    <>
      {buttons.map(({ icon: Icon, text, action }) => (
        <Tooltip key={text}>
          <TooltipTrigger asChild>
            <button
              className="sidebar-toggle"
              aria-label={text}
              onClick={action}
              {...keepPaneFocusPressProps}
            >
              <Icon className="size-4" aria-hidden />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={6}>
            {text}
          </TooltipContent>
        </Tooltip>
      ))}
    </>
  )
}
