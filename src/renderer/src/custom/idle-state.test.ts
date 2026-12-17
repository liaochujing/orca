import { expect, it } from 'vitest'
import {
  idleStart,
  noInputSinceOpenOrClear,
  openedWithCommand,
  processAllowsClose,
  readClearInput
} from './idle-state'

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

it('closes only a proven idle shell, never on a bare no-children read', () => {
  const host = { foregroundProcess: 'pwsh.exe' as string | null }
  // Windows shells and wsl.exe can hold work no child census shows.
  expect(
    processAllowsClose({ ...host, childProcessEvidence: 'no-children' }, true, undefined)
  ).toBe(false)
  expect(
    processAllowsClose({ ...host, childProcessEvidence: 'no-children' }, false, undefined)
  ).toBe(false)
  expect(
    processAllowsClose(
      { ...host, childProcessEvidence: 'no-children', idleShellProven: true },
      true,
      undefined
    )
  ).toBe(true)
  expect(
    processAllowsClose({ ...host, idleShellProven: true, runningWork: 'running' }, false, undefined)
  ).toBe(false)
  expect(
    processAllowsClose({ foregroundProcess: null, verdict: 'unverifiable' }, false, 'claude')
  ).toBe(false)
  // An agent CLI at its prompt is retired only by an explicit batch.
  const cli = { foregroundProcess: 'claude.exe', childProcessEvidence: 'children' as const }
  expect(processAllowsClose(cli, false, 'claude')).toBe(true)
  expect(processAllowsClose(cli, true, 'claude')).toBe(false)
  expect(processAllowsClose(cli, false, 'codex')).toBe(false)
})

it('treats quick commands and agent launches as work an automatic close must not judge', () => {
  expect(openedWithCommand({})).toBe(false)
  expect(openedWithCommand({ quickCommandLabel: null })).toBe(false)
  expect(openedWithCommand({ quickCommandLabel: 'Watch API' })).toBe(true)
  expect(openedWithCommand({ launchAgent: 'claude' })).toBe(true)
  expect(openedWithCommand({ agentLaunchPane: { leafId: 'leaf' } })).toBe(true)
})
