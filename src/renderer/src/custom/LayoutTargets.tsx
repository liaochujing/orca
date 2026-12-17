import { MAIN_WINDOW_KEY } from '../../../shared/window-ownership/window-claims'
import type { ExchangeResult } from '../../../shared/window-ownership/desktop-tools'
import type { panelLock } from './desk-actions'
import { askWindow } from './desk-requests'
import { useEffect, useState } from 'react'
import { ArrowLeftRight, Check, Monitor, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { currentWindowKey } from '@/lib/workspace/ownership/window-ownership-identity'
import { useDeskCopy } from './desktop-copy'
import { layoutWindows, type LayoutWindow, type Target } from './layout-book'

export function LayoutTargets({
  busy,
  lock,
  render
}: {
  busy: boolean
  lock: ReturnType<typeof panelLock>
  render: (target: Target, refresh: () => void) => React.ReactNode
}) {
  const word = useDeskCopy()
  const [targets, setTargets] = useState<LayoutWindow[]>()
  const [key, setKey] = useState(currentWindowKey)
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState<ExchangeResult | 'exchanging' | null>(null)
  function refresh() {
    setMessage(null)
    setLoading(true)
    setRevision((n) => n + 1)
  }
  useEffect(() => {
    let live = true
    void layoutWindows()
      .catch(() => [])
      .then((result) => {
        if (live) {
          setTargets(result)
          setLoading(false)
        }
      })
    return () => {
      live = false
    }
  }, [revision])
  const active = targets?.find((t) => t.win.key === key)
  const main = targets?.find((t) => t.win.main)
  const others = targets?.filter((t) => !t.win.main) ?? []
  const side = active && !active.win.main ? active : others.length === 1 ? others[0] : undefined
  async function exchange() {
    if (!main?.info || !side?.info || lock.busy()) {
      return
    }
    lock.change(true)
    setMessage('exchanging')
    try {
      const result = await askWindow(
        MAIN_WINDOW_KEY,
        { kind: 'exchange', main: main.info.state, side: side.info.state, sideKey: side.win.key },
        90000
      )
      const outcome =
        result && typeof result === 'object' && 'exchange' in result
          ? result.exchange
          : 'exchangePartial'
      if (outcome === 'exchanged') {
        setKey(MAIN_WINDOW_KEY)
      }
      refresh()
      setMessage(outcome)
    } finally {
      lock.change(false)
    }
  }
  const screens = [...new Set(targets?.map((t) => t.win.display))]
  return (
    <fieldset disabled={busy || loading || message === 'exchanging'} className="min-w-0 space-y-3">
      <div className="flex items-center justify-between">
        <span className="mr-auto text-sm font-medium">{word('targetWindow')}</span>
        {main && others.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            disabled={!main.info || !side?.info}
            onClick={() => void exchange()}
          >
            <ArrowLeftRight className="size-3.5" />
            {word('exchange')}
          </Button>
        )}
        <Button variant="ghost" size="xs" onClick={refresh}>
          <RefreshCw className="size-3.5" />
          {word('refresh')}
        </Button>
      </div>
      {message && (
        <p
          role="status"
          className={
            message === 'exchanging' || message === 'exchanged'
              ? 'text-xs text-muted-foreground'
              : 'text-sm text-destructive'
          }
        >
          {word(message)}
        </p>
      )}
      {!side && others.length > 1 && (
        <p className="text-xs text-muted-foreground">{word('exchangePick')}</p>
      )}
      <div className="grid max-h-44 grid-cols-1 gap-2 overflow-y-auto scrollbar-sleek sm:grid-cols-2">
        {targets?.map(({ win, info, unavailable }, i) => (
          <Button
            key={win.key}
            variant={win.key === key ? 'secondary' : 'outline'}
            size="sm"
            disabled={!info}
            className="h-auto w-full min-w-0 items-start justify-start gap-2 border border-border px-3 py-2 text-left aria-pressed:border-theme-accent/70 aria-pressed:bg-theme-accent/10"
            aria-pressed={win.key === key}
            onClick={() => {
              setKey(win.key)
              setMessage(null)
            }}
          >
            <Monitor className="mt-0.5 size-4 shrink-0" />
            <span className="flex min-w-0 flex-col gap-1">
              <span className="truncate">
                {info?.project ?? (unavailable ? word('busyWindow') : word('inactive'))}
              </span>
              <span className="truncate text-xs font-normal text-muted-foreground">
                {word('screen')} {screens.indexOf(win.display) + 1} ·{' '}
                {win.main ? word('mainWindow') : `${word('window')} ${i + 1}`}
                {win.key === currentWindowKey() ? ` · ${word('current')}` : ''}
                {info ? ` · ${info.state.shape.tabs.length} ${word('panes')}` : ''}
              </span>
            </span>
            {win.key === key && info && (
              <Check className="ml-auto mt-0.5 size-4 text-theme-accent" />
            )}
          </Button>
        ))}
      </div>
      {active?.info ? (
        render({ win: active.win, info: active.info }, refresh)
      ) : (
        <p className="text-sm text-muted-foreground">
          {loading ? word('loading') : targets?.length ? word('pickReady') : word('busyWindow')}
        </p>
      )}
    </fieldset>
  )
}
