// Custom fork (UX-30): whether a terminal's agent shows a conversation, for the idle list.
import { useAppStore } from '@/store/index'
import type { Candidate } from './idle-candidates'
import { openedWithCommand } from './idle-state'

/**
 * A conversation the terminal's agent shows since the host's last `/clear` (or ever). Whether a
 * restored tab was used is the host's to say (typed input since its process started), except for
 * one opened with a command and no agent status: a prompt in its command line is never typed.
 */
export function terminalConversation(
  c: Candidate,
  clearedAt: number | null
): 'conversation' | 'restoredTab' | null {
  const state = useAppStore.getState()
  const record = state.tabsByWorktree[c.item.location.worktreeId]?.find((t) => t.id === c.entity)
  const entry = c.scope ? state.agentStatusByPaneKey.get(c.scope) : undefined
  if (
    entry &&
    !entry.sessionBoundary &&
    (clearedAt === null || (entry.evidenceObservedAt ?? entry.updatedAt) > clearedAt) &&
    (entry.prompt || entry.lastAssistantMessage || entry.turnStartedAt)
  ) {
    return 'conversation'
  }
  if (clearedAt !== null) {
    return null
  }
  if (entry?.prompt || entry?.lastCompletedAssistantMessage) {
    return 'conversation'
  }
  return !entry && record?.restoredFromSession && openedWithCommand(record) ? 'restoredTab' : null
}
