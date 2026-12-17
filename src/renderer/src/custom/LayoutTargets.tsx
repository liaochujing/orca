import { useEffect, useState } from 'react'
import { Check, Monitor, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { currentWindowKey } from '@/lib/workspace/ownership/window-ownership-identity'
import { useDeskCopy } from './desktop-copy'
import { layoutWindows, type LayoutWindow, type Target } from './layout-book'

export function LayoutTargets({
  busy,
  render
}: {
  busy: boolean
  render: (target: Target, refresh: () => void) => React.ReactNode
}) {
  const word = useDeskCopy()
  const [targets, setTargets] = useState<LayoutWindow[]>()
  const [key, setKey] = useState(currentWindowKey)
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  function refresh() {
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
  const screens = [...new Set(targets?.map((t) => t.win.display))]
  return (
    <fieldset disabled={busy || loading} className="min-w-0 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{word('targetWindow')}</span>
        <Button variant="ghost" size="xs" onClick={refresh}>
          <RefreshCw className="size-3.5" />
          {word('refresh')}
        </Button>
      </div>
      <div className="grid max-h-44 grid-cols-1 gap-2 overflow-y-auto scrollbar-sleek sm:grid-cols-2">
        {targets?.map(({ win, info, unavailable }, i) => (
          <Button
            key={win.key}
            variant={win.key === key ? 'secondary' : 'outline'}
            size="sm"
            disabled={!info}
            className="h-auto w-full min-w-0 items-start justify-start gap-2 border border-border px-3 py-2 text-left aria-pressed:border-theme-accent/70 aria-pressed:bg-theme-accent/10"
            aria-pressed={win.key === key}
            onClick={() => setKey(win.key)}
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
