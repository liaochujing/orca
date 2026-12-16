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
}
export type DeskTerminal = {
  id: string
  tabId: string
  leafId: string
  host: ExecutionHostId
  worktreeId: string
  title: string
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
export type DeskView = {
  tasks: DeskTask[]
  current: DeskLocation | null
  project: string
  tree?: TabGroupLayoutNode
  groups: DeskGroup[]
}
export type DeskShape = { tree: TabGroupLayoutNode; tabs: string[][] }
export type DeskLayout = { scope: string; shape: DeskShape }
export type DeskQuery =
  | { kind: 'layout' }
  | { kind: 'restore'; expected: DeskLayout; shape: DeskShape; win?: DeskWindow; template: boolean }
  | { kind: 'move'; location: DeskLocation; destination: string }
  | { kind: 'snapshot' }
  | { kind: 'visit'; location: DeskLocation; back: DeskLocation | null }
  | { kind: 'terminals'; worktreeId: string; host: ExecutionHostId }
  | { kind: 'quote'; target: DeskTerminal; text: string }
export type DeskAnswer = DeskTerminal[] | boolean | DeskView | DeskLayout
export type DeskMessage =
  | { id: string; query: DeskQuery; expiresAt: number }
  | { id: string; answer: DeskAnswer }
export type DeskApi = {
  deskBounds?: (win: DeskWindow) => Promise<boolean>
  deskWindows?: () => Promise<DeskWindow[]>
  deskRoute?: (to: string, message: DeskMessage) => Promise<boolean>
  onDeskMessage?: (receive: (from: string, message: DeskMessage) => void) => () => void
}
