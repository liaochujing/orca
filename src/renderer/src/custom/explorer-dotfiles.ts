import {
  readRightPanelPrefs,
  setWorktreeDotfilesShown,
  useRightPanelPref
} from './right-panel-prefs'

/**
 * Dotfiles start hidden in each worktree; this client remembers where they were shown. Upstream's
 * per-worktree flag lives in shared UI state, so it is neither read nor written here.
 */
export function useWorktreeDotfilesShown(worktreeId: string | null): boolean {
  const shownHere = useRightPanelPref('dotfilesShown')
  return worktreeId ? shownHere.includes(worktreeId) : true
}

export function toggleWorktreeDotfiles(worktreeId: string): void {
  setWorktreeDotfilesShown(worktreeId, !readRightPanelPrefs().dotfilesShown.includes(worktreeId))
}
