import { beforeEach, describe, expect, it } from 'vitest'
import {
  confirmIdleClear,
  confirmIdleAgentClear,
  forgetIdleInput,
  forgetIdleInputHistory,
  noteIdleInputRun,
  noteIdleResumedSpawn,
  noteIdleTypedInput,
  noteIdleWriteRefused,
  readIdleInputFacts,
  registerIdleIncarnationResolver,
  resetIdleInputLedgerForTest
} from './idle-input-ledger'

const live = new Map<string, string | null>()

beforeEach(() => {
  resetIdleInputLedgerForTest()
  live.clear()
  registerIdleIncarnationResolver((ptyId) => live.get(ptyId))
})

function start(ptyId: string, incarnation: string | null, at: number, earlyInputAt = null) {
  live.set(ptyId, incarnation)
  noteIdleInputRun(ptyId, incarnation, 'started', earlyInputAt, at)
}

function type(ptyId: string, data: string, at: number, accepted = true) {
  noteIdleTypedInput(ptyId, data, at)
  if (accepted) {
    confirmIdleClear(ptyId, data)
  }
}

describe('idle input ledger', () => {
  it('watches a process it started from birth', () => {
    start('pty-1', 'inc-1', 1000)
    expect(readIdleInputFacts('pty-1')).toEqual({
      typedInputAt: null,
      clearedAt: null,
      inputHistoryComplete: true
    })
    type('pty-1', 'h', 2000)
    expect(readIdleInputFacts('pty-1').typedInputAt).toBe(2000)
  })

  it('keeps a /clear typed in pieces only until something else is typed', () => {
    start('pty-2', 'inc-2', 1000)
    type('pty-2', 'old prompt\r', 1500)
    type('pty-2', '/cl', 2000)
    type('pty-2', 'ear', 2100)
    type('pty-2', '\r', 2200)
    expect(readIdleInputFacts('pty-2')).toMatchObject({ typedInputAt: 2200, clearedAt: 2200 })
    // Even in the same millisecond, typing after the clear ends it.
    type('pty-2', 'n', 2200)
    expect(readIdleInputFacts('pty-2')).toMatchObject({ typedInputAt: 2200, clearedAt: null })
  })

  it('counts a /clear only once the PTY accepted the write that carried it', () => {
    start('pty-r', 'inc-r', 1000)
    type('pty-r', '/clear\r', 2000, false)
    expect(readIdleInputFacts('pty-r').clearedAt).toBeNull()
    // A later accepted write of something else (a pointer report) does not confirm it.
    confirmIdleClear('pty-r', '\x1b[<35;10;5M')
    expect(readIdleInputFacts('pty-r').clearedAt).toBeNull()
    type('pty-r', '/clear\r', 3000)
    expect(readIdleInputFacts('pty-r').clearedAt).toBe(3000)
  })

  it('does not take a recalled, continued or partly deleted line for /clear', () => {
    start('pty-3', 'inc-3', 1000)
    // Up-arrow recall: the host never sees the recalled text.
    type('pty-3', '\x1b[A', 2000)
    type('pty-3', '\r', 2100)
    type('pty-3', 'explain /clear\r', 2200)
    // Shift+Enter (ESC CR) and a backslash continue the input box instead of submitting it.
    type('pty-3', 'notes', 2300)
    type('pty-3', '\x1b\r', 2400)
    type('pty-3', '/clear\r', 2500)
    type('pty-3', 'more\\', 2600)
    type('pty-3', '\r', 2700)
    type('pty-3', '/clear\r', 2800)
    // Ctrl+U clears only left of the cursor.
    type('pty-3', 'abc', 2900)
    type('pty-3', '\x1b[D', 3000)
    type('pty-3', '\x15/clear\r', 3100)
    expect(readIdleInputFacts('pty-3').clearedAt).toBeNull()
  })

  it('starts an attached process unknown, but keeps what it followed of the same incarnation', () => {
    start('pty-4', 'inc-4', 1000)
    type('pty-4', '/clear\r', 2000)
    // A host restart reattaching to its own daemon session.
    noteIdleInputRun('pty-4', 'inc-4', 'attached', null, 5000)
    expect(readIdleInputFacts('pty-4')).toEqual({
      typedInputAt: 2000,
      clearedAt: 2000,
      inputHistoryComplete: true
    })
    // The runtime now names another process behind the same PTY id: nothing carries over.
    live.set('pty-4', 'inc-other')
    expect(readIdleInputFacts('pty-4').inputHistoryComplete).toBe(false)
    noteIdleInputRun('pty-4', 'inc-other', 'attached', null, 6000)
    expect(readIdleInputFacts('pty-4')).toEqual({
      typedInputAt: null,
      clearedAt: null,
      inputHistoryComplete: false
    })
    // An unknown line cannot complete /clear until Enter empties it.
    type('pty-4', 'clear\r', 7000)
    type('pty-4', '/clear\r', 7100)
    expect(readIdleInputFacts('pty-4').clearedAt).toBe(7100)
  })

  it('keeps input that arrived before the process was bound', () => {
    live.set('pty-6', 'inc-6')
    noteIdleInputRun('pty-6', 'inc-6', 'started', 900, 1000)
    expect(readIdleInputFacts('pty-6')).toEqual({
      typedInputAt: 900,
      clearedAt: null,
      inputHistoryComplete: true
    })
  })

  it('starts a resumed conversation unknown, whichever comes first', () => {
    noteIdleResumedSpawn('pty-7', 'inc-7')
    start('pty-7', 'inc-7', 1000)
    expect(readIdleInputFacts('pty-7').inputHistoryComplete).toBe(false)
    start('pty-8', 'inc-8', 1000)
    noteIdleResumedSpawn('pty-8', 'inc-8')
    expect(readIdleInputFacts('pty-8').inputHistoryComplete).toBe(false)
  })

  it('makes a watched process unknown once its agent loads a conversation, and only that one', () => {
    start('pty-l', 'inc-l', 1000)
    start('pty-m', 'inc-m', 1000)
    forgetIdleInputHistory('pty-l')
    expect(readIdleInputFacts('pty-l').inputHistoryComplete).toBe(false)
    expect(readIdleInputFacts('pty-m').inputHistoryComplete).toBe(true)
    // A later process in the same PTY starts watched again.
    start('pty-l', 'inc-l2', 2000)
    expect(readIdleInputFacts('pty-l').inputHistoryComplete).toBe(true)
  })

  it('distrusts the line and any /clear after a refused write', () => {
    start('pty-9', 'inc-9', 1000)
    type('pty-9', '/clear\r', 2000)
    expect(readIdleInputFacts('pty-9').clearedAt).toBe(2000)
    noteIdleWriteRefused('pty-9')
    expect(readIdleInputFacts('pty-9').clearedAt).toBeNull()
    // A refused piece of /clear leaves the line unknown: what arrived later cannot complete it.
    type('pty-9', '\r', 3000)
    type('pty-9', '/cl', 3100, false)
    noteIdleWriteRefused('pty-9')
    type('pty-9', 'ear\r', 3200)
    expect(readIdleInputFacts('pty-9').clearedAt).toBeNull()
  })

  it('asks an unwatched line for Enter twice before /clear counts', () => {
    live.set('pty-10', 'inc-10')
    noteIdleInputRun('pty-10', 'inc-10', 'attached', null, 1000)
    type('pty-10', '\r', 1100)
    type('pty-10', '/clear\r', 1200)
    expect(readIdleInputFacts('pty-10').clearedAt).toBeNull()
    type('pty-10', '/clear\r', 1300)
    expect(readIdleInputFacts('pty-10').clearedAt).toBe(1300)
  })

  it('reads an unknown terminal as unwatched and forgets a removed one', () => {
    expect(readIdleInputFacts('pty-none').inputHistoryComplete).toBe(false)
    start('pty-5', null, 1000)
    expect(readIdleInputFacts('pty-5').inputHistoryComplete).toBe(true)
    forgetIdleInput('pty-5')
    expect(readIdleInputFacts('pty-5').inputHistoryComplete).toBe(false)
  })

  it('takes an agent-reported clear as the /clear its last Enter submitted', () => {
    // Opened before the host kept the ledger: the line was never seen, so typed text cannot prove it.
    live.set('pty-11', 'inc-11')
    noteIdleInputRun('pty-11', 'inc-11', 'attached', null, 1000)
    type('pty-11', '/clear\r', 2000)
    expect(readIdleInputFacts('pty-11').clearedAt).toBeNull()
    expect(confirmIdleAgentClear('pty-11', 2100)).toBe(true)
    expect(readIdleInputFacts('pty-11')).toMatchObject({ typedInputAt: 2000, clearedAt: 2000 })
    type('pty-11', 'x', 2200)
    expect(readIdleInputFacts('pty-11').clearedAt).toBeNull()
  })

  it('takes a clear picked from a slash menu', () => {
    start('pty-12', 'inc-12', 1000)
    type('pty-12', '/cl', 2000)
    type('pty-12', '\x1b[B', 2050)
    type('pty-12', '\r', 2100)
    expect(readIdleInputFacts('pty-12').clearedAt).toBeNull()
    confirmIdleAgentClear('pty-12', 2300)
    expect(readIdleInputFacts('pty-12').clearedAt).toBe(2100)
  })

  it('ignores an agent-reported clear once more was typed, or too long after the Enter', () => {
    start('pty-13', 'inc-13', 1000)
    type('pty-13', '/clear\r', 2000)
    type('pty-13', 'n', 2050)
    expect(confirmIdleAgentClear('pty-13', 2100)).toBe(false)
    expect(readIdleInputFacts('pty-13').clearedAt).toBeNull()

    start('pty-14', 'inc-14', 1000)
    type('pty-14', '\r', 2000)
    expect(confirmIdleAgentClear('pty-14', 2000 + 5_001)).toBe(false)
    expect(confirmIdleAgentClear('pty-14', 1999)).toBe(false)
    expect(readIdleInputFacts('pty-14').clearedAt).toBeNull()
  })

  it('takes only an Enter that submitted the line, not Ctrl+C or a continued line', () => {
    start('pty-16', 'inc-16', 1000)
    type('pty-16', '/clear\r', 2000)
    type('pty-16', 'abc', 2050)
    type('pty-16', '\x03', 2100)
    expect(confirmIdleAgentClear('pty-16', 2200)).toBe(false)
    type('pty-16', 'x\x1b', 3000)
    type('pty-16', '\r', 3100)
    expect(confirmIdleAgentClear('pty-16', 3200)).toBe(false)
    noteIdleWriteRefused('pty-16')
    expect(confirmIdleAgentClear('pty-16', 3300)).toBe(false)
  })

  it('ignores an agent-reported clear for a PTY with no watched, typed process', () => {
    expect(confirmIdleAgentClear('pty-none', 2000)).toBe(false)
    start('pty-15', 'inc-15', 1000)
    expect(confirmIdleAgentClear('pty-15', 1100)).toBe(false)
    type('pty-15', '\r', 2000)
    // The runtime names another process now: the typing belonged to the old one.
    live.set('pty-15', 'inc-other')
    expect(confirmIdleAgentClear('pty-15', 2100)).toBe(false)
  })
})
