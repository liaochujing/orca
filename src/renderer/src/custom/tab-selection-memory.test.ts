import { describe, expect, it } from 'vitest'
import {
  hostTabKey,
  mergeSelection,
  parseRecord,
  restorePlan,
  selectionFor,
  createRestoreGuard,
  GUARD_MS,
  GUARD_REAPPLIES
} from './tab-selection-plan'

const term = (id: string, entityId = id) => ({ id, entityId, contentType: 'terminal' as const })
const group = (
  id: string,
  tabOrder: string[],
  activeTabId: string | null = tabOrder[0] ?? null
) => ({
  id,
  tabOrder,
  activeTabId
})

describe('tab selection memory', () => {
  it('names a tab by its host id, however the desktop spelled it', () => {
    expect(hostTabKey(term('a1'))).toBe('a1')
    expect(hostTabKey(term('web-terminal-a1', 'web-terminal-a1%3A%3Aleaf'))).toBe('a1')
    expect(hostTabKey({ id: 'chat-1', entityId: 'x', contentType: 'agent-session' })).toBe('chat-1')
  })

  it('merges a window groups into the record and keeps the groups other windows hold', () => {
    const tabs = [term('web-terminal-a1'), term('web-terminal-a2')]
    const groups = [group('A', ['web-terminal-a1', 'web-terminal-a2'], 'web-terminal-a2')]
    const other = { t: { B: 'b2' }, g: { tab: 'B' }, at: 1 }
    expect(mergeSelection(other, 'main', groups, tabs, 'A', 5)).toEqual({
      t: { B: 'b2', A: 'a2' },
      g: { tab: 'B', main: 'A' },
      at: 5
    })
    // Nothing new: no write.
    const same = { t: { B: 'b2', A: 'a2' }, g: { tab: 'B', main: 'A' }, at: 5 }
    expect(mergeSelection(same, 'main', groups, tabs, 'A', 9)).toBeNull()
    expect(mergeSelection(null, 'main', [group('A', [], null)], [], 'A', 9)).toBeNull()
  })

  it('picks this window own active group, else one another window left among its groups', () => {
    const record = { t: { A: 'a2', B: 'b2' }, g: { side: 'B', main: 'A' }, at: 1 }
    const both = [group('A', ['a1']), group('B', ['b1'])]
    expect(selectionFor(record, 'main', both)?.g).toBe('A')
    expect(selectionFor(record, 'side', both)?.g).toBe('B')
    // Moved to a new window: whichever recorded group it holds.
    expect(selectionFor(record, 'new', [group('B', ['b1'])])?.g).toBe('B')
    expect(selectionFor(record, 'new', [group('C', ['c1'])])?.g).toBeNull()
  })

  it('puts each group back on its saved tab, the saved group last, across id spellings', () => {
    // Drawn from the offline copy: plain ids, every group on its first tab, first group active.
    const tabs = [term('a1'), term('a2'), term('b1'), term('b2'), term('b3')]
    const groups = [group('A', ['a1', 'a2']), group('B', ['b1', 'b2', 'b3'])]
    const saved = { g: 'B', t: { A: 'a2', B: 'b3' } }
    expect(restorePlan(groups, tabs, 'A', saved)).toEqual(['a2', 'b3'])
  })

  it('reactivates the saved group even when its tab is already shown', () => {
    const tabs = [term('a1'), term('b1')]
    const groups = [group('A', ['a1']), group('B', ['b1'])]
    expect(restorePlan(groups, tabs, 'A', { g: 'B', t: { A: 'a1', B: 'b1' } })).toEqual(['b1'])
    expect(restorePlan(groups, tabs, 'B', { g: 'B', t: { A: 'a1', B: 'b1' } })).toEqual([])
  })

  it('skips closed tabs and groups and keeps the current group when the saved one is gone', () => {
    const tabs = [term('a1'), term('a2'), term('c1'), term('c2')]
    const groups = [group('A', ['a1', 'a2']), group('C', ['c1', 'c2'])]
    const saved = { g: 'B', t: { A: 'gone', B: 'b2', C: 'c2' } }
    // C moves to c2, then A (still the active group) is activated again to stay active.
    expect(restorePlan(groups, tabs, 'A', saved)).toEqual(['c2', 'a1'])
    expect(restorePlan(groups, tabs, 'A', null)).toEqual([])
  })

  it('reads only well-formed records', () => {
    expect(parseRecord('{"t":{"A":"a1","x":3},"g":{"main":"A"},"at":7}')).toEqual({
      t: { A: 'a1' },
      g: { main: 'A' },
      at: 7
    })
    expect(parseRecord('{"g":{}}')).toBeNull()
    expect(parseRecord(null)).toBeNull()
  })
})

describe('createRestoreGuard', () => {
  it('holds a restored workspace until the user acts or the guard runs out', () => {
    let now = 1000
    const guard = createRestoreGuard(() => now)
    guard.start('w1')
    guard.start('w2')
    expect(guard.active()).toEqual(['w1', 'w2'])
    now += GUARD_MS - 1
    expect(guard.holds('w1')).toBe(true)
    now += 1
    expect(guard.holds('w1')).toBe(false)
    expect(guard.active()).toEqual([])
    guard.start('w3')
    now += 10
    guard.noteInput()
    expect(guard.holds('w3')).toBe(false)
    // Input before a restore does not end the guard it starts afterwards.
    now += 10
    guard.start('w4')
    expect(guard.holds('w4')).toBe(true)
  })

  it('puts a workspace back only a few times', () => {
    const guard = createRestoreGuard(() => 0)
    guard.start('w1')
    for (let i = 0; i < GUARD_REAPPLIES; i += 1) {
      expect(guard.mayReapply('w1')).toBe(true)
      guard.reapplied('w1')
    }
    expect(guard.mayReapply('w1')).toBe(false)
    // Still not recorded while guarded: the server's pick is not taken for the user's.
    expect(guard.holds('w1')).toBe(true)
    expect(guard.mayReapply('w2')).toBe(false)
  })
})
