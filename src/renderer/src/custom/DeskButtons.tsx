import { useDeskCopy } from '@/custom/desktop-copy'
import { openDeskMap, openDeskLayouts, openDeskQueue, deskReturn } from '@/custom/desk-actions'
import { Undo2, ListChecks, PanelsTopLeft, Monitor } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAgentBucketCounts } from '@/components/dashboard/bucket-counts/useAgentBucketCounts'
import { isWindowsDesktopClient } from '@/lib/files/os-open/windows-path-access'
import { useOrigin } from './return-point'

function Controls() {
  const word = useDeskCopy()
  const back = useOrigin()
  const counts = useAgentBucketCounts()
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="xs-compact" onClick={() => openDeskMap()}>
        <Monitor className="size-3.5" />
        {word('overview')}
      </Button>
      <Button variant="ghost" size="xs-compact" onClick={() => openDeskLayouts()}>
        <PanelsTopLeft className="size-3.5" />
        {word('layout')}
      </Button>
      <Button
        size="xs-compact"
        variant="ghost"

        onClick={() => openDeskQueue()}
      >
        <ListChecks className="size-3.5" />
        {counts.attention ? (
          <span className="text-agent-question-text">
            {word('attention')} {counts.attention}
          </span>
        ) : (
          word('queue')
        )}
      </Button>
      {back && (
        <Button
          size="xs-compact"
          variant="ghost"

          onClick={() => deskReturn()}
        >
          <Undo2 className="size-3.5" />
          {word('back')}
        </Button>
      )}
    </div>
  )
}
export function DeskButtons() {
  return isWindowsDesktopClient() ? <Controls /> : null
}
