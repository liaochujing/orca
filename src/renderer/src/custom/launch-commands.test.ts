// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildTabAgentLaunchOptions,
  findMatchingTabAgentLaunchOptions,
  matchingAgentLaunchOptions,
  tabAgentLaunchOptionDisabled
} from '@/components/tab-bar/create-entry/tab-agent-launch-options'
import {
  LAUNCH_COMMANDS_STORAGE_KEY,
  MAX_LAUNCH_COMMAND_BYTES,
  getLaunchCommands,
  normalizeLaunchCommand,
  saveLaunchCommands
} from './launch-commands'
import {
  buildLaunchCommandAgentOptions,
  findLaunchCommandByOptionId,
  isLaunchCommandOptionId,
  toLaunchCommandOptionId
} from './launch-command-run'

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  window.localStorage.clear()
})

describe('normalizeLaunchCommand', () => {
  it('rejects empty or whitespace-only label and command', () => {
    expect(normalizeLaunchCommand({ label: '', command: 'claude-c-skip' })).toEqual({
      ok: false,
      error: 'empty-label'
    })
    expect(normalizeLaunchCommand({ label: '   ', command: 'claude-c-skip' })).toEqual({
      ok: false,
      error: 'empty-label'
    })
    expect(normalizeLaunchCommand({ label: 'Claude C', command: '' })).toEqual({
      ok: false,
      error: 'empty-command'
    })
    expect(normalizeLaunchCommand({ label: 'Claude C', command: '   ' })).toEqual({
      ok: false,
      error: 'empty-command'
    })
  })

  it.each([
    ['newline', 'claude-c-skip\nwhoami'],
    ['trailing newline', 'claude-c-skip\n'],
    ['carriage return', 'claude-c-skip\rwhoami'],
    ['escape', 'claude-c-skip\x1b[31m'],
    ['tab', 'claude-c-skip\t--fast'],
    ['leading tab', '\tclaude-c-skip'],
    ['null byte', 'claude\0skip'],
    ['delete char', 'claude\x7fskip']
  ])('rejects command containing %s control characters', (_name, command) => {
    expect(normalizeLaunchCommand({ label: 'Claude C', command })).toEqual({
      ok: false,
      error: 'invalid-command-chars'
    })
  })

  it('enforces the 512-byte UTF-8 limit for multi-byte Chinese commands', () => {
    const atLimit = `${'中'.repeat(170)}ab`
    expect(new TextEncoder().encode(atLimit).byteLength).toBe(MAX_LAUNCH_COMMAND_BYTES)
    const accepted = normalizeLaunchCommand({ id: 'ok', label: '中文', command: atLimit })
    expect(accepted).toEqual({
      ok: true,
      value: { id: 'ok', label: '中文', command: atLimit, agent: 'claude', os: 'any' }
    })

    const overLimit = '中'.repeat(171)
    expect(new TextEncoder().encode(overLimit).byteLength).toBe(513)
    expect(normalizeLaunchCommand({ id: 'too-long', label: '中文', command: overLimit })).toEqual({
      ok: false,
      error: 'command-too-long'
    })
  })

  it('trims label/command whitespace and falls back invalid agent and os to defaults', () => {
    const result = normalizeLaunchCommand({
      id: '  acc-1  ',
      label: '  Claude C  ',
      command: '  claude-c-skip --continue  ',
      agent: 'nonexistent-agent',
      os: 'darwin'
    })
    expect(result).toEqual({
      ok: true,
      value: {
        id: 'acc-1',
        label: 'Claude C',
        command: 'claude-c-skip --continue',
        agent: 'claude',
        os: 'any'
      }
    })

    const validExplicit = normalizeLaunchCommand({
      id: 'acc-2',
      label: 'Codex Work',
      command: 'codex-work',
      agent: 'codex',
      os: 'posix'
    })
    expect(validExplicit).toEqual({
      ok: true,
      value: {
        id: 'acc-2',
        label: 'Codex Work',
        command: 'codex-work',
        agent: 'codex',
        os: 'posix'
      }
    })
  })
})

describe('launch commands storage', () => {
  it('keeps only valid normalized entries when localStorage contains mixed malformed items', () => {
    window.localStorage.setItem(
      LAUNCH_COMMANDS_STORAGE_KEY,
      JSON.stringify([
        null,
        'not-an-object',
        { id: '', label: 'Missing id', command: 'claude-a' },
        { id: 'empty-label', label: '   ', command: 'claude-a' },
        { id: 'multiline', label: 'Bad', command: 'claude\nid' },
        { id: 'too-long', label: 'Too long', command: '汉'.repeat(171) },
        {
          id: 'valid-1',
          label: '  Claude C  ',
          command: '  claude-c-skip  ',
          agent: 'unknown-agent',
          os: 'invalid-os'
        },
        {
          id: 'valid-1',
          label: 'Duplicate id',
          command: 'claude-dup',
          agent: 'codex',
          os: 'win32'
        },
        {
          id: 'valid-2',
          label: 'Win Claude',
          command: 'claude-win',
          agent: 'claude',
          os: 'win32'
        }
      ])
    )

    expect(getLaunchCommands()).toEqual([
      {
        id: 'valid-1',
        label: 'Claude C',
        command: 'claude-c-skip',
        agent: 'claude',
        os: 'any'
      },
      {
        id: 'valid-2',
        label: 'Win Claude',
        command: 'claude-win',
        agent: 'claude',
        os: 'win32'
      }
    ])
  })

  it('returns an empty list on corrupt JSON or read errors and throws on write errors', () => {
    window.localStorage.setItem(LAUNCH_COMMANDS_STORAGE_KEY, '{broken')
    expect(getLaunchCommands()).toEqual([])

    const validEntry = {
      id: 'ok-1',
      label: 'Claude C',
      command: 'claude-c-skip',
      agent: 'claude' as const,
      os: 'posix' as const
    }
    saveLaunchCommands([validEntry])
    expect(getLaunchCommands()).toEqual([validEntry])

    const getSpy = vi.spyOn(window.localStorage, 'getItem').mockImplementationOnce(() => {
      throw new Error('storage blocked')
    })
    try {
      expect(getLaunchCommands()).toEqual([])
      expect(getSpy).toHaveBeenCalledTimes(1)
    } finally {
      getSpy.mockRestore()
    }
    expect(getLaunchCommands()).toEqual([validEntry])

    const setSpy = vi.spyOn(window.localStorage, 'setItem').mockImplementationOnce(() => {
      throw new Error('quota exceeded')
    })
    try {
      expect(() => saveLaunchCommands([])).toThrow('quota exceeded')
      expect(setSpy).toHaveBeenCalledTimes(1)
    } finally {
      setSpy.mockRestore()
    }
    expect(getLaunchCommands()).toEqual([validEntry])
  })
})

describe('normalizeLaunchCommand line safety', () => {
  it('rejects C1 controls and Unicode line or paragraph separators', () => {
    for (const command of ['claude-c\u0085', 'claude\u2028-c', 'claude\u2029', '\u009bclaude']) {
      expect(normalizeLaunchCommand({ label: 'C', command })).toEqual({
        ok: false,
        error: 'invalid-command-chars'
      })
    }
  })
})

describe('launch command search ranking and lookup', () => {
  it('ranks default Claude ahead of custom-launch options for query "claude"', () => {
    const customEntries = [
      {
        id: 'claude-c',
        label: 'Claude C',
        command: 'claude-c-skip',
        agent: 'claude' as const,
        os: 'posix' as const
      },
      {
        id: 'same-name',
        label: 'Claude',
        command: 'claude',
        agent: 'claude' as const,
        os: 'any' as const
      }
    ]
    saveLaunchCommands(customEntries)

    const builtInOptions = buildTabAgentLaunchOptions(['claude', 'codex']).map((option) => ({
      ...option,
      id: `agent:${option.agent}`
    }))
    const customOptions = buildLaunchCommandAgentOptions(customEntries)
    const combined = [...builtInOptions, ...customOptions]

    const rankedForClaude = matchingAgentLaunchOptions(undefined, combined, 'claude', false)
    expect(rankedForClaude[0]?.id).toBe('agent:claude')
    expect(isLaunchCommandOptionId(rankedForClaude[0]?.id)).toBe(false)
    expect(rankedForClaude.slice(1).map((option) => option.id)).toEqual([
      toLaunchCommandOptionId('same-name'),
      toLaunchCommandOptionId('claude-c')
    ])

    const rankedForAlias = findMatchingTabAgentLaunchOptions('claude-c-skip', combined)
    expect(rankedForAlias[0]?.id).toBe(toLaunchCommandOptionId('claude-c'))
    expect(isLaunchCommandOptionId(rankedForAlias[0]?.id)).toBe(true)
    expect(findLaunchCommandByOptionId(rankedForAlias[0]?.id)).toEqual(customEntries[0])
  })

  it('never lets another account take Enter while the default agent is waiting or still loading', () => {
    const custom = buildLaunchCommandAgentOptions(
      [{ id: 'claude-c', label: 'Claude C', command: 'claude-c-skip', agent: 'claude', os: 'any' }],
      true
    )
    expect(custom[0]?.disabled).toBe(true)
    // Survives the picker's readiness pass, which recomputes terminalWaiting from rows.
    const loading = matchingAgentLaunchOptions(undefined, custom, 'claude', true)
    expect(loading.map((option) => tabAgentLaunchOptionDisabled(option))).toEqual([true])
    const ready = matchingAgentLaunchOptions(
      undefined,
      [
        ...buildLaunchCommandAgentOptions(
          [{ id: 'other', label: 'Claude Other', command: 'claude-o', agent: 'claude', os: 'any' }],
          false
        ),
        ...custom
      ],
      'claude',
      false
    )
    expect(ready.map((option) => option.id)).toEqual([
      'custom-launch:other',
      'custom-launch:claude-c'
    ])
  })
})
