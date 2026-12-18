// Custom fork (UX-30): whether a terminal's agent shows a conversation, for the idle list.
import { useAppStore } from '@/store/index'
import type { Candidate } from './idle-candidates'

/** A conversation since the host's last `/clear` (or ever); a restored tab may hold one. */
export function terminalConversation(
  c: Candidate,
  clearedAt: number | null
): 'conversation' | 'restoredTab' | null {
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
    return 'conversation'
  }
  if (clearedAt !== null) {
    return null
  }
  if (entry?.prompt || entry?.lastCompletedAssistantMessage) {
    return 'conversation'
  }
  return record?.restoredFromSession ? 'restoredTab' : null
}
