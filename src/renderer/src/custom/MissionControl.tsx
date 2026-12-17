import { desktopCopy, useDeskCopy } from '@/custom/desktop-copy'
import { useEffect, useState, useRef } from 'react'
import { Monitor, ArrowRightLeft } from 'lucide-react'
import { Region } from './WindowRegion'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { currentWindowKey } from '@/lib/workspace/ownership/window-ownership-identity'
import type { DeskLocation } from '../../../shared/window-ownership/desktop-tools'
import { requestDeskPanel } from './DeskPanel'
import { visitDeskLocation } from './desk-navigation'
import { askWindow } from './desk-requests'
import { useViews, nextTask, returnToOrigin } from './desk-visits'
import { SessionList, type SessionFilter } from './SessionList'
import { ScreenMap } from './ScreenMap'

type Visit = DeskLocation | 'next' | 'back'
function Desktop({ finish, initial }: { finish: (value: Visit) => void; initial: SessionFilter }) {
  const [map, setMap] = useState(false)
  const word = useDeskCopy()
  const { views, error } = useViews()
  const [mode, setMode] = useState(false)
  const [source, setSource] = useState<DeskLocation | null>(null)
  const [moving, setMoving] = useState(false)
  const dragged = useRef<DeskLocation | null>(null)
  const sorted = views ?? []
  const numbers = sorted.flatMap(
    (row) =>
      row.view?.groups.flatMap(
        (g) => g.tabs.find((t) => t.tabId === g.active) ?? g.tabs[0] ?? []
      ) ?? []
  )

  function choose(loc: DeskLocation) {
    if (moving) {
      return
    }
    if (mode) {
      setSource(loc)
    } else {
      finish(loc)
    }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.ctrlKey &&
        e.shiftKey &&
        !e.altKey &&
        !e.metaKey &&
        !e.isComposing &&
        !e.repeat &&
        !moving &&
        (e.key === 'F9' || e.key === 'F10')
      ) {
        e.preventDefault()
        e.stopImmediatePropagation()
        finish(e.key === 'F9' ? 'next' : 'back')
        return
      }
      if (
        map &&
        !e.isComposing &&
        !e.ctrlKey &&
        !e.shiftKey &&
        !e.altKey &&
        !e.metaKey &&
        !e.repeat &&
        /^[1-9]$/.test(e.key)
      ) {
        const pick = numbers[Number(e.key) - 1]
        if (pick) {
          e.preventDefault()
          e.stopPropagation()
          choose(pick)
        }
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  async function move(from: DeskLocation, to: string) {
    if (from.key === to || moving) {
      return
    }
    setMoving(true)
    try {
      const ok = await askWindow(from.key, { kind: 'move', location: from, destination: to }, 10000)
      if (ok === true) {
        toast.success(word('moved'))
        setMode(false)
        setSource(null)
      } else {
        toast.error(word('checkMove'))
      }
    } catch {
      toast.error(word('moveFailed'))
    }
    setMoving(false)
  }
  if (!views) {
    return (
      <p className="text-sm text-muted-foreground">
        {error ? word('retryWindows') : word('loadingAll')}
      </p>
    )
  }
  return (
    <>
      {error && <p className="text-xs text-destructive">{word('loadingError')}</p>}
      {!map ? (
        <SessionList views={views} pick={finish} initial={initial} showMap={() => setMap(true)} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <Button
              size="sm"
              variant="outline"
              disabled={moving}
              onClick={() => {
                setMap(false)
                setMode(false)
                setSource(null)
              }}
            >
              {word('sessions')}
            </Button>
            {word('mapHelp')}
            <Button
              variant="outline"
              size="sm"
              className="ml-auto"
              aria-pressed={mode}
              onClick={() => {
                setMode(!mode)
                setSource(null)
              }}
            >
              <ArrowRightLeft />
              {mode ? word('cancelMove') : word('move')}
            </Button>
          </div>
          {mode && (
            <p className="text-sm">
              {source ? `${source.title} · ${word('pickWindow')}` : word('selectTab')}
            </p>
          )}
          <ScreenMap
            windows={sorted.map((row) => row.win)}
            locate={(key) =>
              document.getElementById(`desk-${key}`)?.scrollIntoView({ block: 'nearest' })
            }
          />
          <div className="grid max-h-[50vh] gap-3 overflow-y-auto scrollbar-sleek md:grid-cols-2">
            {sorted.map(({ win, view }, index) => (
              <section
                key={win.key}
                id={`desk-${win.key}`}
                onDragOver={(e) => {
                  if (dragged.current && dragged.current.key !== win.key) {
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                  }
                }}
                onDrop={(e) => {
                  if (dragged.current) {
                    e.preventDefault()
                    void move(dragged.current, win.key)
                    dragged.current = null
                  }
                }}
                className={`flex min-w-0 flex-col gap-2 rounded-lg border bg-muted p-2 ${sorted.length === 1 ? 'md:col-span-2' : ''}`}
              >
                <div className="flex h-7 items-center gap-2 text-xs">
                  <Monitor className="size-4 shrink-0" />
                  {word('window')} {index + 1}
                  <span className="truncate font-semibold">{view?.project}</span>
                  {win.key === currentWindowKey() && (
                    <span className="text-muted-foreground">{word('current')}</span>
                  )}
                  {source && source.key !== win.key && (
                    <Button
                      className="ml-auto"
                      disabled={moving}
                      size="xs"
                      onClick={() => void move(source, win.key)}
                    >
                      {word('moveHere')}
                    </Button>
                  )}
                </div>
                {view?.tree ? (
                  <Region
                    tree={view.tree}
                    context={{
                      ...view,
                      numbers,
                      choose,
                      drag: (loc) => {
                        dragged.current = loc
                      }
                    }}
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {view ? word('inactive') : word('windowRetry')}
                  </span>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </>
  )
}
export async function overview(initial: SessionFilter = 'hidden') {
  const target = await requestDeskPanel<Visit>(
    desktopCopy('overviewTitle'),
    desktopCopy('overviewHelp'),
    (finish) => <Desktop initial={initial} finish={finish} />,
    { wide: true }
  )
  if (target === 'next') {
    await nextTask()
  } else if (target === 'back') {
    await returnToOrigin()
  } else if (target) {
    await visitDeskLocation(target)
  }
}
