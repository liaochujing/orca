import { beforeEach, describe, expect, it } from 'vitest'
import {
  confirmIdleClear,
  forgetIdleInput,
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
})
