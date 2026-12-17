import { expect, it } from 'vitest'
import { idleStart, noInputSinceOpenOrClear, readClearInput } from './idle-state'

it('never ages ordinary input into a new or cleared session', () => {
  expect(idleStart(1000, undefined, 900999)).toBeNull()
  expect(idleStart(1000, undefined, 901000)).toBe(1000)
  expect(idleStart(1000, 0, 999999999)).toBeNull()
  expect(idleStart(1000, 3000, 902999)).toBeNull()
  expect(idleStart(1000, 3000, 903000)).toBe(3000)
  expect(idleStart(3000, 2999, 903000)).toBeNull()
  expect(noInputSinceOpenOrClear(500)).toBe(false)
  expect(noInputSinceOpenOrClear(null, 3000)).toBe(false)
  expect(noInputSinceOpenOrClear(60000, 3000)).toBe(false)
})

it('requires the entire submitted command, even when input arrives in chunks', () => {
  function submitted(...chunks: string[]) {
    return chunks.reduce((line, chunk) => readClearInput(line.prefix, chunk), {
      prefix: 0,
      cleared: false
    }).cleared
  }
  expect(submitted('prior prompt', '\r', '/cl', 'ear', '\r')).toBe(true)
  expect(submitted('\x1b[200~/clear\x1b[201~', '\r')).toBe(true)
  expect(submitted('explain ', '/clear\r')).toBe(false)
  expect(submitted('/clear')).toBe(false)
  expect(submitted('/clear all\r')).toBe(false)
  expect(submitted('/clear\rnew input')).toBe(false)
  expect(submitted('/clear\r', '新问题')).toBe(false)
})
