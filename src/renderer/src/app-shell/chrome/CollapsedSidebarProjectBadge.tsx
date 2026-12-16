import { useDeskCopy } from '@/custom/desktop-copy'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { showWorkspaceListThen } from '@/components/app-rail/app-rail-navigation'
import { keepPaneFocusPressProps } from '@/lib/overlay-interaction/focus-keeping-press'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store/index'
import { findFolderWorkspaceRecord } from '@/store/folder-workspaces/folder-workspace-record-index'
import { getIndexedRepoMap } from '@/store/repos/repository-catalog-index'
import { useShallow } from '@/store/shallow'
import type { AppState } from '@/store/types'
import { useAppStoreFieldsWhen } from '@/store/use-app-store-keys'
import {
  getActiveSidebarWorkspaceId,
  normalizeWorkspaceSessionKeyToWorkspaceId,
  parseWorkspaceKey
} from '../../../../shared/workspace/identity/workspace-scope'
import { getRepoIdFromWorktreeId } from '../../../../shared/worktree/id'

const FALLBACK_PROJECT_COLORS = [
  '#2563eb',
  '#059669',
  '#7c3aed',
  '#d97706',
  '#e11d48',
  '#0891b2',
  '#ea580c',
  '#4f46e5'
] as const

const BADGE_STORE_KEYS = [
  'activeWorktreeId',
  'activeWorkspaceKey',
  'folderWorkspaces',
  'projectGroups',
  'repos',
  'worktreesByRepo'
] as const

type ProjectBadgeInfo = {
  groupName: string | null
  projectName: string
  subLabel: string | null
  accentColor: string
  detailPath: string | null
}

function stableProjectColor(seed: string): string {
  let hash = 0
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) | 0
  }
  return FALLBACK_PROJECT_COLORS[Math.abs(hash) % FALLBACK_PROJECT_COLORS.length]!
}

function pathBasename(rawPath: string): string {
  const trimmed = rawPath.replace(/[\\/]+$/, '')
  const sep = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  return sep !== -1 ? trimmed.slice(sep + 1) : trimmed
}

export function selectActiveProjectBadgeInfo(
  state: Pick<AppState, (typeof BADGE_STORE_KEYS)[number]>
): ProjectBadgeInfo | null {
  const rawActiveId =
    getActiveSidebarWorkspaceId(state.activeWorkspaceKey, state.activeWorktreeId) ??
    state.activeWorktreeId ??
    state.activeWorkspaceKey
  if (!rawActiveId) {
    return null
  }
  const normalizedId = normalizeWorkspaceSessionKeyToWorkspaceId(rawActiveId)
  const parsedScope = parseWorkspaceKey(normalizedId)

  if (parsedScope?.type === 'folder') {
    const folderId = parsedScope.folderWorkspaceId
    const folder =
      findFolderWorkspaceRecord(selectFolderWorkspaces(state), folderId) ??
      selectFolderWorkspaces(state).find((candidate) => candidate.id === folderId)
    if (!folder) {
      return null
    }
    const group = state.projectGroups.find((candidate) => candidate.id === folder.projectGroupId)
    const projectName = folder.name.trim() || pathBasename(folder.folderPath)
    const groupName = group && group.name.trim() && group.name !== projectName ? group.name : null
    return {
      groupName,
      projectName,
      subLabel: null,
      accentColor: group?.color || stableProjectColor(groupName ?? projectName),
      detailPath: folder.folderPath || null
    }
  }

  // Fallback for bare folder workspace ids (without `folder:` prefix).
  const bareFolder =
    findFolderWorkspaceRecord(selectFolderWorkspaces(state), normalizedId) ??
    selectFolderWorkspaces(state).find((candidate) => candidate.id === normalizedId)
  if (bareFolder) {
    const group = state.projectGroups.find(
      (candidate) => candidate.id === bareFolder.projectGroupId
    )
    const projectName = bareFolder.name.trim() || pathBasename(bareFolder.folderPath)
    const groupName = group && group.name.trim() && group.name !== projectName ? group.name : null
    return {
      groupName,
      projectName,
      subLabel: null,
      accentColor: group?.color || stableProjectColor(groupName ?? projectName),
      detailPath: bareFolder.folderPath || null
    }
  }

  // Git repo / worktree workspace (fast O(1) lookup by repo prefix, with normalized fallback for remote/bare IDs).
  const candidateRepoId = getRepoIdFromWorktreeId(normalizedId)
  let worktree = candidateRepoId
    ? selectWorktreesByRepo(state)[candidateRepoId]?.find(
        (row) => normalizeWorkspaceSessionKeyToWorkspaceId(row.id) === normalizedId
      )
    : undefined
  if (!worktree) {
    for (const rows of Object.values(selectWorktreesByRepo(state))) {
      const found = rows.find(
        (row) =>
          row.id === normalizedId ||
          row.id === rawActiveId ||
          normalizeWorkspaceSessionKeyToWorkspaceId(row.id) === normalizedId
      )
      if (found) {
        worktree = found
        break
      }
    }
  }

  if (worktree) {
    const repo = getIndexedRepoMap(state.repos).get(worktree.repoId)
    const projectName =
      repo?.displayName?.trim() || worktree.displayName?.trim() || pathBasename(worktree.path)
    const group = repo?.projectGroupId
      ? state.projectGroups.find((candidate) => candidate.id === repo.projectGroupId)
      : undefined
    const groupName = group && group.name.trim() && group.name !== projectName ? group.name : null
    const rawBranch = worktree.displayName?.trim() || worktree.branch?.trim() || ''
    const subLabel =
      rawBranch && rawBranch !== projectName && !worktree.isMainWorktree ? rawBranch : null
    return {
      groupName,
      projectName,
      subLabel,
      accentColor: repo?.badgeColor || group?.color || stableProjectColor(projectName),
      detailPath: worktree.path || null
    }
  }

  // Fallback for early hydration before catalog rows land.
  const sepIndex = normalizedId.indexOf('::')
  if (sepIndex !== -1) {
    const fallbackPath = normalizedId.slice(sepIndex + 2)
    const base = pathBasename(fallbackPath)
    if (base) {
      return {
        groupName: null,
        projectName: base,
        subLabel: null,
        accentColor: stableProjectColor(base),
        detailPath: fallbackPath
      }
    }
  }
  return null
}

/** Compact project context pill shown in the top-left titlebar whenever the left sidebar is hidden. */
export function CollapsedSidebarProjectBadge({
  visible
}: {
  visible: boolean
}): React.JSX.Element | null {
  const word = useDeskCopy()
  const info = useAppStoreFieldsWhen(
    visible,
    BADGE_STORE_KEYS,
    useShallow(selectActiveProjectBadgeInfo),
    null
  )

  if (!visible || !info) {
    return null
  }

  const fullTitle = [
    info.groupName ? `${info.groupName} / ${info.projectName}` : info.projectName,
    info.subLabel ? `(${info.subLabel})` : null
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className="ml-1 mr-1.5 flex shrink-0 items-center gap-1.5"
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
    >
      <span className="h-3.5 w-px shrink-0 bg-border/90" aria-hidden />
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            data-collapsed-project-badge=""
            onClick={() => {
              if (
                !showWorkspaceListThen({
                  getState: useAppStore.getState,
                  setState: useAppStore.setState
                })
              ) {
                appStoreActions.toggleSidebar()
              }
            }}
            {...keepPaneFocusPressProps}
            aria-label={`${word('project')} · ${fullTitle} · ${word('sidebar')}`}
            className="group/proj inline-flex h-[22px] max-w-[210px] cursor-pointer items-center gap-1.5 rounded-md border px-2 text-2xs leading-none transition-[filter,border-color] hover:brightness-[0.96] dark:hover:brightness-115 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            style={
              {
                '--project-badge-accent': info.accentColor,
                backgroundColor:
                  'color-mix(in srgb, var(--project-badge-accent) 9%, var(--background))',
                borderColor:
                  'color-mix(in srgb, var(--project-badge-accent) 30%, var(--sidebar-border))'
              } as React.CSSProperties
            }
          >
            <span
              className="size-[7px] shrink-0 rounded-full"
              style={{
                backgroundColor: 'var(--project-badge-accent)',
                boxShadow:
                  '0 0 0 2px color-mix(in srgb, var(--project-badge-accent) 22%, transparent)'
              }}
              aria-hidden
            />
            <span className="flex min-w-0 items-center gap-1 overflow-hidden">
              {info.groupName ? (
                <>
                  <span className="max-w-[78px] shrink-0 truncate font-normal text-muted-foreground">
                    {info.groupName}
                  </span>
                  <span className="shrink-0 text-muted-foreground/50">/</span>
                </>
              ) : null}
              <span className="min-w-0 truncate font-semibold text-foreground">
                {info.projectName}
              </span>
              {info.subLabel ? (
                <span className="max-w-[68px] shrink-0 truncate font-normal text-muted-foreground">
                  · {info.subLabel}
                </span>
              ) : null}
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="start" sideOffset={6} className="max-w-[340px]">
          <div className="flex flex-col gap-0.5">
            <span className="font-medium">{fullTitle}</span>
            {info.detailPath ? (
              <span className="truncate font-mono text-3xs opacity-75">{info.detailPath}</span>
            ) : null}
            <span className="text-3xs opacity-60">{word('sidebar')}</span>
          </div>
        </TooltipContent>
      </Tooltip>
    </div>
  )
}
