import { useMemo, useSyncExternalStore } from 'react'

// Client-only sidebar preferences; localStorage keeps them per computer and `storage` syncs windows.
const KEY = 'orca.custom.sidebar.v1'

export type SidebarPrefs = {
  mergeSingleProjects: boolean
  miniRail: boolean
}

const DEFAULTS: SidebarPrefs = { mergeSingleProjects: true, miniRail: true }

let cache: SidebarPrefs | null = null
const listeners = new Set<() => void>()
let listening = false

function read(): SidebarPrefs {
  if (cache) {
    return cache
  }
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? 'null')
    const stored = parsed && typeof parsed === 'object' ? (parsed as Partial<SidebarPrefs>) : {}
    cache = {
      mergeSingleProjects:
        typeof stored.mergeSingleProjects === 'boolean'
          ? stored.mergeSingleProjects
          : DEFAULTS.mergeSingleProjects,
      miniRail: typeof stored.miniRail === 'boolean' ? stored.miniRail : DEFAULTS.miniRail
    }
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

function subscribe(listener: () => void): () => void {
  if (!listening && typeof window !== 'undefined') {
    listening = true
    window.addEventListener('storage', (event) => {
      if (event.key === KEY) {
        cache = null
        notify()
      }
    })
  }
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getSidebarPrefs(): SidebarPrefs {
  return typeof window === 'undefined' ? DEFAULTS : read()
}

export function setSidebarPref<K extends keyof SidebarPrefs>(key: K, value: SidebarPrefs[K]): void {
  cache = { ...read(), [key]: value }
  try {
    window.localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    // Quota or disabled storage: keep the in-memory value for this window.
  }
  notify()
}

export function useSidebarPref<K extends keyof SidebarPrefs>(key: K): SidebarPrefs[K] {
  return useSyncExternalStore(
    subscribe,
    () => getSidebarPrefs()[key],
    () => DEFAULTS[key]
  )
}

/** The same rows under a new identity whenever merging flips, so memos over row sizes recompute. */
export function useMergeSizedRows<T>(rows: readonly T[]): readonly T[] {
  const merge = useSidebarPref('mergeSingleProjects')
  return useMemo(() => (merge ? rows : [...rows]), [rows, merge])
}
