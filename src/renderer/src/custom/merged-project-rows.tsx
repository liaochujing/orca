import React from 'react'
import { cn } from '@/lib/class-names'
import type { RenderRow } from '@/components/sidebar/worktree-list/listing/render-row'
import type { ProjectGroup } from '../../../shared/project/groups/project-group-types'
import {
  isSingleHostProjectHeader,
  type GroupHeaderRow,
  type WorktreeGroupBy
} from '../../../shared/sidebar-list/row-types'
import {
  RepoHeaderRepoButtons,
  type RepoHeaderProjectActions
} from '@/components/sidebar/worktree-list/rows/repo-header-project-actions'

// Header icon (16px) plus its gap: seats the merged card's project mark where headers draw theirs.
export const MERGED_PROJECT_INDENT_PULLBACK = 22

/**
 * A project header whose only visible row is one top-level workspace. The header stays in the row
 * list (drag geometry, collapse state and keyboard order keep their indexes) and only stops painting;
 * the workspace card below it shows the project mark and the project's actions instead.
 */
export function mergedProjectHeaderAt(
  rows: readonly RenderRow[],
  index: number,
  groupBy: WorktreeGroupBy,
  enabled: boolean
): GroupHeaderRow | null {
  if (!enabled || groupBy !== 'repo') {
    return null
  }
  const header = rows[index]
  if (header?.type !== 'header' || !header.repo || header.repeated || header.count !== 1) {
    return null
  }
  if (header.hostRepos && header.hostRepos.size > 1) {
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

export function mergedProjectForItemAt(
  rows: readonly RenderRow[],
  index: number,
  groupBy: WorktreeGroupBy,
  enabled: boolean
): GroupHeaderRow | null {
  return index > 0 ? mergedProjectHeaderAt(rows, index - 1, groupBy, enabled) : null
}

/**
 * The merged project's header keeps its virtual row, so drag geometry (its data attributes and section
 * end), collapse state and indexes stay intact; it just takes no height and leaves focus and a11y.
 */
export function hideMergedHeader(header: React.JSX.Element): React.JSX.Element {
  const props = header.props as { className?: string }
  return React.cloneElement(header as React.ReactElement<Record<string, unknown>>, {
    className: cn(props.className, 'h-0 overflow-hidden'),
    inert: true
  })
}

export type MergedProject = {
  header: GroupHeaderRow
  projectGroups: readonly ProjectGroup[]
  actions: RepoHeaderProjectActions
}

/** The hidden header's create and menu buttons, shown over the merged card's right edge on hover. */
export function MergedProjectActions({
  merged
}: {
  merged: MergedProject
}): React.JSX.Element | null {
  const { header } = merged
  if (!header.repo) {
    return null
  }
  return (
    <div
      data-repo-header-actions=""
      className="absolute right-2 top-1/2 z-10 flex -translate-y-1/2 items-center gap-0.5 rounded-md bg-worktree-sidebar pl-1 opacity-0 transition-opacity pointer-events-none group-hover/merged:pointer-events-auto group-hover/merged:opacity-100 has-[:focus-visible]:pointer-events-auto has-[:focus-visible]:opacity-100 has-[button[aria-expanded=true]]:pointer-events-auto has-[button[aria-expanded=true]]:opacity-100"
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <RepoHeaderRepoButtons
        repo={header.repo}
        hostRepos={header.hostRepos}
        label={header.label ?? header.repo.displayName}
        pinHost={isSingleHostProjectHeader(header)}
        hostLocalized={header.hostId !== undefined}
        projectGroups={merged.projectGroups}
        actions={merged.actions}
      />
    </div>
  )
}
