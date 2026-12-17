import type React from 'react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { runLaunchCommand, useVisibleLaunchCommands } from './launch-command-run'

export function LaunchCommandMenuItems({
  worktreeId,
  groupId,
  beforeLaunch
}: {
  worktreeId: string
  groupId: string
  beforeLaunch?: () => void
}): React.JSX.Element | null {
  const entries = useVisibleLaunchCommands(worktreeId)
  if (entries.length === 0) {
    return null
  }
  return (
    <>
      {entries.map((entry) => (
        <DropdownMenuItem
          key={entry.id}
          variant="launch"
          title={entry.command}
          onSelect={() => {
            beforeLaunch?.()
            void runLaunchCommand({ worktreeId, groupId, entry })
          }}
        >
          <AgentIcon agent={entry.agent} size={14} />
          <span className="min-w-0 flex-1 truncate">{entry.label}</span>
          <span className="max-w-28 shrink-0 truncate font-mono text-xs font-normal text-muted-foreground">
            {entry.command}
          </span>
        </DropdownMenuItem>
      ))}
    </>
  )
}
