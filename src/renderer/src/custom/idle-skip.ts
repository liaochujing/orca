// Custom fork (UX-30): why the idle list leaves out a terminal or chat, so its rules can be checked
// on the spot. The code beside each reason names the exact rule.
import { useIntlLocale } from '@/i18n/use-translate'

const reasons = {
  loading: ['客户端还在加载', 'Still loading'],
  drafts: ['读不出已保存的草稿', 'Saved drafts could not be read'],
  pinned: ['已固定', 'Pinned'],
  young: ['打开未满 15 分钟', 'Opened less than 15 minutes ago'],
  recent: ['/clear 后未满 15 分钟', 'Less than 15 minutes since /clear'],
  noRecord: ['没有终端记录', 'No terminal record'],
  pending: [
    '等待终端挂载（这次启动后还没显示过）',
    'Waiting to mount (not shown since this start)'
  ],
  recovering: ['正在恢复', 'Being restored'],
  noLayout: ['没有分屏布局', 'No pane layout'],
  splits: ['多个分屏或多个终端绑定', 'Split panes or more than one terminal bound'],
  noPty: ['终端还没有进程', 'No process yet'],
  ptyMismatch: ['终端记录与布局不一致', 'Terminal record and layout disagree'],
  paneId: ['分屏编号无法识别', 'Unrecognized pane id'],
  ssh: ['SSH 终端', 'SSH terminal'],
  phone: ['手机正在接管', 'Driven from a phone'],
  slept: ['已休眠', 'Asleep'],
  draft: ['有未发送的草稿', 'Has an unsent draft'],
  busy: ['Agent 正在运行或等待回答', 'The agent is working or waiting for an answer'],
  restored: ['Agent 状态尚未确认', 'Agent status not confirmed yet'],
  team: ['Agent 带有子任务或编排', 'The agent has subagents or orchestration'],
  shared: ['会话运行在共享服务上', 'Runs on a shared server'],
  host: ['所在主机不明', 'Unknown host'],
  hostMismatch: ['终端主机与工作区主机不一致', 'Terminal and workspace hosts differ'],
  offline: ['所在主机未连接', 'Its host is not connected'],
  unreachable: [
    '未取得终端状态（主机未应答或终端已不在）',
    'No terminal state (the host did not answer or the terminal is gone)'
  ],
  oldHost: [
    '主机返回的状态字段不完整（版本过旧？）',
    'Incomplete state from the host (an older version?)'
  ],
  unsure: [
    '主机无法确认是否用过（升级前就开着、恢复或续接的会话）：/clear 后开始计时',
    'The host cannot vouch for it (open before the upgrade, restored or resumed): /clear starts the timer'
  ],
  typed: ['有人输入过（/clear 后重新计时）', 'Typed into (/clear restarts the timer)'],
  conversation: ['有对话记录', 'Has a conversation'],
  restoredTab: [
    '从保存的会话恢复、带启动命令且没有 Agent 状态，可能有对话（/clear 后计时）',
    'Restored, opened with a command and no agent status: may hold a conversation (/clear starts the timer)'
  ],
  chat: [
    '未能确认聊天为空（有内容、草稿、正在运行或状态未知）',
    'Could not confirm the chat is empty (content, draft, work running or unknown state)'
  ],
  changed: ['检查期间有变化，请刷新', 'Changed while checking; refresh']
} as const

export type IdleSkipReason = keyof typeof reasons

const table: Readonly<Record<string, readonly [string, string]>> = reasons

export function useIdleSkipCopy(): (reason: string) => string {
  const zh = useIntlLocale().startsWith('zh')
  return (reason) => {
    const entry = Object.hasOwn(table, reason) ? table[reason] : undefined
    return entry ? entry[zh ? 0 : 1] : reason
  }
}
