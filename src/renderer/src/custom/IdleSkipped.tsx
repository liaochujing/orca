// Custom fork (UX-30): the terminals and chats the idle list leaves out, each with the rule that did.
import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { DeskLocation, IdleSkip } from '../../../shared/window-ownership/desktop-tools'
import { useDeskCopy } from './desktop-copy'
import { useIdleSkipCopy } from './idle-skip'
import { age } from './session-model'

export type SkippedRow = IdleSkip & { number: number }

export function IdleSkipped({
  rows,
  busy,
  pick
}: {
  rows: SkippedRow[]
  busy: boolean
  pick: (location: DeskLocation) => void
}) {
  const word = useDeskCopy()
  const why = useIdleSkipCopy()
  const [open, setOpen] = useState(false)
  if (!rows.length) {
    return null
  }
  return (
    <div className="min-w-0 space-y-1">
      <Button
        variant="ghost-muted-disclosure"
        size="xs"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? <ChevronDown /> : <ChevronRight />}
        {word('idleLeftOut')} · {rows.length}
      </Button>
      {open && (
        <div className="max-h-[24vh] min-w-0 space-y-0.5 overflow-y-auto scrollbar-sleek">
          {rows.map((row) => (
            <Button
              key={`${row.location.key}\0${row.location.tabId}\0${row.reason}`}
              variant="ghost-inset"
              size="menu"
              disabled={busy}
              className="h-auto w-full justify-start text-left"
              onClick={() => pick(row.location)}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate">{row.location.title || word('untitled')}</span>
                <span className="truncate font-normal text-muted-foreground">
                  {row.project} · {word('window')} {row.number} ·{' '}
                  {word(row.kind === 'terminal' ? 'terminal' : 'chat')}
                </span>
              </span>
              <span className="max-w-[55%] whitespace-normal text-right font-normal text-muted-foreground">
                {why(row.reason)}
                {row.at ? ` · ${age(row.at)}` : ''}{' '}
                <span className="opacity-60">({row.reason})</span>
              </span>
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
