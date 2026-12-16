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
export type DeskQuery =
  | { kind: 'terminals'; worktreeId: string; host: ExecutionHostId }
  | { kind: 'quote'; target: DeskTerminal; text: string }
export type DeskAnswer = DeskTerminal[] | boolean
export type DeskMessage = { id: string; query: DeskQuery } | { id: string; answer: DeskAnswer }
export type DeskApi = {
  deskWindows?: () => Promise<DeskWindow[]>
  deskRoute?: (to: string, message: DeskMessage) => Promise<boolean>
  onDeskMessage?: (receive: (from: string, message: DeskMessage) => void) => () => void
}
