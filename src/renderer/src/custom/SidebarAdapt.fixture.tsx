import React from 'react'
import { defineFixture } from '../component-fixtures/component-fixture'
import type { Repo } from '../../../shared/repository/repo-types'
import type { ProjectGroup } from '../../../shared/project/groups/project-group-types'
import type { GroupHeaderRow } from '../../../shared/sidebar-list/row-types'
import WorktreeCard from '@/components/sidebar/workspace-card/surface/WorktreeCard'
import { renderWorktreeSectionHeaderRow } from '@/components/sidebar/worktree-list/rows/SectionHeader'
import type { SectionHeaderRowContext } from '@/components/sidebar/worktree-list/rows/section-header-row-context'
import type { WorktreeSidebarHeaderDrag } from '@/components/sidebar/worktree-list/drag/use-header-drag'
import type { RepoHeaderProjectActions } from '@/components/sidebar/worktree-list/rows/repo-header-project-actions'
import { currentWindowKey } from '@/lib/workspace/ownership/window-ownership-identity'
import {
  makeWorktree,
  seedWorkspaces,
  type WorkspaceSeed
} from '@/components/sidebar/worktree-card-slot-fixture-seeds'
import { MERGED_PROJECT_INDENT_PULLBACK, MergedProjectScope } from './merged-project-rows'
import { MiniRail } from './MiniRail'
import { PROJECT_CHILD_EXTRA_INDENT } from './sidebar-tree-indent'
import { useAppStore } from '@/store/index'

// Sample data only: names mirror a typical multi-project setup.
const WIDTH = 326
const CHILD_INDENT = 20 + PROJECT_CHILD_EXTRA_INDENT
const now = Date.now()

const repo = (id: string, displayName: string, badgeColor: string): Repo => ({
  id,
  path: `/repo/${id}`,
  displayName,
  badgeColor,
  addedAt: 0
})
const GATEWAY = repo('repo-orca', 'api-gateway', '#e11d48')
const NOTES = repo('repo-orca', 'notes-log', '#2563eb')

const SEEDS: WorkspaceSeed[] = [
  {
    id: 'gw',
    name: 'api-gateway',
    lastActivityMinutesAgo: 600,
    agents: [
      { agentType: 'codex', state: 'working', minutesAgo: 1, toolName: 'Edit', toolInput: 'a.ts' },
      { agentType: 'claude', state: 'done', minutesAgo: 30, message: 'Ran the build' }
    ]
  },
  { id: 'notes', name: 'notes-log', agents: [], lastActivityMinutesAgo: 1 },
  { id: 'reading', name: 'reading', agents: [], lastActivityMinutesAgo: 2880 },
  {
    id: 'drafts',
    name: 'drafts',
    lastActivityMinutesAgo: 3,
    agents: [
      { agentType: 'claude', state: 'blocked', minutesAgo: 3, prompt: 'Approve the migration?' }
    ]
  },
  {
    id: 'reports',
    name: 'reports',
    lastActivityMinutesAgo: 840,
    agents: [
      { agentType: 'claude', state: 'done', minutesAgo: 840, unread: true, message: 'Summarised' }
    ]
  },
  { id: 'orca', name: 'orca', agents: [], lastActivityMinutesAgo: 0 },
  { id: 'tools', name: 'toolkit', agents: [], lastActivityMinutesAgo: 900 }
]
const worktrees = new Map(SEEDS.map((seed) => [seed.id, makeWorktree(seed, now)]))

const group = (id: string, name: string): ProjectGroup =>
  ({
    id,
    name,
    parentPath: null,
    parentGroupId: null,
    createdFrom: { kind: 'manual' },
    tabOrder: 0,
    isCollapsed: false,
    color: null,
    createdAt: 0,
    updatedAt: 0
  }) as unknown as ProjectGroup

const noop = (): void => {}
const actions = {
  getWorktreeVisibilityDefaults: () => undefined,
  onOpenRepoSettings: noop,
  onOpenWorktreeVisibility: noop,
  onCreateGroupFromRepo: noop,
  onMoveProjectToGroup: noop,
  onRemoveProjectFromGroup: noop,
  onRemoveProject: noop,
  onCreateForRepo: noop
} satisfies RepoHeaderProjectActions

const headerDrag = {
  rootProjectHeaderKeys: undefined,
  repoHeaderIndexByRepoId: new Map(),
  repoHeaderBucketByRepoId: new Map(),
  projectGroupHeaderIndexByGroupId: new Map(),
  projectGroupHeaderBucketByGroupId: new Map(),
  rootProjectHeaderCountByOccurrenceKey: new Map(),
  rootProjectHeaderSectionEndByKey: new Map(),
  repoHeaderSectionEndByRepoId: new Map(),
  projectGroupHeaderSectionEndByGroupId: new Map(),
  sidebarRepoHeaderIdsByBucket: new Map(),
  sidebarProjectGroupHeaderIdsByBucket: new Map(),
  canReorderRepoHeaders: false,
  canReorderProjectGroupHeaders: false,
  repoDrag: { state: { draggingRepoId: null } },
  projectGroupDrag: { state: { draggingGroupId: null } }
} as unknown as WorktreeSidebarHeaderDrag

const headerCtx: SectionHeaderRowContext = {
  groupBy: 'repo',
  collapsedGroups: new Set(),
  workspaceStatuses: [],
  projectGroups: [],
  highlightedRevealRowKey: null,
  dragOverStatus: null,
  pinDragOver: false,
  headerDrag,
  getCachedFolderWorkspacePathStatus: () => null,
  toggleGroupWithScrollAnchor: noop,
  projectActions: actions,
  onRenameProjectGroup: noop,
  onDeleteProjectGroup: noop,
  onCreateFolderWorkspace: noop,
  onWorkspaceStatusDragOver: noop,
  onWorkspaceStatusDragLeave: noop,
  onWorkspacePinDragOver: noop,
  onWorkspacePinDragLeave: noop,
  onWorkspaceStatusDrop: noop
}

function Header({ row }: { row: GroupHeaderRow }): React.JSX.Element {
  return (
    <div className="relative h-8">
      {renderWorktreeSectionHeaderRow({
        ctx: headerCtx,
        row,
        vItem: { index: 0, key: row.key, start: 0, end: 32, size: 32, lane: 0 },
        isActiveStickyHeader: false,
        hasStickyHost: false,
        stickyPush: null,
        hasHeaderTopSpacing: true,
        collapsibleHeaderKeys: new Set([row.key]),
        measureVirtualRowElement: noop
      })}
    </div>
  )
}

function Card({
  id,
  repoFor,
  merged,
  active = false,
  marker
}: {
  id: string
  repoFor: Repo
  merged?: GroupHeaderRow
  active?: boolean
  marker?: string
}): React.JSX.Element {
  return (
    <MergedProjectScope
      merged={merged ? { header: merged, projectGroups: [], actions } : undefined}
    >
      <WorktreeCard
        worktree={worktrees.get(id)!}
        repo={repoFor}
        isActive={active}
        hideRepoBadge={!merged}
        contentIndent={merged ? CHILD_INDENT - MERGED_PROJECT_INDENT_PULLBACK : CHILD_INDENT}
        flushSurface
        nativeDragEnabled={false}
        windowMarkerLabel={marker ?? null}
        windowMarkerOwnerKey={marker ? 'window:tab-2' : null}
      />
    </MergedProjectScope>
  )
}

const repoHeader = (r: Repo): GroupHeaderRow => ({
  type: 'header',
  key: `project:${r.displayName}`,
  label: r.displayName,
  count: 1,
  icon: { kind: 'project' },
  repo: r,
  projectGroupDepth: 0
})
const groupHeader = (id: string, name: string, count: number): GroupHeaderRow => ({
  type: 'header',
  key: `project-group:${id}`,
  label: name,
  count,
  icon: { kind: 'project' },
  projectGroup: group(id, name),
  projectGroupDepth: 0
})

function seedScreens(): void {
  const prefix = 'orca.custom.screen-presence.v2:'
  const entry = (worktreeId: string, display: number, sx: number) =>
    JSON.stringify({ worktreeId, hostId: null, display, sx, sy: 0, minimized: false })
  window.localStorage.setItem(prefix + currentWindowKey(), entry('orca', 1, 0))
  window.localStorage.setItem(`${prefix}window:tab-2`, entry('tools', 2, 3440))
}

export const list = defineFixture({
  width: WIDTH,
  setup: () => {
    seedWorkspaces(SEEDS, now)
    seedScreens()
  },
  render: () => (
    <div className="flex flex-col bg-worktree-sidebar py-1.5 text-worktree-sidebar-foreground">
      <Card id="gw" repoFor={GATEWAY} merged={repoHeader(GATEWAY)} />
      <Card id="notes" repoFor={NOTES} merged={repoHeader(NOTES)} />
      <Header row={groupHeader('writing', 'Writing', 3)} />
      <Card id="reading" repoFor={GATEWAY} />
      <Card id="drafts" repoFor={GATEWAY} />
      <Card id="reports" repoFor={GATEWAY} />
      <Header row={groupHeader('tools', '工具', 2)} />
      <Card id="orca" repoFor={GATEWAY} active />
      <Card id="tools" repoFor={GATEWAY} marker="Window 2" />
    </div>
  )
})

export const miniRail = defineFixture({
  width: 120,
  setup: () => {
    seedWorkspaces(SEEDS, now)
    seedScreens()
    useAppStore.setState({ activeWorktreeId: 'orca' })
  },
  render: () => (
    <div className="flex h-[420px] bg-background">
      <MiniRail />
    </div>
  )
})
