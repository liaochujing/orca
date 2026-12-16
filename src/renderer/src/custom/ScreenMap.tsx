import { useDeskCopy } from '@/custom/desktop-copy'
import type { DeskWindow } from '../../../shared/window-ownership/desktop-tools'
import { currentWindowKey } from '@/lib/workspace/ownership/window-ownership-identity'
import { Button } from '@/components/ui/button'

export function ScreenMap({
  windows,
  locate
}: {
  windows: DeskWindow[]
  locate: (key: string) => void
}) {
  const word = useDeskCopy()
  if (!windows.length) {
    return null
  }
  const displays = [...new Map(windows.map((w) => [w.display, w.screen])).entries()]
  const left = Math.min(...displays.map(([, s]) => s.x))
  const top = Math.min(...displays.map(([, s]) => s.y))
  const w = Math.max(...displays.map(([, s]) => s.x + s.width)) - left
  const h = Math.max(...displays.map(([, s]) => s.y + s.height)) - top
  const scale = 90 / Math.max(h, w / 6)
  const own = currentWindowKey()
  return (
    <div className="flex justify-center rounded-md bg-muted p-3">
      <div className="relative max-w-full" style={{ width: w * scale, height: h * scale }}>
        {displays.map(([id, s]) => {
          const members = windows.filter((win) => win.display === id)
          return (
            <div
              key={id}
              className="absolute p-0.5"
              style={{
                left: `${((s.x - left) / w) * 100}%`,
                top: `${((s.y - top) / h) * 100}%`,
                width: `${(s.width / w) * 100}%`,
                height: `${(s.height / h) * 100}%`
              }}
            >
              <div className="relative size-full overflow-hidden rounded-md border border-ring/50 bg-background">
                {members.map((win) => {
                  const b = win.maximized ? win.area : win.bounds
                  return (
                    <div
                      aria-hidden
                      key={win.key}
                      className={
                        win.key === own
                          ? 'absolute rounded-sm border border-theme-accent/70 bg-theme-accent/15'
                          : 'absolute rounded-sm border border-ring/50 bg-muted/60'
                      }
                      style={{
                        left: `${Math.max(0, Math.min(0.9, (b.x - s.x) / s.width)) * 100}%`,
                        top: `${Math.max(0, Math.min(0.9, (b.y - s.y) / s.height)) * 100}%`,
                        width: `${Math.min(1, b.width / s.width) * 100}%`,
                        height: `${Math.min(1, b.height / s.height) * 100}%`
                      }}
                    />
                  )
                })}
                <div className="absolute inset-0 flex flex-wrap items-center justify-center gap-0.5">
                  {members.map((win) => (
                    <Button
                      key={win.key}
                      size="icon-xs"
                      aria-label={`${word('viewWindow')} ${windows.indexOf(win) + 1}`}
                      variant={win.key === own ? 'default' : 'outline'}
                      onClick={() => locate(win.key)}
                    >
                      {windows.indexOf(win) + 1}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
