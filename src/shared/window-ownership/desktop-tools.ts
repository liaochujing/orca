import type { WindowWorkspaceRef } from './window-claims'
import type { TabGroupLayoutNode } from '../workspace-layout/tab-groups/tab-types'
import type { WindowBoundsRect } from './window-ownership-contracts'
import type { ExecutionHostId } from '../execution-host/execution-host'

export type DeskWindow = {
  key: string
  main: boolean
  display: number
  screen: WindowBoundsRect
  area: WindowBoundsRect
  bounds: WindowBoundsRect
  maximized: boolean
  minimized?: boolean
}
export type DeskLocation = {
  key: string
  worktreeId: string
  host: ExecutionHostId
  tabId: string
  leafId: string | null
  createdAt: number
  title: string
  scroll?: number
}
export type DeskTask = {
  location: DeskLocation
  project: string
  agent: string
  bucket: 'attention' | 'working' | 'done' | 'idle'
  detail: string
  since: number
}
export type DeskGroup = { id: string; color?: string; active: string | null; tabs: DeskLocation[] }
export type DeskTab = {
  location: DeskLocation
  project: string
  lastFocusedAt: number
  visible: boolean
  kind: string
}
export type IdleSession = {
  location: DeskLocation
  project: string
  since: number
  reset: boolean
  kind: 'terminal' | 'agent-session'
  visible: boolean
  guarded: boolean
  identity: string
}
/** A terminal or chat of the window that the idle list leaves out, and the first rule that did. */
export type IdleSkip = {
  location: DeskLocation
  project: string
  kind: 'terminal' | 'agent-session'
  reason: string
  /** When the reason dates from a moment (the host's last typing). */
  at?: number
}
export type DeskView = {
  tabs: DeskTab[]
  tasks: DeskTask[]
  current: DeskLocation | null
  project: string
  tree?: TabGroupLayoutNode
  groups: DeskGroup[]
}
export type DeskShape = { tree: TabGroupLayoutNode; tabs: string[][] }
export type DeskLayout = { scope: string; shape: DeskShape }
export type DeskLayoutInfo = {
  state: DeskLayout
  project: string
  workspace: WindowWorkspaceRef
  activeTab: string | null
  focus: string | null
  panes: { id: string; title: string; color?: string }[]
  undo?: DeskShape
}
export type ExchangeResult =
  | 'exchanged'
  | 'exchangeRefused'
  | 'exchangePartial'
  | 'exchangeFailed'
  | 'exchangeBusy'
  | 'changedLayout'
/** What releasing a dragged sidebar card would do, drawn over the window under the pointer. */
export type DropHint = { tone: 'ok' | 'refuse' | 'muted'; text: string }
export type DeskQuery =
  | { kind: 'exchange'; sideKey: string; main: DeskLayout; side: DeskLayout }
  | { kind: 'dropHint'; hint: DropHint | null }
  | { kind: 'bounds'; win: DeskWindow }
  | { kind: 'layout' }
  | { kind: 'restore'; expected: DeskLayout; shape: DeskShape; win?: DeskWindow; template: boolean }
  | { kind: 'move'; location: DeskLocation; destination: string }
  | { kind: 'idleList' }
  | { kind: 'closeIdle'; item: IdleSession }
  | { kind: 'snapshot' }
  | { kind: 'visit'; location: DeskLocation; back: DeskLocation | null }
export type DeskAnswer =
  | boolean
  | DeskView
  | DeskLayoutInfo
  | { exchange: ExchangeResult }
  | { idle: IdleSession[]; skipped?: IdleSkip[] }
export type DeskMessage =
  | { id: string; query: DeskQuery; expiresAt: number }
  | { id: string; answer: DeskAnswer }
export type DeskApi = {
  deskBounds?: (win: DeskWindow) => Promise<boolean>
  deskWindows?: () => Promise<DeskWindow[]>
  deskRoute?: (to: string, message: DeskMessage) => Promise<boolean>
  onDeskMessage?: (receive: (from: string, message: DeskMessage) => void) => () => void
}
