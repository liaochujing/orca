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
export type DeskView = { tasks: DeskTask[]; current: DeskLocation | null }
export type DeskQuery =
  | { kind: 'snapshot' }
  | { kind: 'visit'; location: DeskLocation; back: DeskLocation | null }
  | { kind: 'terminals'; worktreeId: string; host: ExecutionHostId }
  | { kind: 'quote'; target: DeskTerminal; text: string }
export type DeskAnswer = DeskTerminal[] | boolean | DeskView
export type DeskMessage = { id: string; query: DeskQuery } | { id: string; answer: DeskAnswer }
export type DeskApi = {
  deskWindows?: () => Promise<DeskWindow[]>
  deskRoute?: (to: string, message: DeskMessage) => Promise<boolean>
  onDeskMessage?: (receive: (from: string, message: DeskMessage) => void) => () => void
}
