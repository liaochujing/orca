import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import type { DeskLocation, IdleSession } from '../../../shared/window-ownership/desktop-tools'
import { useDeskCopy } from './desktop-copy'
import { askWindow, deskWindows } from './desk-requests'
import { autoCloseEnabled, setAutoClose, subscribeAutoClose } from './idle-auto'
import { age } from './session-model'
import { IdleSkipped, type SkippedRow } from './IdleSkipped'

type Row = IdleSession & { number: number }
async function listIdle() {
  const windows = await deskWindows()
  let failed = false
  const lists = await Promise.all(
    windows.map(async (win, index) => {
      const result = await askWindow(win.key, { kind: 'idleList' }, 15000)
      if (!result || typeof result !== 'object' || !('idle' in result)) {
        failed = true
        return { items: [], skipped: [] }
      }
      const number = index + 1
      return {
        items: result.idle
          .filter((item) => item.location.key === win.key)
          .map((item) => ({ ...item, number })),
        skipped: (result.skipped ?? [])
          .filter((item) => item.location.key === win.key)
          .map((item) => ({ ...item, number }))
      }
    })
  )
  return {
    items: lists.flatMap((list) => list.items).sort((a, b) => a.since - b.since),
    skipped: lists
      .flatMap((list) => list.skipped)
      .sort((a, b) => a.reason.localeCompare(b.reason) || a.number - b.number),
    failed
  }
}

export function IdleSessions({
  back,
  pick,
  search
}: {
  back: () => void
  pick: (location: DeskLocation) => void
  search: string
}) {
  const word = useDeskCopy()
  const automatic = useSyncExternalStore(subscribeAutoClose, autoCloseEnabled)
  const [query, setQuery] = useState(search)
  const [loaded, setLoaded] = useState<{ items: Row[]; skipped: SkippedRow[]; failed: boolean }>()
  const [version, setVersion] = useState(0)
  const [batch, setBatch] = useState<Row[]>([])
  const [busy, setBusy] = useState(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    let stopped = false
    void listIdle().then(
      (result) => {
        if (!stopped) {
          setLoaded(result)
        }
      },
      () => {
        if (!stopped) {
          setLoaded({ items: [], skipped: [], failed: true })
        }
      }
    )
    return () => {
      stopped = true
    }
  }, [version])
  function refresh() {
    setBatch([])
    setLoaded(undefined)
    setVersion((v) => v + 1)
  }
  const terms = query.trim().toLowerCase().split(/\s+/)
  const matches = (row: Row | SkippedRow) => {
    const title = [
      row.location.title,
      row.project,
      row.number,
      word(row.kind === 'terminal' ? 'terminal' : 'chat')
    ]
      .join(' ')
      .toLowerCase()
    return terms.every((t) => title.includes(t))
  }
  const rows = (loaded?.items ?? []).filter(matches)
  const skipped = (loaded?.skipped ?? []).filter(matches)
  const eligible = rows.filter((row) => !row.guarded)
  async function close() {
    if (!batch.length || busy) {
      return
    }
    setBusy(true)
    let accepted = 0
    for (const item of batch) {
      if (!mounted.current) {
        break
      }
      if (
        (await askWindow(item.location.key, { kind: 'closeIdle', item }, 20000).catch(
          () => false
        )) === true
      ) {
        accepted++
      }
    }
    toast.info(
      `${word('idleRequested')} ${accepted} · ${word('idleSkipped')} ${batch.length - accepted}`
    )
    if (mounted.current) {
      setBusy(false)
      refresh()
    }
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" disabled={busy} onClick={back}>
          <ArrowLeft />
          {word('sessions')}
        </Button>
        <span className="text-sm font-semibold">
          {word('idleFilter')} · {rows.length}
        </span>
        <Button variant="outline" size="sm" disabled={busy || !loaded} onClick={refresh}>
          <RefreshCw />
          {word('refresh')}
        </Button>
        <label className="ml-auto flex items-center gap-2 text-xs">
          {word('idleAuto')}
          <Switch
            size="compact"
            aria-label={word('idleAuto')}
            checked={automatic}
            onCheckedChange={(value) => {
              try {
                setAutoClose(value)
              } catch {
                toast.error(word('idleSaveFailed'))
              }
            }}
          />
        </label>
      </div>
      <div className="space-y-1 text-xs text-muted-foreground">
        <p>{word('idleRule')}</p>
        <p>{word('idleProtect')}</p>
      </div>
      <Input
        autoFocus
        aria-label={word('idleSearch')}
        placeholder={word('idleSearch')}
        value={query}
        disabled={busy}
        onChange={(e) => {
          setBatch([])
          setQuery(e.target.value)
        }}
      />
      {loaded?.failed && <p className="text-xs text-destructive">{word('loadingError')}</p>}
      <div className="max-h-[42vh] min-w-0 space-y-1 overflow-y-auto scrollbar-sleek">
        {rows.map((row) => (
          <Button
            key={row.identity}
            variant="ghost-inset"
            disabled={busy}
            className="h-auto w-full justify-start gap-3 px-3 py-2 text-left"
            onClick={() => pick(row.location)}
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate">{row.location.title || word('untitled')}</span>
              <span className="truncate text-xs font-normal text-muted-foreground">
                {row.project} · {word('window')} {row.number} ·{' '}
                {word(row.kind === 'terminal' ? 'terminal' : 'chat')} ·{' '}
                {word(row.visible ? 'onscreen' : 'hidden')}
              </span>
            </span>
            <span className="text-xs text-muted-foreground">
              {row.guarded
                ? word('idleViewed')
                : row.kind === 'agent-session' && row.location.host !== 'local'
                  ? word('idleManual')
                  : ''}
            </span>
            <span className="text-xs tabular-nums">
              {row.reset ? '/clear' : word('idleOpened')} · {age(row.since)}
            </span>
          </Button>
        ))}
        {!rows.length && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {!loaded ? word('loadingAll') : word('noSessions')}
          </p>
        )}
      </div>
      <IdleSkipped rows={skipped} busy={busy} pick={pick} />
      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
        {!batch.length ? (
          <Button
            size="sm"
            variant="outline"
            disabled={!eligible.length}
            onClick={() => setBatch(eligible)}
          >
            {word('idleClose')} · {eligible.length}
          </Button>
        ) : (
          <>
            <span className="mr-auto max-w-lg text-xs">{word('idleWarning')}</span>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setBatch([])}>
              {word('idleCancel')}
            </Button>
            <Button size="sm" variant="destructive" disabled={busy} onClick={() => void close()}>
              {word(busy ? 'idleClosing' : 'idleConfirm')} · {batch.length}
            </Button>
          </>
        )}
      </div>
    </>
  )
}
