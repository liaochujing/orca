import { useAppStore } from '@/store/index'
import { parsePaneKey } from '../../../shared/workspace-layout/stable-pane-id'
import type { AgentStatusEntry } from '../../../shared/agent-status/contracts/agent-status-types'
import type { TerminalTabActivityStatus } from '@/components/tab-bar/terminal-tabs/terminal-tab-activity-status'

const status: Record<TerminalTabActivityStatus, string> = {
  permission: '待处理',
  active: '活动中',
  working: '运行中',
  monitoring: '监控中',
  failed: '失败',
  interrupted: '已中断',
  unconfirmed: '状态待确认',
  done: '已完成',
  inactive: '空闲'
}

export function shortAgentTitle(title: string) {
  const compact = title
    .replace(/^(?:Claude Code|Codex|Gemini CLI|Antigravity)\s*[:：·|—–-]\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
  return compact || title
}
export function tabDetails(tabId: string, worktreeId: string, activity: TerminalTabActivityStatus) {
  const state = useAppStore.getState()
  const groupId = state.unifiedTabsByWorktree[worktreeId]?.find(
    (t) => t.entityId === tabId || t.id === tabId
  )?.groupId
  const group = state.groupsByWorktree[worktreeId]?.findIndex((g) => g.id === groupId) ?? -1
  const active = state.terminalLayoutsByTabId[tabId]?.activeLeafId
  let recent: AgentStatusEntry | undefined
  for (const [key, row] of state.agentStatusByPaneKey.entries()) {
    const parsed = parsePaneKey(key)
    if (parsed?.tabId !== tabId || row.restoredUnconfirmed) {
      continue
    }
    if (!recent || recent.updatedAt < row.updatedAt) {
      recent = row
    }
    if (parsed.leafId === active) {
      recent = row
      break
    }
  }
  const started = recent?.turnStartedAt ?? recent?.stateStartedAt
  const elapsed =
    started && started > 0 && (activity === 'working' || activity === 'permission')
      ? Math.max(0, Math.floor((Date.now() - started) / 1000))
      : 0
  const time =
    elapsed >= 60
      ? `${Math.floor(elapsed / 60)} 分 ${elapsed % 60} 秒`
      : elapsed
        ? `${elapsed} 秒`
        : null
  const label = [status[activity], time, group >= 0 ? `分屏 ${group + 1}` : null, recent?.model]
    .filter(Boolean)
    .join(' · ')
  const message = recent?.lastAssistantMessageIsToolOutput
    ? null
    : recent?.lastAssistantMessage?.trim().replace(/\s+/g, ' ')
  return message ? `${label}\n${message.slice(0, 136)}${message.length > 136 ? '…' : ''}` : label
}
