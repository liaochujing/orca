import { age } from './session-model'
import { useDeskCopy } from '@/custom/desktop-copy'
import { MessageCircleQuestion, Check, Circle, Activity } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { SPLIT_PANE_ACCENT_PALETTE } from '@/components/tab-group/panel/split-pane-accent-colors'
import type {
  DeskLocation,
  DeskGroup,
  DeskTask
} from '../../../shared/window-ownership/desktop-tools'
import { samePlace } from './desk-navigation'
import type { Tree } from './layout-model'
const icons = { working: Activity, attention: MessageCircleQuestion, idle: Circle, done: Check }
type Select = (location: DeskLocation) => void
type Context = {
  groups: DeskGroup[]
  current: DeskLocation | null
  tasks: DeskTask[]
  numbers: DeskLocation[]
  choose: Select
  drag: (loc: DeskLocation | null) => void
}
function Tile({ group, context }: { group: DeskGroup; context: Context }) {
  const word = useDeskCopy()
  const { choose, drag, current, tasks, numbers } = context
  const active = group.tabs.find((t) => t.tabId === group.active) ?? group.tabs[0]
  const accent = SPLIT_PANE_ACCENT_PALETTE.find((p) => p.id === group.color)
  const style = accent ? { borderColor: `light-dark(${accent.light},${accent.dark})` } : undefined
  if (!active) {
    return (
      <div className="flex min-h-20 items-center justify-center rounded-md border text-xs text-muted-foreground">
        {word('empty')}
      </div>
    )
  }
  const ordered = [active, ...group.tabs.filter((t) => t !== active)]
  return (
    <div
      style={style}
      className="flex min-h-24 min-w-0 flex-col gap-1 rounded-md border bg-background p-1"
    >
      {ordered.map((tab) => {
        const task = tasks.find((t) => samePlace(t.location, tab))
        const number = numbers.indexOf(tab) + 1
        const selected = tab === active
        const Icon = task ? icons[task.bucket] : null
        return (
          <Button
            key={tab.tabId}
            variant={samePlace(tab, current) ? 'secondary' : 'ghost'}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-orca-window-tab', tab.tabId)
              e.dataTransfer.effectAllowed = 'move'
              drag(tab)
            }}
            onDragEnd={() => drag(null)}
            onClick={() => choose(task?.location ?? tab)}
            className={`h-auto w-full min-w-0 flex-col items-start justify-start text-left ${selected ? 'flex-1' : ''}`}
          >
            <span className="flex w-full min-w-0 items-center gap-2">
              {number > 0 && number <= 9 && <ShortcutKeyCombo keys={[String(number)]} />}
              <span className="truncate text-[13px] font-medium">
                {tab.title || word('untitled')}
              </span>
            </span>
            {task && Icon && (
              <span
                className={`flex w-full min-w-0 items-center gap-1 truncate text-xs ${task.bucket === 'attention' ? 'text-agent-question-text' : 'text-muted-foreground'}`}
              >
                <Icon className="size-3.5 shrink-0" />
                <span className="truncate">
                  {word(task.bucket)} · {task.agent} · {age(task.since)}
                </span>
              </span>
            )}
            {task?.detail && (selected || task.bucket === 'attention') && (
              <span className="line-clamp-2 w-full whitespace-normal break-all text-xs font-normal text-muted-foreground">
                {task.detail}
              </span>
            )}
          </Button>
        )
      })}
    </div>
  )
}
export function Region({ tree, context }: { tree: Tree; context: Context }) {
  if (tree.type === 'leaf') {
    const group = context.groups.find((g) => g.id === tree.groupId)
    return group ? <Tile group={group} context={context} /> : null
  }
  const ratio = tree.ratio ?? 0.5
  const sizes = `minmax(0,${ratio}fr) minmax(0,${1 - ratio}fr)`
  return (
    <div
      className="grid min-w-0 gap-1"
      style={
        tree.direction === 'horizontal'
          ? { gridTemplateColumns: sizes }
          : {
              gridTemplateRows: `minmax(min-content,${ratio}fr) minmax(min-content,${1 - ratio}fr)`
            }
      }
    >
      <Region tree={tree.first} context={context} />
      <Region tree={tree.second} context={context} />
    </div>
  )
}
