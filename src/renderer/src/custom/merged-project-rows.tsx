import React, { createContext, useContext } from 'react'
import { FolderTree, Plus, SlidersHorizontal } from 'lucide-react'
import { cn } from '@/lib/class-names'
import type { RenderRow } from '@/components/sidebar/worktree-list/listing/render-row'
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import type { ProjectGroup } from '../../../shared/project/groups/project-group-types'
import {
  isSingleHostProjectHeader,
  type GroupHeaderRow
} from '../../../shared/sidebar-list/row-types'
import type { RepoHeaderProjectActions } from '@/components/sidebar/worktree-list/rows/repo-header-project-actions'
import { RepoScanUnavailableIndicator } from '@/components/sidebar/worktree-list/rows/RepoScanUnavailableIndicator'
import { getSidebarPrefs, setSidebarPref } from './sidebar-prefs'
import { PROJECT_CHILD_EXTRA_INDENT } from './sidebar-tree-indent'
import { useSidebarCopy } from './sidebar-copy'
import { useTranslate } from '@/i18n/use-translate'
import { useRepoSshGate } from '@/lib/workspace/catalog/use-repo-ssh-gate'
import { getRepoHeaderCreateState } from '@/components/sidebar/worktree-list/rows/repo-header-create-state'
import type { Repo } from '../../../shared/repository/repo-types'

// Header icon (16px) plus its gap: seats the merged card's project mark where headers draw theirs;
// the extra child indent is taken back too, since a merged row stands for the header itself.
export const MERGED_PROJECT_INDENT_PULLBACK = 22 + PROJECT_CHILD_EXTRA_INDENT

/**
 * A project header whose only visible row is one top-level workspace. The header stays in the row
 * list (drag geometry, collapse state and keyboard order keep their indexes) but takes no space; the
 * workspace card below shows the project mark, and its context menu carries the project's actions.
 * Only repo headers exist under project grouping, so no grouping check is needed.
 */
export function mergedProjectHeaderAt(
  rows: readonly RenderRow[],
  index: number,
  enabled: boolean
): GroupHeaderRow | null {
  if (!enabled) {
    return null
  }
  const header = rows[index]
  if (
    header?.type !== 'header' ||
    !header.repo ||
    header.repeated ||
    // A host-localized copy of a project that also lives on another host keeps its header.
    header.anchorRepo ||
    (header.hostRepos && header.hostRepos.size > 1) ||
    header.count !== 1
  ) {
    return null
  }
  const item = rows[index + 1]
  if (
    item?.type !== 'item' ||
    item.repo?.id !== header.repo.id ||
    item.depth !== 0 ||
    item.lineageChildCount > 0
  ) {
    return null
  }
  const after = rows[index + 2]
  if (after?.type === 'item' && after.sectionKey === item.sectionKey) {
    return null
  }
  return header
}

/** For callers without the reactive preference (row size estimates); same answer as the renderer. */
export function isMergedProjectHeader(rows: readonly RenderRow[], index: number): boolean {
  return mergedProjectHeaderAt(rows, index, getSidebarPrefs().mergeSingleProjects) !== null
}

export function mergedProjectForItemAt(
  rows: readonly RenderRow[],
  index: number,
  enabled: boolean
): GroupHeaderRow | null {
  return index > 0 ? mergedProjectHeaderAt(rows, index - 1, enabled) : null
}

/** Hides the merged header's element: no height, no top spacer, no focus or a11y presence. */
export function hideMergedHeader(header: React.JSX.Element): React.JSX.Element {
  const props = header.props as { className?: string }
  return React.cloneElement(header as React.ReactElement<Record<string, unknown>>, {
    className: cn(props.className, 'h-0 !pt-0 overflow-hidden'),
    inert: true
  })
}

export type MergedProject = {
  header: GroupHeaderRow
  projectGroups: readonly ProjectGroup[]
  actions: RepoHeaderProjectActions
}

const MergedProjectContext = createContext<MergedProject | null>(null)

/** Marks a workspace card as standing in for its project header. */
export function MergedProjectScope({
  merged,
  children
}: {
  merged: MergedProject | undefined
  children: React.ReactNode
}): React.JSX.Element {
  return merged ? (
    <MergedProjectContext.Provider value={merged}>{children}</MergedProjectContext.Provider>
  ) : (
    <>{children}</>
  )
}

/** The hidden header's scan and WSL recovery warning, kept on the merged card. */
export function MergedProjectScanIndicator(): React.JSX.Element | null {
  const merged = useContext(MergedProjectContext)
  return merged?.header.repo ? <RepoScanUnavailableIndicator repo={merged.header.repo} /> : null
}

/** The project's actions in the merged card's context menu. */
export function MergedProjectSubMenu({
  disabled
}: {
  disabled?: boolean
}): React.JSX.Element | null {
  const merged = useContext(MergedProjectContext)
  return merged?.header.repo ? (
    <MergedProjectSubMenuBody merged={merged} repo={merged.header.repo} disabled={disabled} />
  ) : null
}

function MergedProjectSubMenuBody({
  merged,
  repo,
  disabled
}: {
  merged: MergedProject
  repo: Repo
  disabled?: boolean
}): React.JSX.Element {
  const word = useSidebarCopy()
  const t = useTranslate()
  const { header, actions } = merged
  const sshGate = useRepoSshGate(repo)
  // Same gate as the header's create button: a disconnected SSH target cannot take a new workspace.
  const createState = getRepoHeaderCreateState(
    { repo, label: header.label ?? repo.displayName, sshGate },
    t
  )
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger disabled={disabled}>
        <FolderTree className="size-3.5" />
        {word('projectActions')}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuItem
          disabled={createState?.disabled === true}
          title={createState?.disabled ? createState.tooltip : undefined}
          onSelect={() =>
            actions.onCreateForRepo(repo, {
              pinHost: isSingleHostProjectHeader(header),
              hostLocalized: header.hostId !== undefined
            })
          }
        >
          <Plus className="size-3.5" />
          {word('newWorkspace')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => actions.onOpenRepoSettings(repo.id)}>
          <SlidersHorizontal className="size-3.5" />
          {word('projectSettings')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setSidebarPref('mergeSingleProjects', false)}>
          {word('unmergeProjects')}
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
