import React, { useEffect, useSyncExternalStore } from 'react'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { currentWindowKey } from '@/lib/workspace/ownership/window-ownership-identity'
import { focusWindowByKey } from '@/lib/workspace/ownership/window-ownership-client'
import { deskWindows, type DeskWindow } from './desk-requests'
import { useSidebarCopy } from './sidebar-copy'

// Each window of this client publishes what it shows; `storage` events carry it to the others, so the
// sidebar badges update without polling. localStorage is per computer, matching the overview's scope.
const KEY = 'orca.custom.screen-presence.v1'

type Presence = {
  worktreeId: string
  hostId: string | null
  display: number
  sx: number
  sy: number
  minimized: boolean
}

type PresenceMap = Record<string, Presence>

let cache: PresenceMap | null = null
const listeners = new Set<() => void>()
let listening = false

function read(): PresenceMap {
  if (cache) {
    return cache
  }
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '{}')
    cache = parsed && typeof parsed === 'object' ? (parsed as PresenceMap) : {}
  } catch {
    cache = {}
  }
  return cache
}

function write(next: PresenceMap): void {
  cache = next
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Storage unavailable: badges simply stay local to this window.
  }
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  if (!listening) {
    listening = true
    window.addEventListener('storage', (event) => {
      if (event.key === KEY) {
        cache = null
        for (const each of listeners) {
          each()
        }
      }
    })
  }
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function usePresence(): PresenceMap {
  return useSyncExternalStore(subscribe, read, read)
}

async function publish(worktreeId: string | null, hostId: string | null): Promise<void> {
  const windows = await deskWindows().catch((): DeskWindow[] => [])
  const self = currentWindowKey()
  const own = windows.find((win) => win.key === self)
  if (!own) {
    return
  }
  const live = new Set(windows.map((win) => win.key))
  const next: PresenceMap = {}
  for (const [key, value] of Object.entries(read())) {
    if (key !== self && live.has(key)) {
      next[key] = value
    }
  }
  if (worktreeId) {
    next[self] = {
      worktreeId,
      hostId,
      display: own.display,
      sx: own.screen.x,
      sy: own.screen.y,
      minimized: own.minimized === true
    }
  }
  write(next)
}

/** Mounted once per window: keeps this window's entry current. */
export function ScreenPresencePublisher(): null {
  const worktreeId = useAppStore((s) => s.activeWorktreeId)
  const hostId = useAppStore((s) => s.activeWorkspaceExecutionHostId ?? null)
  useEffect(() => {
    if (!window.api?.ownership?.deskWindows) {
      return
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = (): void => {
      clearTimeout(timer)
      timer = setTimeout(() => void publish(worktreeId, hostId), 400)
    }
    const leave = (): void => {
      const rest = { ...read() }
      delete rest[currentWindowKey()]
      write(rest)
    }
    schedule()
    window.addEventListener('focus', schedule)
    window.addEventListener('blur', schedule)
    window.addEventListener('resize', schedule)
    document.addEventListener('visibilitychange', schedule)
    window.addEventListener('pagehide', leave)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', schedule)
      window.removeEventListener('blur', schedule)
      window.removeEventListener('resize', schedule)
      document.removeEventListener('visibilitychange', schedule)
      window.removeEventListener('pagehide', leave)
    }
  }, [worktreeId, hostId])
  return null
}

function screenNumbers(entries: Presence[]): Map<number, number> {
  const displays = [...new Map(entries.map((e) => [e.display, e])).values()].sort(
    (a, b) => a.sx - b.sx || a.sy - b.sy
  )
  return new Map(displays.map((entry, index) => [entry.display, index + 1]))
}

export type WorkspaceScreen = { key: string; screen: number | null; here: boolean }

/** Windows of this client showing a workspace, once more than one is open; numbered like Layouts. */
export function useWorkspaceScreens(
  worktreeId: string,
  hostId: string | null | undefined
): WorkspaceScreen[] {
  const presence = usePresence()
  const entries = Object.entries(presence).filter(([, entry]) => !entry.minimized)
  if (entries.length < 2) {
    return []
  }
  const numbers = screenNumbers(entries.map(([, entry]) => entry))
  const self = currentWindowKey()
  return entries
    .filter(
      ([, entry]) =>
        entry.worktreeId === worktreeId && (!entry.hostId || !hostId || entry.hostId === hostId)
    )
    .slice(0, 2)
    .map(([key, entry]) => ({
      key,
      screen: numbers.get(entry.display) ?? null,
      here: key === self
    }))
}

export function focusScreenWindow(screen: WorkspaceScreen): void {
  if (!screen.here) {
    void focusWindowByKey(screen.key)
  }
}

/** Where this client shows a workspace: a Screen N chip per window, blue for this one. */
export function WorkspaceScreenBadge({
  worktreeId,
  hostId
}: {
  worktreeId: string
  hostId: string | null | undefined
}): React.JSX.Element | null {
  const word = useSidebarCopy()
  const shown = useWorkspaceScreens(worktreeId, hostId)
  if (shown.length === 0) {
    return null
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5">
      {shown.map((entry) => {
        const label = `${word('screen')}${entry.screen ?? '?'}`
        return (
          <Tooltip key={entry.key}>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-workspace-screen-badge={entry.here ? 'current' : 'other'}
                className={cn(
                  'h-4 rounded-[4px] border px-1 text-[10.5px] font-medium leading-none tabular-nums',
                  entry.here
                    ? 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                    : 'border-worktree-sidebar-border bg-background/60 text-muted-foreground hover:text-foreground'
                )}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation()
                  focusScreenWindow(entry)
                }}
              >
                {label}
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={6}>
              {`${word('shownOn')} ${label} · ${word(entry.here ? 'thisWindow' : 'otherWindow')}`}
            </TooltipContent>
          </Tooltip>
        )
      })}
    </span>
  )
}
