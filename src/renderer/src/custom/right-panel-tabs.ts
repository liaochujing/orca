import { useMemo } from 'react'
import { useAppStore } from '@/store/index'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import { selectRightSidebarOwnerWorktreeId } from '@/lib/workspace/creation/worktree-creation-surface'
import type { ActivityBarItem } from '@/components/right-sidebar/activity-bar/activity-bar-buttons'
import type { TopActivityBarLayout } from '@/components/right-sidebar/activity-bar/activity-bar-overflow'
import type { GitStatusEntry } from '../../../shared/git/status/git-status-types'
import type { ActiveRightSidebarTab } from '../../../shared/ui-chrome/ui-chrome-types'
import { useRightPanelCopy, type RightPanelWord } from './right-panel-copy'

const STRIP_TAB_IDS: readonly ActiveRightSidebarTab[] = ['explorer', 'source-control']
const NO_COMPACT = new Set<ActiveRightSidebarTab>()

/** One row per changed path: a path staged and also edited counts once, as Source Control lists it. */
/** Tracked edits only: a tree full of untracked build output would otherwise read as 1000 changes. */
export function countChangedPaths(entries: readonly GitStatusEntry[] | undefined): number {
  if (!entries?.length) {
    return 0
  }
  return new Set(entries.filter((e) => e.status !== 'untracked').map((e) => e.path)).size
}

/**
 * The top strip keeps two titled tabs, Files and Changes (with its uncommitted count); every other
 * panel, the open one included, lives under More. A bot's page and the side bar keep upstream.
 */
export function useRightPanelTopLayout(
  upstream: TopActivityBarLayout<ActivityBarItem>,
  items: readonly ActivityBarItem[],
  enabled: boolean
): TopActivityBarLayout<ActivityBarItem> {
  const copy = useRightPanelCopy()
  const ownerWorktreeId = useAppStore(selectRightSidebarOwnerWorktreeId)
  const changed = useAppStoreEntry(
    'gitStatusByWorktree',
    enabled ? (ownerWorktreeId ?? null) : null,
    countChangedPaths
  )
  return useMemo(
    () => (enabled ? buildRightPanelTopLayout(items, changed, copy) : upstream),
    [changed, copy, enabled, items, upstream]
  )
}

export function buildRightPanelTopLayout(
  items: readonly ActivityBarItem[],
  changed: number,
  copy: (key: RightPanelWord) => string
): TopActivityBarLayout<ActivityBarItem> {
  const visibleItems = STRIP_TAB_IDS.flatMap((id) => {
    const item = items.find((entry) => entry.id === id)
    if (!item) {
      return []
    }
    const isChanges = id === 'source-control'
    return [
      {
        ...item,
        title: copy(isChanges ? 'changes' : 'files'),
        labeledTab: true,
        ...(isChanges && changed > 0
          ? { count: changed, countLabel: `${changed} ${copy('changesCount')}` }
          : {})
      }
    ]
  })
  return {
    visibleItems,
    overflowItems: items.filter((item) => !STRIP_TAB_IDS.includes(item.id)),
    compactIds: NO_COMPACT,
    // Files then Changes, always: dragging them would rewrite a saved order the strip ignores.
    fixedOrder: true
  }
}
