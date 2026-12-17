import { useSyncExternalStore } from 'react'

// Client-only Windows terminal border glow style; localStorage keeps it per PC and `storage` syncs windows.
const STORAGE_KEY = 'orca.custom.terminalBorderStyle.v1'

export type TerminalBorderStyle =
  | 'titanium'
  | 'aurora'
  | 'dual-titanium'
  | 'dual-aurora'
  | 'dual-hybrid'
  | 'off'

export type TerminalBorderMode = 'off' | 'single' | 'dual'
export type TerminalBorderSingleEffect = 'titanium' | 'aurora'
export type TerminalBorderDualEffect = 'titanium' | 'aurora' | 'hybrid'
export type TerminalBorderEffect = TerminalBorderSingleEffect | TerminalBorderDualEffect

export const DEFAULT_TERMINAL_BORDER_STYLE: TerminalBorderStyle = 'titanium'

export const TERMINAL_BORDER_STYLES: readonly TerminalBorderStyle[] = [
  'titanium',
  'aurora',
  'dual-titanium',
  'dual-aurora',
  'dual-hybrid',
  'off'
] as const

let cache: TerminalBorderStyle | null = null
const listeners = new Set<() => void>()
let storageListening = false
let rootSyncActive = false

export function isTerminalBorderStyle(value: unknown): value is TerminalBorderStyle {
  return (
    value === 'titanium' ||
    value === 'aurora' ||
    value === 'dual-titanium' ||
    value === 'dual-aurora' ||
    value === 'dual-hybrid' ||
    value === 'off'
  )
}

export function parseTerminalBorderStyle(style: TerminalBorderStyle): {
  mode: TerminalBorderMode
  effect: TerminalBorderEffect
} {
  switch (style) {
    case 'off':
      return { mode: 'off', effect: 'titanium' }
    case 'titanium':
      return { mode: 'single', effect: 'titanium' }
    case 'aurora':
      return { mode: 'single', effect: 'aurora' }
    case 'dual-titanium':
      return { mode: 'dual', effect: 'titanium' }
    case 'dual-aurora':
      return { mode: 'dual', effect: 'aurora' }
    case 'dual-hybrid':
      return { mode: 'dual', effect: 'hybrid' }
  }
}

export function withTerminalBorderMode(
  current: TerminalBorderStyle,
  mode: TerminalBorderMode
): TerminalBorderStyle {
  if (mode === 'off') {
    return 'off'
  }
  if (mode === 'single') {
    if (current === 'aurora' || current === 'dual-aurora') {
      return 'aurora'
    }
    return 'titanium'
  }
  if (current === 'aurora' || current === 'dual-aurora') {
    return 'dual-aurora'
  }
  if (current === 'dual-hybrid') {
    return 'dual-hybrid'
  }
  return 'dual-titanium'
}

export function withTerminalBorderEffect(
  current: TerminalBorderStyle,
  effect: TerminalBorderEffect
): TerminalBorderStyle {
  const { mode } = parseTerminalBorderStyle(current)
  if (mode === 'dual') {
    if (effect === 'aurora') {
      return 'dual-aurora'
    }
    if (effect === 'hybrid') {
      return 'dual-hybrid'
    }
    return 'dual-titanium'
  }
  return effect === 'aurora' ? 'aurora' : 'titanium'
}

function readStored(): TerminalBorderStyle {
  if (cache !== null) {
    return cache
  }
  if (typeof window === 'undefined' || !window.localStorage) {
    cache = DEFAULT_TERMINAL_BORDER_STYLE
    return cache
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    cache = isTerminalBorderStyle(raw) ? raw : DEFAULT_TERMINAL_BORDER_STYLE
  } catch {
    cache = DEFAULT_TERMINAL_BORDER_STYLE
  }
  return cache
}

function applyRootDataset(style: TerminalBorderStyle): void {
  if (rootSyncActive && typeof document !== 'undefined') {
    document.documentElement.dataset.winBorderStyle = style
  }
}

function notify(): void {
  for (const listener of listeners) {
    listener()
  }
}

function ensureStorageListener(): void {
  if (storageListening || typeof window === 'undefined') {
    return
  }
  storageListening = true
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) {
      return
    }
    cache = null
    const next = readStored()
    applyRootDataset(next)
    notify()
  })
}

function subscribe(listener: () => void): () => void {
  ensureStorageListener()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getTerminalBorderStyle(): TerminalBorderStyle {
  return typeof window === 'undefined' ? DEFAULT_TERMINAL_BORDER_STYLE : readStored()
}

export function setTerminalBorderStyle(style: TerminalBorderStyle): void {
  if (!isTerminalBorderStyle(style)) {
    return
  }
  const prev = readStored()
  cache = style
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, style)
    } catch {
      // Ignore quota or restricted-storage errors; keep the in-memory selection for this window.
    }
  }
  applyRootDataset(style)
  if (prev !== style) {
    notify()
  }
}

export function setTerminalBorderMode(mode: TerminalBorderMode): void {
  setTerminalBorderStyle(withTerminalBorderMode(getTerminalBorderStyle(), mode))
}

export function setTerminalBorderEffect(effect: TerminalBorderEffect): void {
  setTerminalBorderStyle(withTerminalBorderEffect(getTerminalBorderStyle(), effect))
}

export function useTerminalBorderStyle(): TerminalBorderStyle {
  return useSyncExternalStore(
    subscribe,
    getTerminalBorderStyle,
    () => DEFAULT_TERMINAL_BORDER_STYLE
  )
}

/** Sync `data-win-border-style` onto `:root` on startup and across all open desktop windows. */
export function installTerminalBorderStyle(): () => void {
  rootSyncActive = true
  ensureStorageListener()
  applyRootDataset(readStored())
  return () => {
    rootSyncActive = false
    if (typeof document !== 'undefined') {
      delete document.documentElement.dataset.winBorderStyle
    }
  }
}
