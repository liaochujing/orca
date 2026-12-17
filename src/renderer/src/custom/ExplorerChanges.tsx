import React, { useMemo } from 'react'
import { ChevronRight, Code2, Copy } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { basename, dirname, joinGitFilePath } from '@/lib/path'
import { useAppStore } from '@/store/index'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { useTranslate } from '@/i18n/use-translate'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { STATUS_COLORS } from '@/lib/source-control/paths/git-path-decoration'
import { openUncommittedEntry } from '@/components/right-sidebar/source-control/listing/open-uncommitted-entry'
import { STATUS_LABELS } from '../../../shared/git/status/git-status-labels'
import type { GitStatusEntry } from '../../../shared/git/status/git-status-types'
import { useRightPanelCopy } from './right-panel-copy'
import { updateRightPanelPrefs, useRightPanelPref } from './right-panel-prefs'
import {
  copyText,
  fileOwnerOf,
  openInVsCode,
  useNodeOperationOwner,
  vsCodeAvailability
} from './right-panel-file-actions'

const MAX_ROWS = 8
const NO_ENTRIES: GitStatusEntry[] = []

/** One row per path, as the working tree shows it: a conflict first, then unstaged over staged. */
export function changedFiles(entries: readonly GitStatusEntry[]): GitStatusEntry[] {
  const rank = (entry: GitStatusEntry): number =>
    entry.conflictKind ? 0 : entry.area === 'staged' ? 2 : 1
  const byPath = new Map<string, GitStatusEntry>()
  for (const entry of entries) {
    const kept = byPath.get(entry.path)
    if (!kept || rank(entry) < rank(kept)) {
      byPath.set(entry.path, entry)
    }
  }
  return [...byPath.values()].sort((a, b) =>
    a.path.localeCompare(b.path, undefined, { numeric: true })
  )
}

function RowAction({
  label,
  onClick,
  children
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className="flex size-5 items-center justify-center rounded-sm text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          onClick={onClick}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

/** The working tree's uncommitted files above the tree, from the status the tree already colors by. */
export function ExplorerChanges({
  worktreeId,
  worktreePath
}: {
  worktreeId: string | null
  worktreePath: string | null
}): React.JSX.Element | null {
  const t = useTranslate()
  const copy = useRightPanelCopy()
  const collapsed = useRightPanelPref('changesCollapsed')
  const owner = fileOwnerOf(useNodeOperationOwner(undefined, worktreeId))
  const entries = useAppStoreEntry('gitStatusByWorktree', worktreeId) ?? NO_ENTRIES
  const files = useMemo(() => changedFiles(entries), [entries])
  if (!worktreeId || !worktreePath || files.length === 0) {
    return null
  }
  const vsCode = vsCodeAvailability(owner, worktreeId, t)
  const shown = files.slice(0, MAX_ROWS)
  return (
    <div data-explorer-changes="" className="shrink-0 border-b border-sidebar-border pb-1">
      <button
        type="button"
        className="flex h-6 w-full items-center gap-1 px-2 text-left text-[11px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        aria-expanded={!collapsed}
        onClick={() => updateRightPanelPrefs({ changesCollapsed: !collapsed })}
      >
        <ChevronRight className={cn('size-3 transition-transform', !collapsed && 'rotate-90')} />
        <span>
          {copy('sessionChanges')} · {files.length}
        </span>
      </button>
      {collapsed ? null : (
        <div role="list">
          {shown.map((entry) => {
            const absolutePath = joinGitFilePath(worktreePath, entry.path)
            const parent = dirname(entry.path)
            return (
              <div
                key={entry.path}
                role="listitem"
                className="group flex h-[22px] items-center rounded-sm pr-1 hover:bg-accent"
              >
                <button
                  type="button"
                  title={entry.path}
                  className="flex h-full min-w-0 flex-1 items-center gap-1.5 pl-3 text-left text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  onClick={() =>
                    openUncommittedEntry(useAppStore.getState(), worktreeId, worktreePath, entry, {
                      preview: true
                    })
                  }
                >
                  <span
                    className="w-3 shrink-0 text-center text-[10px] font-semibold"
                    style={{ color: STATUS_COLORS[entry.status] }}
                  >
                    {STATUS_LABELS[entry.status]}
                  </span>
                  <span
                    className="shrink-0 truncate"
                    style={{ color: STATUS_COLORS[entry.status] }}
                  >
                    {basename(entry.path)}
                  </span>
                  {parent && parent !== '.' ? (
                    <span className="min-w-0 truncate text-[11px] text-muted-foreground">
                      {parent}
                    </span>
                  ) : null}
                </button>
                <span className="hidden shrink-0 items-center gap-0.5 group-focus-within:flex group-hover:flex">
                  {vsCode.disabled || entry.status === 'deleted' ? null : (
                    <RowAction
                      label={copy('openInVsCode')}
                      onClick={() => void openInVsCode(absolutePath, owner, worktreeId)}
                    >
                      <Code2 className="size-3" />
                    </RowAction>
                  )}
                  <RowAction label={copy('copyPath')} onClick={() => void copyText(absolutePath)}>
                    <Copy className="size-3" />
                  </RowAction>
                </span>
              </div>
            )
          })}
          {files.length > MAX_ROWS ? (
            <button
              type="button"
              className="h-[22px] w-full px-3 text-left text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              onClick={() => appStoreActions.setRightSidebarTab('source-control')}
            >
              {copy('allPrefix')} {files.length} {copy('allSuffix')}
            </button>
          ) : null}
        </div>
      )}
    </div>
  )
}

/** A line under the tree while dotfiles are hidden, so they are one click away. */
export function HiddenDotfilesNotice({ onShow }: { onShow: () => void }): React.JSX.Element {
  const copy = useRightPanelCopy()
  return (
    <div className="flex h-6 shrink-0 items-center gap-1 border-t border-sidebar-border px-3 text-[11px] text-muted-foreground">
      <span>{copy('dotfilesHidden')} ·</span>
      <button
        type="button"
        className="rounded-sm text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        onClick={onShow}
      >
        {copy('show')}
      </button>
    </div>
  )
}
