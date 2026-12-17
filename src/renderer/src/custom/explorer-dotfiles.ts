import { useEffect } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { getRelativePathInsideRoot } from '@/lib/path'
import { isDotfileRelativePath } from '@/components/right-sidebar/file-explorer/tree/file-explorer-entries'
import type { PendingExplorerReveal } from '@/store/slices/editor/explorer/explorer-dir-state'
import {
  readRightPanelPrefs,
  setWorktreeDotfilesShown,
  useRightPanelPref
} from './right-panel-prefs'

function targetsDotPath(
  pending: PendingExplorerReveal | null,
  worktreeId: string | null,
  worktreePath: string | null
): boolean {
  if (!pending || !worktreeId || pending.worktreeId !== worktreeId) {
    return false
  }
  const relativePath = getRelativePathInsideRoot(pending.filePath, worktreePath)
  return Boolean(relativePath && isDotfileRelativePath(relativePath))
}

/**
 * Dotfiles start hidden in each worktree; this client remembers where they were shown. Upstream's
 * per-worktree flag lives in shared UI state, so it is neither read nor written here. An explicit
 * reveal into a dot path shows them in that same render, so the reveal sees the rows it looks for,
 * and the choice is kept afterwards.
 */
export function useWorktreeDotfilesShown(
  worktreeId: string | null,
  worktreePath: string | null
): boolean {
  const shownHere = useRightPanelPref('dotfilesShown')
  const pending = useAppStoreKey('pendingExplorerReveal')
  const shown = worktreeId ? shownHere.includes(worktreeId) : true
  const revealShows =
    !shown && pending?.flash !== false && targetsDotPath(pending, worktreeId, worktreePath)
  useEffect(() => {
    if (revealShows && worktreeId) {
      setWorktreeDotfilesShown(worktreeId, true)
    }
  }, [revealShows, worktreeId])
  return shown || revealShows
}

/**
 * The reveal request the tree acts on. The editor's follow-along reveal (`flash: false`) of a
 * hidden dot path is dropped before the reveal flow sees it, so opening `.env` keeps the default.
 */
export function useExplorerRevealRequest(
  worktreeId: string | null,
  worktreePath: string | null
): PendingExplorerReveal | null {
  const pending = useAppStoreKey('pendingExplorerReveal')
  const shownHere = useRightPanelPref('dotfilesShown')
  const droppedFollow =
    pending?.flash === false &&
    !!worktreeId &&
    !shownHere.includes(worktreeId) &&
    targetsDotPath(pending, worktreeId, worktreePath)
  useEffect(() => {
    if (droppedFollow && pending) {
      appStoreActions.clearPendingExplorerReveal(pending)
    }
  }, [droppedFollow, pending])
  return droppedFollow ? null : pending
}

export function toggleWorktreeDotfiles(worktreeId: string): void {
  setWorktreeDotfilesShown(worktreeId, !readRightPanelPrefs().dotfilesShown.includes(worktreeId))
}
