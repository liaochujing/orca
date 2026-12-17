import { desktopCopy } from './desktop-copy'
import type {
  DeskLocation,
  DeskTab,
  DeskTask
} from '../../../shared/window-ownership/desktop-tools'
import type { WindowView } from './desk-navigation'

export type SessionRow = DeskTab & { number: number; task?: DeskTask; id: string }
export type SessionFilter = 'hidden' | 'attention' | 'done' | 'working' | 'everything'
export const filters: SessionFilter[] = ['hidden', 'attention', 'done', 'working', 'everything']

function tabKey(loc: DeskLocation) {
  return JSON.stringify([loc.key, loc.host, loc.worktreeId, loc.tabId, loc.createdAt])
}
function rank(row: SessionRow) {
  switch (row.task?.bucket) {
    case 'attention':
      return 0
    case 'done':
      return 1
    case 'working':
      return 2
    default:
      return 3
  }
}
function order(a: SessionRow, b: SessionRow) {
  const priority = rank(a) - rank(b)
  if (priority) {
    return priority
  }
  const left = a.task?.since || a.lastFocusedAt
  const right = b.task?.since || b.lastFocusedAt
  return rank(a) === 0 ? left - right : right - left
}

export function sessions(views: WindowView[]): SessionRow[] {
  const rows: SessionRow[] = []
  views.forEach(({ win, view }, index) => {
    if (!view) {
      return
    }
    const tabs = new Map(view.tabs.map((tab) => [tabKey(tab.location), tab]))
    const agents = new Set<string>()
    for (const task of view.tasks) {
      const key = tabKey(task.location)
      const tab = tabs.get(key)
      const id = JSON.stringify([key, task.location.leafId])
      if (!tab || agents.has(id)) {
        continue
      }
      agents.add(id)
      rows.push({
        ...tab,
        location: task.location,
        task,
        number: index + 1,
        visible: tab.visible && !win.minimized,
        id
      })
    }
    const represented = new Set(view.tasks.map((task) => tabKey(task.location)))
    for (const [id, tab] of tabs) {
      if (!represented.has(id)) {
        rows.push({ ...tab, visible: tab.visible && !win.minimized, number: index + 1, id })
      }
    }
  })
  return rows.sort(order)
}

export function matchesFilter(row: SessionRow, filter: SessionFilter) {
  return (
    filter === 'everything' || (filter === 'hidden' ? !row.visible : row.task?.bucket === filter)
  )
}
export function searchSessions(rows: SessionRow[], search: string) {
  const words = search.toLowerCase().trim().split(/\s+/)
  if (!words[0]) {
    return rows
  }
  return rows.filter(({ location, task, project, kind, number }) => {
    const haystack = [
      location.title,
      task?.project,
      project,
      task?.agent,
      task?.detail,
      kind,
      number
    ]
      .join(' ')
      .toLowerCase()
    return words.every((word) => haystack.includes(word))
  })
}

export function age(since: number) {
  if (!since) {
    return ''
  }
  const minutes = Math.max(0, Math.floor((Date.now() - since) / 60000))
  return minutes === 0
    ? desktopCopy('now')
    : minutes < 60
      ? `${minutes}m`
      : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}
