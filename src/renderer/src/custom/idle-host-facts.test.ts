import { describe, expect, it } from 'vitest'
import {
  hostInputFacts,
  hostSaysUntouched,
  knownHostClear,
  rememberHostClear
} from './idle-host-facts'

const attention = { shownRemotely: false, lastInputAt: 9000 }

describe('host input facts', () => {
  it('treats a host without the custom fields as unable to prove idleness', () => {
    expect(hostInputFacts(null)).toBeNull()
    expect(hostInputFacts(attention)).toBeNull()
    expect(
      hostInputFacts({
        ...attention,
        inputHistoryComplete: false,
        typedInputAt: null,
        clearedAt: null
      })
    ).toEqual({
      typedInputAt: null,
      clearedAt: null,
      inputHistoryComplete: false
    })
  })

  it('ignores pointer activity: only typed input after the open or the /clear counts', () => {
    // lastInputAt moved (mouse hover), typedInputAt did not.
    expect(
      hostSaysUntouched({ typedInputAt: null, clearedAt: null, inputHistoryComplete: true })
    ).toBe(true)
    expect(
      hostSaysUntouched({ typedInputAt: 5000, clearedAt: null, inputHistoryComplete: true })
    ).toBe(false)
    // The /clear Enter is the last typed input it allows.
    expect(
      hostSaysUntouched({ typedInputAt: 5000, clearedAt: 5000, inputHistoryComplete: false })
    ).toBe(true)
    expect(
      hostSaysUntouched({ typedInputAt: 5001, clearedAt: 5000, inputHistoryComplete: false })
    ).toBe(false)
  })

  it('never takes an unwatched history for silence', () => {
    // A terminal the host only attached to (for example after a host restart before the ledger
    // existed) may have been typed into unseen.
    expect(
      hostSaysUntouched({ typedInputAt: null, clearedAt: null, inputHistoryComplete: false })
    ).toBe(false)
  })

  it('tells a pane never asked about from one the host says was never cleared', () => {
    const facts = { typedInputAt: 7000, clearedAt: 7000, inputHistoryComplete: false }
    expect(knownHostClear('pty-x')).toBeUndefined()
    // The first answer is news even when it carries no /clear.
    expect(rememberHostClear('pty-x', { ...facts, clearedAt: null })).toBe(true)
    expect(knownHostClear('pty-x')).toBeNull()
    expect(rememberHostClear('pty-x', { ...facts, clearedAt: null })).toBe(false)
    expect(rememberHostClear('pty-x', facts)).toBe(true)
    expect(knownHostClear('pty-x')).toBe(7000)
    expect(rememberHostClear('pty-x', facts)).toBe(false)
  })

  it('rejects partial or malformed host fields', () => {
    expect(hostInputFacts({ ...attention, inputHistoryComplete: true })).toBeNull()
    expect(
      hostInputFacts({
        ...attention,
        inputHistoryComplete: true,
        typedInputAt: null,
        clearedAt: -1
      })
    ).toBeNull()
  })
})
