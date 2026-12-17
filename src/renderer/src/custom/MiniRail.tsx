import React, { useEffect, useState } from 'react'
import { PanelLeftOpen } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { selectSidebarFilterState } from '@/components/sidebar/worktree-list/controls/sidebar-filter-actions'
import { appStoreActions } from '@/store/actions'
import { RepoMark, RepoMarkView } from '@/components/repo/RepoMark'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { computeUnmountedSidebarRows } from '@/components/sidebar/worktree-list/listing/visible-worktrees'
import { selectWorktreeActivityStatus } from '@/components/sidebar/workspace-card/activity/use-worktree-activity-status'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { subscribeWindowOwnershipSnapshot } from '@/lib/workspace/ownership/window-ownership-client'
import type { Repo } from '../../../shared/repository/repo-types'
import type { ExecutionHostId } from '../../../shared/execution-host/execution-host'
import type { HostSectionRow } from '../../../shared/sidebar-list/hosts/host-section-rows'
import type { WorktreeStatus } from '../../../shared/worktree/row-display/worktree-status-rollup'
import { getFolderWorkspaceWorktree } from '../../../shared/folder-workspaces/folder-workspace-worktree'
import { focusScreenWindow, useWorkspaceScreens } from './screen-presence'
import { useSidebarPref } from './sidebar-prefs'
import { useSidebarCopy, type SidebarWord } from './sidebar-copy'

type MiniItem =
  | {
      kind: 'workspace'
      key: string
      id: string
      hostId?: ExecutionHostId
      name: string
      project: string
      repo?: Repo
    }
  | { kind: 'gap'; key: string }

function buildItems(rows: readonly HostSectionRow[]): MiniItem[] {
  const items: MiniItem[] = []
  let project = ''
  for (const row of rows) {
    if (row.type === 'header' || row.type === 'host-header') {
      project = row.type === 'header' ? (row.label ?? row.repo?.displayName ?? '') : project
      if (items.length > 0 && items.at(-1)?.kind !== 'gap') {
        items.push({ kind: 'gap', key: `gap:${items.length}` })
      }
    } else if (row.type === 'item') {
      items.push({
        kind: 'workspace',
        key: row.rowKey,
        id: row.worktree.id,
        hostId: row.worktree.hostId,
        name: row.worktree.displayName,
        project: row.repo?.displayName ?? project,
        repo: row.repo
      })
    } else if (row.type === 'folder-workspace') {
      const worktree = getFolderWorkspaceWorktree(row.folderWorkspace)
      items.push({
        kind: 'workspace',
        key: row.key,
        id: worktree.id,
        hostId: worktree.hostId,
        name: row.folderWorkspace.name,
        project: row.projectGroup.name
      })
    }
  }
  return items.at(-1)?.kind === 'gap' ? items.slice(0, -1) : items
}

const signature = (items: readonly MiniItem[]): string =>
  items
    .map((item) => (item.kind === 'gap' ? '|' : `${item.key}:${item.name}:${item.project}`))
    .join(',')

// What shapes the list: catalog, grouping, order and filters, not agent status or terminal output.
const structure = (s: AppState): readonly unknown[] => [
  selectSidebarFilterState(s),
  s.repos,
  s.worktreesByRepo,
  s.folderWorkspaces,
  s.projectGroups,
  s.collapsedGroups,
  s.groupBy,
  s.sortBy,
  s.projectOrderBy,
  s.workspaceHostOrder,
  s.settings
]

// Rows are rebuilt from the sidebar's own plan, throttled, only while the rail is mounted.
function useMiniItems(): MiniItem[] {
  const [items, setItems] = useState(() => buildItems(computeUnmountedSidebarRows()))
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const rebuild = (): void => {
      timer ??= setTimeout(() => {
        timer = undefined
        const next = buildItems(computeUnmountedSidebarRows())
        setItems((prev) => (signature(prev) === signature(next) ? prev : next))
      }, 300)
    }
    const unsubscribe = useAppStore.subscribe((state, previous) => {
      const next = structure(state)
      const before = structure(previous)
      if (next.every((value, index) => value === before[index])) {
        return
      }
      rebuild()
    })
    // A secondary window's rows follow its claims, which change without touching the store.
    const unsubscribeOwnership = subscribeWindowOwnershipSnapshot(rebuild)
    return () => {
      unsubscribe()
      unsubscribeOwnership()
      clearTimeout(timer)
    }
  }, [])
  return items
}

function statusDot(status: WorktreeStatus): { tone: string; word: SidebarWord } | null {
  switch (status) {
    case 'permission':
      return { tone: 'bg-amber-500', word: 'needsYou' }
    case 'failed':
      return { tone: 'bg-red-500', word: 'failed' }
    case 'working':
    case 'monitoring':
      return { tone: 'bg-blue-500', word: 'working' }
    case 'done':
      return { tone: 'bg-emerald-500', word: 'done' }
    default:
      return null
  }
}

const initials = (name: string): string =>
  Array.from(name.replace(/[-_.\s]/g, ''))
    .slice(0, 2)
    .join('')

function MiniWorkspace({
  item
}: {
  item: Extract<MiniItem, { kind: 'workspace' }>
}): React.JSX.Element {
  const word = useSidebarCopy()
  const status = useAppStore((s) => selectWorktreeActivityStatus(s, item.id, item.hostId))
  const active = useAppStore(
    (s) =>
      s.activeWorktreeId === item.id &&
      (!item.hostId ||
        !s.activeWorkspaceExecutionHostId ||
        s.activeWorkspaceExecutionHostId === item.hostId)
  )
  const elsewhere = useWorkspaceScreens(item.id, item.hostId).find((screen) => !screen.here)
  const dot = statusDot(status)
  const label = [
    item.project && item.project !== item.name ? `${item.project} / ${item.name}` : item.name,
    dot ? word(dot.word) : null,
    elsewhere ? `${word('shownOn')} ${word('screen')}${elsewhere.screen ?? '?'}` : null
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-current={active ? 'page' : undefined}
          data-mini-rail-workspace={item.id}
          className={cn(
            'relative flex size-8 shrink-0 items-center justify-center rounded-md transition-colors',
            active
              ? 'bg-worktree-sidebar-accent ring-1 ring-worktree-sidebar-ring/40'
              : 'hover:bg-worktree-sidebar-accent/70'
          )}
          onClick={() =>
            activateAndRevealWorkspace(item.id, {
              navigationIntent: 'user-open',
              ...(item.hostId ? { executionHostId: item.hostId } : {})
            })
          }
          onDoubleClick={() => (elsewhere ? focusScreenWindow(elsewhere) : undefined)}
        >
          {item.repo ? (
            <RepoMark repo={item.repo} className="size-5 text-[10px]" />
          ) : (
            <RepoMarkView
              appearance={{
                icon: { type: 'letters', text: initials(item.name) },
                color: '#737373'
              }}
              className="size-5 text-[10px]"
            />
          )}
          {dot ? (
            <span
              aria-hidden
              className={cn(
                'absolute right-0.5 top-0.5 size-2 rounded-full ring-2 ring-worktree-sidebar',
                dot.tone,
                dot.word === 'working' && 'motion-safe:animate-pulse'
              )}
            />
          ) : null}
          {elsewhere ? (
            <span
              aria-hidden
              className="absolute bottom-0 left-0 rounded-[3px] bg-background px-0.5 text-[9px] leading-[11px] text-muted-foreground ring-1 ring-worktree-sidebar-border tabular-nums"
            >
              {elsewhere.screen ?? '?'}
            </span>
          ) : null}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

function MiniRailList(): React.JSX.Element {
  const word = useSidebarCopy()
  const items = useMiniItems()
  return (
    <nav
      aria-label={word('miniRail')}
      data-mini-rail=""
      className="flex w-11 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-worktree-sidebar-border bg-worktree-sidebar pt-(--app-header-height) pb-2"
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={word('expandSidebar')}
            className="mb-1 mt-1 flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-worktree-sidebar-accent/70 hover:text-foreground"
            onClick={() => appStoreActions.setSidebarOpen(true)}
          >
            <PanelLeftOpen className="size-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={6}>
          {word('expandSidebar')}
        </TooltipContent>
      </Tooltip>
      {items.map((item) =>
        item.kind === 'gap' ? (
          <span
            key={item.key}
            aria-hidden
            className="my-0.5 h-px w-5 shrink-0 bg-worktree-sidebar-border"
          />
        ) : (
          <MiniWorkspace key={item.key} item={item} />
        )
      )}
    </nav>
  )
}

/** Custom: the collapsed workspace list as a 44px column of project marks with agent status dots. */
export function MiniRail(): React.JSX.Element | null {
  const enabled = useSidebarPref('miniRail')
  // Why: own provider, so the rail also renders where App's is absent (upstream left-column tests).
  return enabled ? (
    <TooltipProvider>
      <MiniRailList />
    </TooltipProvider>
  ) : null
}
