import { desktopCopy, useDeskCopy } from '@/custom/desktop-copy'
import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { Button } from '@/components/ui/button'
import { requestDeskPanel } from './DeskPanel'
import { readOrigin } from './return-point'
import {
  allViews,
  currentLocation,
  samePlace,
  visitDeskLocation,
  type WindowView
} from './desk-navigation'
import type { DeskTask, DeskLocation } from '../../../shared/window-ownership/desktop-tools'

export function useViews() {
  const [views, setViews] = useState<WindowView[]>()
  const [error, setError] = useState(false)
  useEffect(() => {
    let dead = false
    const timer = setTimeout(
      () => {
        void allViews()
          .then((result) => {
            if (!dead) {
              setViews(result)
              setError(result.some((row) => !row.view))
            }
          })
          .catch(() => {
            if (!dead) {
              setViews([])
              setError(true)
            }
          })
      },
      views ? 3000 : 0
    )
    return () => {
      dead = true
      clearTimeout(timer)
    }
  }, [views])
  return { views, error }
}

function waiting(tasks: DeskTask[]) {
  return tasks.filter((t) => t.bucket === 'attention').sort((a, b) => a.since - b.since)
}
type QueueAction = DeskLocation | 'next' | 'back'
function TaskList({ pick }: { pick: (loc: QueueAction) => void }) {
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (
        !e.ctrlKey ||
        !e.shiftKey ||
        e.altKey ||
        e.metaKey ||
        e.isComposing ||
        e.repeat ||
        !['F9', 'F10'].includes(e.key)
      ) {
        return
      }
      e.preventDefault()
      e.stopImmediatePropagation()
      pick(e.key === 'F9' ? 'next' : 'back')
    }
    window.addEventListener('keydown', handle, true)
    return () => window.removeEventListener('keydown', handle, true)
  }, [pick])
  const word = useDeskCopy()
  const { views, error } = useViews()
  const tasks = views?.flatMap((row) => row.view?.tasks ?? []) ?? []
  const [bucket, setBucket] = useState<DeskTask['bucket']>('attention')
  const rows =
    bucket === 'attention'
      ? waiting(tasks)
      : tasks.filter((t) => t.bucket === bucket).sort((a, b) => b.since - a.since)
  return (
    <>
      <div className="flex flex-wrap gap-1">
        {(['attention', 'working', 'done', 'idle'] as const).map((k) => (
          <Button
            key={k}
            size="sm"
            variant={k === bucket ? 'secondary' : 'ghost'}
            aria-pressed={bucket === k}
            onClick={() => setBucket(k)}
          >
            {word(k)} {tasks.filter((t) => t.bucket === k).length}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          {word('nextTask')} <ShortcutKeyCombo size="compact" keys={['Ctrl', 'Shift', 'F9']} />
        </span>
        <span className="flex items-center gap-1">
          {word('back')} <ShortcutKeyCombo size="compact" keys={['Ctrl', 'Shift', 'F10']} />
        </span>
      </div>
      {error && <div className="text-sm text-destructive">{word('loadingError')}</div>}
      <div className="max-h-80 overflow-y-auto scrollbar-sleek">
        {rows.map(({ location, project, agent, detail }, i) => (
          <Button
            key={JSON.stringify([location.key, location.tabId, location.leafId])}
            variant="ghost"
            className="h-auto w-full flex-col items-start text-left"
            onClick={() => pick(location)}
          >
            <span className="w-full truncate font-medium">
              {i + 1}. {location.title}
            </span>
            <span className="w-full truncate text-xs text-muted-foreground">
              {project} · {agent} · {word('window')}{' '}
              {(views ?? []).findIndex((row) => row.win.key === location.key) + 1}
            </span>
            {detail && <span className="w-full truncate text-xs">{detail}</span>}
          </Button>
        ))}
        {!rows.length && (
          <div className="py-6 text-center text-sm text-muted-foreground">
            {!views ? word('loading') : `${word('noSessions')} · ${word(bucket)}`}
          </div>
        )}
      </div>
    </>
  )
}
export async function openQueue() {
  const loc = await requestDeskPanel<QueueAction>(
    desktopCopy('tasks'),
    desktopCopy('tasksHelp'),
    (pick) => <TaskList pick={pick} />
  )
  if (loc === 'next') {
    await nextTask()
  } else if (loc === 'back') {
    await returnToOrigin()
  } else if (loc) {
    await visitDeskLocation(loc)
  }
}
let jumping = false
export async function nextTask() {
  if (jumping) {
    return
  }
  jumping = true
  try {
    const current = currentLocation()
    const views = await allViews()
    if (!samePlace(current, currentLocation()) && current) {
      toast.info(desktopCopy('changed'))
      return
    }
    const tasks = waiting(views.flatMap((row) => row.view?.tasks ?? []))
    const index = tasks.findIndex((t) => samePlace(t.location, current))
    const next = tasks[(index + 1) % tasks.length]
    if (next && !samePlace(next.location, current)) {
      await visitDeskLocation(next.location)
    } else {
      toast.info(views.some((row) => !row.view) ? desktopCopy('noResponse') : desktopCopy('noMore'))
    }
  } catch {
    toast.error(desktopCopy('unavailable'))
  } finally {
    jumping = false
  }
}
export async function returnToOrigin() {
  const where = readOrigin()
  if (where) {
    await visitDeskLocation(where, true)
  } else {
    toast.info(desktopCopy('noBack'))
  }
}
