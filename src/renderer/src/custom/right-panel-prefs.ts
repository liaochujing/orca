import { useSyncExternalStore } from 'react'
import { isWindowsDesktopClient } from '@/lib/files/os-open/windows-path-access'

export type RightPanelMode = 'docked' | 'floating'
export type DoubleClickOpen = 'vscode' | 'orca'

export type RightPanelPrefs = {
  readonly rightPanelMode: RightPanelMode
  readonly doubleClickOpen: DoubleClickOpen
  readonly changesCollapsed: boolean
  /** Worktrees whose dotfiles this client shows; the rest start hidden. */
  readonly dotfilesShown: readonly string[]
}

// Client-only: each Windows desktop keeps its own panel habits, never the shared server state.
const STORAGE_KEY = 'orca.custom.rightPanelPrefs.v1'
const MAX_DOTFILE_WORKTREES = 400
const DEFAULTS: RightPanelPrefs = {
  rightPanelMode: 'docked',
  // VS Code by default only on the Windows desktop this fork targets; elsewhere upstream's pin.
  doubleClickOpen: isWindowsDesktopClient() ? 'vscode' : 'orca',
  changesCollapsed: false,
  dotfilesShown: []
}

const listeners = new Set<() => void>()
let cache: RightPanelPrefs | null = null

function parse(raw: string | null): RightPanelPrefs {
  if (!raw) {
    return DEFAULTS
  }
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return DEFAULTS
    }
    const record = value as Record<string, unknown>
    return {
      rightPanelMode: record.rightPanelMode === 'floating' ? 'floating' : 'docked',
      doubleClickOpen:
        record.doubleClickOpen === 'orca' || record.doubleClickOpen === 'vscode'
          ? record.doubleClickOpen
          : DEFAULTS.doubleClickOpen,
      changesCollapsed: record.changesCollapsed === true,
      dotfilesShown: Array.isArray(record.dotfilesShown)
        ? record.dotfilesShown
            .filter((id): id is string => typeof id === 'string' && id.length > 0)
            .slice(-MAX_DOTFILE_WORKTREES)
        : []
    }
  } catch {
    return DEFAULTS
  }
}

export function readRightPanelPrefs(): RightPanelPrefs {
  if (cache) {
    return cache
  }
  try {
    cache = parse(typeof window === 'undefined' ? null : window.localStorage.getItem(STORAGE_KEY))
  } catch {
    cache = DEFAULTS
  }
  return cache
}

function notify(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function updateRightPanelPrefs(patch: Partial<RightPanelPrefs>): void {
  const next = { ...readRightPanelPrefs(), ...patch }
  cache = next
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Quota or a locked profile: keep the in-memory value for this window.
  }
  notify()
}

let storageAttached = false
function subscribe(listener: () => void): () => void {
  if (!storageAttached && typeof window !== 'undefined') {
    storageAttached = true
    // Other windows of this client write the same key; follow them.
    window.addEventListener('storage', (event) => {
      if (event.key === STORAGE_KEY || event.key === null) {
        cache = null
        notify()
      }
    })
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useRightPanelPref<K extends keyof RightPanelPrefs>(key: K): RightPanelPrefs[K] {
  return useSyncExternalStore(
    subscribe,
    () => readRightPanelPrefs()[key],
    () => DEFAULTS[key]
  )
}

export function setWorktreeDotfilesShown(worktreeId: string, shown: boolean): void {
  const rest = readRightPanelPrefs().dotfilesShown.filter((id) => id !== worktreeId)
  updateRightPanelPrefs({
    dotfilesShown: shown ? [...rest, worktreeId].slice(-MAX_DOTFILE_WORKTREES) : rest
  })
}
