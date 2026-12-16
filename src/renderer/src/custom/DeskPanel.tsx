import { useSyncExternalStore, type ReactNode } from 'react'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'

type Panel = {
  title: string
  description: string
  content: ReactNode
  wide?: boolean
  cancel: () => void
  busy?: () => boolean
}
let current: Panel | null = null
const listeners = new Set<() => void>()
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
function publish(panel: Panel | null) {
  current = panel
  for (const notify of listeners) {
    notify()
  }
}
export function deskPanelOpen(): boolean {
  return current !== null
}
export function requestDeskPanel<T>(
  title: string,
  description: string,
  content: (finish: (result: T) => void) => ReactNode,
  options?: Pick<Panel, 'wide' | 'busy'>
): Promise<T | null> {
  if (current || !listeners.size) {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    const finish = (value: T | null): void => {
      if (current === panel) {
        publish(null)
        resolve(value)
      }
    }
    const panel: Panel = {
      title,
      description,
      content: content(finish),
      cancel: () => finish(null),
      ...options
    }
    publish(panel)
  })
}
export function DeskPanel() {
  const panel = useSyncExternalStore(subscribe, () => current)
  if (!panel) {
    return null
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !panel.busy?.()) {
          panel.cancel()
        }
      }}
    >
      <DialogContent
        surface="security"
        scrollable
        className={panel.wide ? 'sm:max-w-5xl' : 'sm:max-w-xl'}
      >
        <DialogTitle>{panel.title}</DialogTitle>
        <DialogDescription className="break-words">{panel.description}</DialogDescription>
        {panel.content}
      </DialogContent>
    </Dialog>
  )
}
