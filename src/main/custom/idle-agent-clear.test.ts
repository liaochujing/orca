import { beforeEach, describe, expect, it, vi } from 'vitest'

const confirmed = vi.hoisted(() => vi.fn((ptyId: string) => ptyId === 'pty-1'))
const forgotten = vi.hoisted(() => vi.fn())
const spawned = vi.hoisted((): { value?: string } => ({}))
vi.mock('./idle-input-ledger', () => ({
  confirmIdleAgentClear: confirmed,
  forgetIdleInputHistory: forgotten
}))
vi.mock('../ipc/pty/pane/key-state', () => ({ getPtyIdForPaneKey: () => spawned.value }))

import {
  noteIdleAgentCleared,
  noteIdleAgentHook,
  registerIdlePaneResolver
} from './idle-agent-clear'

function hook(source: string, payload: unknown, hookEventName = 'SessionStart') {
  const prior = vi.fn()
  const normalized: { event: { hookEventName: string; paneKey: string }; onAccepted?: () => void } =
    { event: { hookEventName, paneKey: 'tab:leaf' }, onAccepted: prior }
  noteIdleAgentHook(source, { payload }, normalized)
  return { normalized, prior }
}

beforeEach(() => {
  confirmed.mockClear()
  forgotten.mockClear()
  spawned.value = undefined
  registerIdlePaneResolver((paneKey) => (paneKey === 'tab:leaf' ? 'pty-1' : null))
})

describe('noteIdleAgentHook', () => {
  it('confirms a Claude /clear only once the host accepts the report', () => {
    const { normalized, prior } = hook('claude', JSON.stringify({ source: 'clear' }))
    expect(confirmed).not.toHaveBeenCalled()
    normalized.onAccepted?.()
    expect(prior).toHaveBeenCalledTimes(1)
    expect(confirmed.mock.calls[0]?.[0]).toBe('pty-1')
  })

  it("makes any agent's resumed or forked conversation unknown once the host accepts it", () => {
    const runs = [
      hook('claude', { source: 'resume' }),
      hook('claude', JSON.stringify({ source: 'fork' })),
      hook('codex', { source: 'resume' })
    ]
    expect(forgotten).not.toHaveBeenCalled()
    for (const { normalized, prior } of runs) {
      normalized.onAccepted?.()
      expect(prior).toHaveBeenCalledTimes(1)
    }
    expect(forgotten.mock.calls).toEqual([['pty-1'], ['pty-1'], ['pty-1']])
    expect(confirmed).not.toHaveBeenCalled()
    // A child agent resuming its own work leaves the main conversation's facts alone.
    hook('claude', { source: 'resume', agent_id: 'a1' }).normalized.onAccepted?.()
    spawned.value = 'pty-2'
    hook('claude', { source: 'resume' }).normalized.onAccepted?.()
    expect(forgotten).toHaveBeenCalledTimes(3)
  })

  it('ignores Codex, other starts, child agents, other events and unreadable payloads', () => {
    const runs = [
      hook('codex', { source: 'clear' }),
      hook('claude', { source: 'startup' }),
      hook('claude', { source: 'compact' }),
      hook('claude', { source: 'clear', agent_id: 'a1' }),
      hook('claude', { source: 'clear' }, 'Stop'),
      hook('gemini', { source: 'clear' }),
      hook('claude', '{not json')
    ]
    for (const { normalized, prior } of runs) {
      normalized.onAccepted?.()
      expect(prior).toHaveBeenCalledTimes(1)
    }
    noteIdleAgentHook('claude', { payload: { source: 'clear' } }, { event: null })
    expect(confirmed).not.toHaveBeenCalled()
    expect(forgotten).not.toHaveBeenCalled()
  })
})

describe('noteIdleAgentCleared', () => {
  it('confirms on the one PTY both registries name, and on neither when they disagree', () => {
    expect(noteIdleAgentCleared('tab:leaf', 7)).toBe(true)
    spawned.value = 'pty-1'
    expect(noteIdleAgentCleared('tab:leaf', 7)).toBe(true)
    spawned.value = 'pty-2'
    expect(noteIdleAgentCleared('tab:leaf', 7)).toBe(false)
    spawned.value = undefined
    expect(noteIdleAgentCleared('other:leaf', 7)).toBe(false)
    expect(confirmed).toHaveBeenCalledTimes(2)
  })
})
