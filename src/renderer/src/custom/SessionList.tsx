import { IdleSessions } from './IdleSessions'
import { useMemo, useRef, useState } from 'react'
import { Activity, CheckCheck, MessageCircleQuestion, PanelsTopLeft, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import type { DeskLocation } from '../../../shared/window-ownership/desktop-tools'
import { useDeskCopy } from './desktop-copy'
import type { WindowView } from './desk-navigation'
import {
  age,
  filters,
  matchesFilter,
  searchSessions,
  sessions,
  type SessionFilter,
  type SessionRow
} from './session-model'

export type { SessionFilter }
function Session({
  row,
  selected,
  pick
}: {
  row: SessionRow
  selected: boolean
  pick: (loc: DeskLocation) => void
}) {
  const word = useDeskCopy()
  const { number, project, task, location, visible } = row
  const status = task?.bucket
  const Icon =
    status === 'attention' ? MessageCircleQuestion : status === 'working' ? Activity : CheckCheck
  const when = task ? age(task.since) : ''
  return (
    <Button
      variant={selected ? 'secondary' : 'ghost-inset'}
      className="h-auto w-full min-w-0 items-start justify-start gap-3 px-3 py-2.5 text-left"
      onClick={() => pick(location)}
    >
      <span className="flex w-1/4 min-w-0 flex-col gap-1">
        <span className="truncate font-medium">{project}</span>
        <span className="truncate text-xs font-normal text-muted-foreground">
          {word('window')} {number} · {visible ? word('onscreen') : word('hidden')}
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate">{location.title || word('untitled')}</span>
        {task?.detail && (
          <span className="line-clamp-2 whitespace-normal break-words text-xs font-normal text-muted-foreground">
            {task.detail}
          </span>
        )}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted-foreground">
        {status && status !== 'idle' ? (
          <span
            className={
              status === 'attention'
                ? 'flex items-center gap-1 text-agent-question-text'
                : 'flex items-center gap-1'
            }
          >
            <Icon className="size-3.5" />
            {word(status)}
          </span>
        ) : null}
        <span className="font-normal">
          {task
            ? [task.agent, when].filter(Boolean).join(' · ')
            : word(
                row.kind === 'terminal' ? 'terminal' : row.kind === 'agent-session' ? 'chat' : 'tab'
              )}
        </span>
      </span>
    </Button>
  )
}

export function SessionList({
  views,
  pick,
  initial,
  showMap
}: {
  views: WindowView[]
  pick: (loc: DeskLocation) => void
  initial: SessionFilter
  showMap: () => void
}) {
  const word = useDeskCopy()
  const [idle, setIdle] = useState(false)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const all = useMemo(() => sessions(views), [views])
  const [filter, setFilter] = useState<SessionFilter>(() =>
    initial === 'hidden' && !all.some((row) => !row.visible) ? 'everything' : initial
  )
  const matches = searchSessions(all, query)
  const rows = matches.filter((row) => matchesFilter(row, filter))
  const index = Math.max(
    0,
    rows.findIndex((row) => row.id === selected)
  )
  const list = useRef<HTMLDivElement>(null)
  if (idle) {
    return <IdleSessions search={query} back={() => setIdle(false)} pick={pick} />
  }
  return (
    <>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          aria-label={word('findSession')}
          className="pl-9"
          placeholder={word('findSession')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setSelected('')
          }}
          onKeyDown={(e) => {
            if (
              e.nativeEvent.isComposing ||
              e.altKey ||
              e.ctrlKey ||
              e.metaKey ||
              e.shiftKey ||
              !rows.length
            ) {
              return
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              pick(rows[index]!.location)
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
              setSelected(rows[next]!.id)
              list.current?.children[next]?.scrollIntoView({ block: 'nearest' })
            }
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {filters.map((k) => (
          <Button
            key={k}
            size="sm"
            variant={filter === k ? 'secondary' : 'ghost'}
            aria-pressed={filter === k}
            onClick={() => {
              setFilter(k)
              setSelected('')
            }}
          >
            {word(k)}{' '}
            <span className="tabular-nums text-muted-foreground">
              {matches.filter((row) => matchesFilter(row, k)).length}
            </span>
          </Button>
        ))}
        <Button variant="ghost" size="sm" onClick={() => setIdle(true)}>
          {word('idleFilter')}
        </Button>
        <Button variant="outline" size="sm" className="ml-auto" onClick={showMap}>
          <PanelsTopLeft />
          {word('windowMap')}
        </Button>
      </div>
      <div ref={list} className="max-h-[50vh] min-w-0 space-y-1 overflow-y-auto scrollbar-sleek">
        {rows.map((row, i) => (
          <Session row={row} key={row.id} pick={pick} selected={i === index} />
        ))}
        {!rows.length && (
          <div className="py-8 text-center text-sm text-muted-foreground">{word('noSessions')}</div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
        {word('nextTask')} <ShortcutKeyCombo size="compact" keys={['Ctrl', 'Shift', 'F9']} />
        {word('back')} <ShortcutKeyCombo size="compact" keys={['Ctrl', 'Shift', 'F10']} />
      </div>
    </>
  )
}
