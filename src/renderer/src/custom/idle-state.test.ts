import { expect, it } from 'vitest'
import { idleStart, openedWithCommand, processAllowsClose } from './idle-state'

it('never ages ordinary input into a new or cleared session', () => {
  expect(idleStart(1000, undefined, 900999)).toBeNull()
  expect(idleStart(1000, undefined, 901000)).toBe(1000)
  expect(idleStart(1000, 0, 999999999)).toBeNull()
  expect(idleStart(1000, 3000, 902999)).toBeNull()
  expect(idleStart(1000, 3000, 903000)).toBe(3000)
  expect(idleStart(3000, 2999, 903000)).toBeNull()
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
