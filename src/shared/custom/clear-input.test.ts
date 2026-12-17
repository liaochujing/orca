import { expect, it } from 'vitest'
import { readClearInput } from './clear-input'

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

it('keeps a continued, partly deleted or pasted line unknown', () => {
  const after = (...chunks: string[]) =>
    chunks.reduce((line, chunk) => readClearInput(line.prefix, chunk), {
      prefix: 0,
      cleared: false
    })
  // Shift+Enter (ESC CR) and a trailing backslash add a line instead of submitting.
  expect(after('notes', '\x1b\r', '/clear\r').cleared).toBe(false)
  expect(after('notes\\', '\r', '/clear\r').cleared).toBe(false)
  // Ctrl+U may leave text right of the cursor.
  expect(after('abc', '\x1b[D', '\x15', '/clear\r').cleared).toBe(false)
  // A long paste leaves the line unknown even when it ends with Enter.
  expect(after('a long pasted paragraph\r').prefix).toBe(-1)
  // A long input that ends in a backslash still continues; a lone LF (Ctrl+J) is no submit.
  expect(after('a long pasted paragraph\\', '\r', '/clear\r').cleared).toBe(false)
  expect(after('/clear\n').cleared).toBe(false)
  // Enter on an unknown line submits it and starts an empty one.
  expect(after('notes', '\r', '/clear', '\r').cleared).toBe(true)
})
