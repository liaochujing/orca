import { createNonSecureContextUuid } from '../../../shared/identifiers/non-secure-context-uuid'
import type {
  DeskQuery,
  DeskAnswer,
  DeskMessage
} from '../../../shared/window-ownership/desktop-tools'
import { currentWindowKey } from '@/lib/workspace/ownership/window-ownership-identity'
export type { DeskWindow, DeskQuery } from '../../../shared/window-ownership/desktop-tools'
const pending = new Map<string, { from: string; resolve: (value: DeskAnswer | null) => void }>()
async function executeDeskQuery(query: DeskQuery, from = currentWindowKey()): Promise<DeskAnswer> {
  switch (query.kind) {
    case 'idleList':
      return { idle: await (await import('./idle-sessions')).idleSessions() }
    case 'closeIdle':
      return (await import('./idle-sessions')).closeIdle(query.item, false)
    case 'exchange':
      return (await import('./desk-exchange')).exchangeWindows(query, from)
    case 'move':
      return (await import('./desk-move')).moveFromHere(query)
    case 'layout':
    case 'restore':
      return (await import('./desk-layout')).layoutQuery(query)
    case 'snapshot':
    case 'visit':
      return (await import('./desk-navigation')).navigationQuery(query)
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
    if (!Number.isFinite(message.expiresAt) || message.expiresAt < Date.now()) {
      return
    }
    void executeDeskQuery(message.query, from)
      .catch(() => false)
      .then((answer) => window.api.ownership?.deskRoute?.(from, { id: message.id, answer }))
      .catch(() => {})
  })
}
export async function deskWindows() {
  const windows = (await window.api.ownership?.deskWindows?.()) ?? []
  return [...windows].sort((a, b) => a.screen.x - b.screen.x || a.screen.y - b.screen.y)
}
export async function askWindow(to: string, query: DeskQuery, timeout = 2500) {
  if (to === currentWindowKey()) {
    return executeDeskQuery(query).catch(() => false)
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
    void route(to, { id, query, expiresAt: Date.now() + timeout })
      .then((ok) => {
        if (!ok) {
          done(null)
        }
      })
      .catch(() => done(null))
  })
}
