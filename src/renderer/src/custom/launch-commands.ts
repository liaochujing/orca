import { useSyncExternalStore } from 'react'
import type { TuiAgent } from '../../../shared/agent-launch/catalog/tui-agent'
import { isTuiAgent } from '../../../shared/agent-launch/catalog/tui-agent-config'
import { createNonSecureContextUuid } from '../../../shared/identifiers/non-secure-context-uuid'

// Client-only + menu launch commands; localStorage keeps them per computer and `storage` syncs windows.
export const LAUNCH_COMMANDS_STORAGE_KEY = 'orca.custom.launchCommands.v1'
export const MAX_LAUNCH_COMMAND_BYTES = 512

export type LaunchCommandOs = 'any' | 'posix' | 'win32'

export type LaunchCommand = {
  id: string
  label: string
  command: string
  agent: TuiAgent
  os: LaunchCommandOs
}

export type LaunchCommandInput = {
  id?: unknown
  label?: unknown
  command?: unknown
  agent?: unknown
  os?: unknown
}

export type LaunchCommandError =
  | 'empty-label'
  | 'empty-command'
  | 'invalid-command-chars'
  | 'command-too-long'

export type NormalizeLaunchCommandResult =
  | { ok: true; value: LaunchCommand }
  | { ok: false; error: LaunchCommandError }

const EMPTY_LAUNCH_COMMANDS: readonly LaunchCommand[] = []
const UTF8_ENCODER = new TextEncoder()

let cache: { raw: string | null; value: readonly LaunchCommand[] } | null = null
const listeners = new Set<() => void>()
let listening = false

function isLaunchCommandOs(value: unknown): value is LaunchCommandOs {
  return value === 'any' || value === 'posix' || value === 'win32'
}

function hasDisallowedControlChar(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    // C0, DEL, C1 and the Unicode line and paragraph separators can all break a typed line.
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029) {
      return true
    }
  }
  return false
}

export function normalizeLaunchCommand(input: unknown): NormalizeLaunchCommandResult {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'empty-label' }
  }
  const record = input as LaunchCommandInput
  const label = typeof record.label === 'string' ? record.label.trim() : ''
  if (!label) {
    return { ok: false, error: 'empty-label' }
  }
  const rawCommand = typeof record.command === 'string' ? record.command : ''
  // Check control characters before trim so leading/trailing \n, \r, \t are rejected too.
  if (hasDisallowedControlChar(rawCommand)) {
    return { ok: false, error: 'invalid-command-chars' }
  }
  const command = rawCommand.trim()
  if (!command) {
    return { ok: false, error: 'empty-command' }
  }
  if (UTF8_ENCODER.encode(command).byteLength > MAX_LAUNCH_COMMAND_BYTES) {
    return { ok: false, error: 'command-too-long' }
  }
  const id =
    typeof record.id === 'string' && record.id.trim().length > 0
      ? record.id.trim()
      : createNonSecureContextUuid()
  const agent: TuiAgent = isTuiAgent(record.agent) ? record.agent : 'claude'
  const os: LaunchCommandOs = isLaunchCommandOs(record.os) ? record.os : 'any'
  return { ok: true, value: { id, label, command, agent, os } }
}

function parseStoredLaunchCommands(raw: string | null): readonly LaunchCommand[] {
  if (!raw) {
    return EMPTY_LAUNCH_COMMANDS
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return EMPTY_LAUNCH_COMMANDS
  }
  if (!Array.isArray(parsed)) {
    return EMPTY_LAUNCH_COMMANDS
  }
  const result: LaunchCommand[] = []
  const seenIds = new Set<string>()
  for (const item of parsed) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const rawId = (item as LaunchCommandInput).id
    if (typeof rawId !== 'string' || !rawId.trim()) {
      continue
    }
    const normalized = normalizeLaunchCommand(item)
    if (!normalized.ok || seenIds.has(normalized.value.id)) {
      continue
    }
    seenIds.add(normalized.value.id)
    result.push(normalized.value)
  }
  return result.length > 0 ? result : EMPTY_LAUNCH_COMMANDS
}

function read(): readonly LaunchCommand[] {
  let raw: string | null
  try {
    raw = window.localStorage.getItem(LAUNCH_COMMANDS_STORAGE_KEY)
  } catch {
    return EMPTY_LAUNCH_COMMANDS
  }
  if (cache && cache.raw === raw) {
    return cache.value
  }
  const value = parseStoredLaunchCommands(raw)
  cache = { raw, value }
  return value
}

function notify(): void {
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  if (!listening && typeof window !== 'undefined') {
    listening = true
    window.addEventListener('storage', (event) => {
      if (event.key === LAUNCH_COMMANDS_STORAGE_KEY || event.key === null) {
        cache = null
        notify()
      }
    })
  }
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getLaunchCommands(): readonly LaunchCommand[] {
  return typeof window === 'undefined' ? EMPTY_LAUNCH_COMMANDS : read()
}

export function saveLaunchCommands(commands: readonly LaunchCommand[]): void {
  const next = commands.length > 0 ? [...commands] : EMPTY_LAUNCH_COMMANDS
  const raw = JSON.stringify(next)
  window.localStorage.setItem(LAUNCH_COMMANDS_STORAGE_KEY, raw)
  cache = { raw, value: next }
  notify()
}

export function useLaunchCommands(): readonly LaunchCommand[] {
  return useSyncExternalStore(subscribe, getLaunchCommands, () => EMPTY_LAUNCH_COMMANDS)
}
