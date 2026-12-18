// Custom fork (BUG-3): the tabs slice says which workspaces it just reloaded from a session read, so
// tab-selection-memory.ts can put their groups back on the remembered tabs. No imports: the store
// calls this, and the memory module reads the store.
type Listener = (worktreeIds: readonly string[] | null) => void

const listeners = new Set<Listener>()

/** `null`: every workspace was reloaded (a full session hydration). */
export function noteTabsHydrated(worktreeIds?: readonly string[]): void {
  for (const listener of listeners) {
    listener(worktreeIds ?? null)
  }
}

export function onTabsHydrated(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
