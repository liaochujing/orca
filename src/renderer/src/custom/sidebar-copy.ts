import { useIntlLocale } from '@/i18n/use-translate'

const entries = {
  sidebarSection: ['侧栏', 'Sidebar'],
  mergeSingleProjects: ['合并单工作区项目', 'Merge single-workspace projects'],
  miniRail: ['折叠时显示迷你栏', 'Mini rail when collapsed'],
  newWorkspace: ['新建工作树', 'New workspace'],
  projectActions: ['项目', 'Project'],
  projectSettings: ['项目设置…', 'Project settings…'],
  unmergeProjects: ['不合并显示（可拖动排序）', 'Show headers (to reorder projects)'],
  screen: ['屏', 'Screen '],
  shownOn: ['显示在', 'Shown on'],
  thisWindow: ['当前窗口', 'this window'],
  otherWindow: ['点击切到该窗口', 'Click to switch to that window'],
  expandSidebar: ['展开侧栏', 'Expand sidebar'],
  needsYou: ['待处理', 'Needs you'],
  working: ['运行中', 'Working'],
  failed: ['失败', 'Failed'],
  done: ['已完成未读', 'Done, unread']
} as const

export type SidebarWord = keyof typeof entries

export function useSidebarCopy(): (key: SidebarWord) => string {
  const index = useIntlLocale().startsWith('zh') ? 0 : 1
  return (key) => entries[key][index]
}
