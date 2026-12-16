import { createNonSecureContextUuid } from '../../../shared/identifiers/non-secure-context-uuid'
import type {
  DeskQuery,
  DeskAnswer,
  DeskMessage
} from '../../../shared/window-ownership/desktop-tools'
import { currentWindowKey } from '@/lib/workspace/ownership/window-ownership-identity'
export type {
  DeskWindow,
  DeskTerminal,
  DeskQuery
} from '../../../shared/window-ownership/desktop-tools'
const pending = new Map<string, { from: string; resolve: (value: DeskAnswer | null) => void }>()
async function execute(query: DeskQuery): Promise<DeskAnswer> {
  switch (query.kind) {
    case 'move':
      return (await import('./desk-move')).moveFromHere(query)
    case 'layout':
    case 'restore':
      return (await import('./desk-layout')).layoutQuery(query)
    case 'snapshot':
    case 'visit':
      return (await import('./desk-navigation')).navigationQuery(query)
    case 'quote':
    case 'terminals':
      return (await import('./QuoteMenu')).answerTerminalQuery(query)
    default:
      return false
  }
}
export function listenDeskRequests() {
  return window.api?.ownership?.onDeskMessage?.((from, message: DeskMessage) => {
    if ('answer' in message) {
      const entry = pending.get(message.id)
      if (entry?.from === from) {
        entry.resolve(message.answer)
      }
      return
    }
    void execute(message.query)
      .catch(() => false)
      .then((answer) => window.api.ownership?.deskRoute?.(from, { id: message.id, answer }))
      .catch(() => {})
  })
}
export async function deskWindows() {
  return (await window.api.ownership?.deskWindows?.()) ?? []
}
export async function askWindow(to: string, query: DeskQuery, timeout = 2500) {
  if (to === currentWindowKey()) {
    return execute(query).catch(() => false)
  }
  const route = window.api.ownership?.deskRoute
  if (!route) {
    return null
  }
  const id = createNonSecureContextUuid()
  return new Promise<DeskAnswer | null>((resolve) => {
    const done = (answer: DeskAnswer | null) => {
      clearTimeout(timer)
      pending.delete(id)
      resolve(answer)
    }
    const timer = setTimeout(() => done(null), timeout)
    pending.set(id, { from: to, resolve: done })
    void route(to, { id, query })
      .then((ok) => {
        if (!ok) {
          done(null)
        }
      })
      .catch(() => done(null))
  })
}
