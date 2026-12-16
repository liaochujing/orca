import { Undo2, ListChecks, PanelsTopLeft, Monitor } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAgentBucketCounts } from '@/components/dashboard/bucket-counts/useAgentBucketCounts'
import { isWindowsDesktopClient } from '@/lib/files/os-open/windows-path-access'
import { useOrigin } from './return-point'

function Controls() {
  const back = useOrigin()
  const counts = useAgentBucketCounts()
  return (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="xs"
        className="h-5 gap-1 px-1 text-xs"
        onClick={() => void import('./MissionControl').then((m) => m.overview())}
      >
        <Monitor className="size-3.5" />
        总览
      </Button>
      <Button
        variant="ghost"
        size="xs"
        className="h-5 gap-1 px-1 text-xs"
        onClick={() => void import('./Layouts').then((m) => m.openLayouts())}
      >
        <PanelsTopLeft className="size-3.5" />
        布局
      </Button>
      <Button
        size="xs"
        variant="ghost"
        className="h-5 gap-1 px-1 text-xs"
        onClick={() => void import('./Queue').then((m) => m.openQueue())}
      >
        <ListChecks className="size-3.5" />
        {counts.attention ? (
          <span className="text-agent-question-text">待处理 {counts.attention}</span>
        ) : (
          '队列'
        )}
      </Button>
      {back && (
        <Button
          size="xs"
          variant="ghost"
          className="h-5 gap-1 px-1 text-xs"
          onClick={() => void import('./Queue').then((m) => m.returnToOrigin())}
        >
          <Undo2 className="size-3.5" />
          返回
        </Button>
      )}
    </div>
  )
}
export function DeskButtons() {
  return isWindowsDesktopClient() ? <Controls /> : null
}
