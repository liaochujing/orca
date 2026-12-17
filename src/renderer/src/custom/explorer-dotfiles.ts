import { useEffect } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { getRelativePathInsideRoot } from '@/lib/path'
import { isDotfileRelativePath } from '@/components/right-sidebar/file-explorer/tree/file-explorer-entries'
import {
  readRightPanelPrefs,
  setWorktreeDotfilesShown,
  useRightPanelPref
} from './right-panel-prefs'

/**
 * Dotfiles start hidden in each worktree; this client remembers where they were shown. Upstream's
 * per-worktree flag lives in shared UI state, so it is neither read nor written here.
 */
export function useWorktreeDotfilesShown(
  worktreeId: string | null,
  worktreePath: string | null
): boolean {
  const shownHere = useRightPanelPref('dotfilesShown')
  const shown = worktreeId ? shownHere.includes(worktreeId) : true
  useDotfileRevealGate(worktreeId, worktreePath, shown)
  return shown
}

export function toggleWorktreeDotfiles(worktreeId: string): void {
  setWorktreeDotfilesShown(worktreeId, !readRightPanelPrefs().dotfilesShown.includes(worktreeId))
}

/**
 * A reveal of a hidden dotfile path would wait forever for a row that is filtered out. An explicit
 * reveal shows this worktree's dotfiles first; the editor's follow-along reveal (`flash: false`)
 * is dropped instead, so opening `.env` in the editor does not undo the default.
 */
function useDotfileRevealGate(
  worktreeId: string | null,
  worktreePath: string | null,
  dotfilesShown: boolean
): void {
  const pending = useAppStoreKey('pendingExplorerReveal')
  useEffect(() => {
    if (dotfilesShown || !pending || !worktreeId || !worktreePath) {
      return
    }
    if (pending.worktreeId !== worktreeId) {
      return
    }
    const relativePath = getRelativePathInsideRoot(pending.filePath, worktreePath)
    if (!relativePath || !isDotfileRelativePath(relativePath)) {
      return
    }
    if (pending.flash === false) {
      appStoreActions.clearPendingExplorerReveal(pending)
    } else {
      setWorktreeDotfilesShown(worktreeId, true)
    }
  }, [dotfilesShown, pending, worktreeId, worktreePath])
}
