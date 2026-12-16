import { useEffect, useState, useRef } from 'react'
import {
  Monitor,
  ArrowRightLeft,
  MessageCircleQuestion,
  Check,
  Circle,
  Activity
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { currentWindowKey } from '@/lib/workspace/ownership/window-ownership-identity'
import { SPLIT_PANE_ACCENT_PALETTE } from '@/components/tab-group/panel/split-pane-accent-colors'
import type {
  DeskLocation,
  DeskGroup,
  DeskTask
} from '../../../shared/window-ownership/desktop-tools'
import { requestDeskPanel } from './DeskPanel'
import { visitDeskLocation, samePlace } from './desk-navigation'
import { askWindow } from './desk-requests'
import { useViews } from './Queue'
import { ScreenMap } from './ScreenMap'
import type { Tree } from './layout-model'

const labels = { working: '运行中', attention: '待处理', idle: '空闲', done: '已完成' }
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
function age(since: number) {
  if (!since) {
    return ''
  }
  const minutes = Math.max(0, Math.floor((Date.now() - since) / 60000))
  return minutes === 0
    ? '刚刚'
    : minutes < 60
      ? `${minutes} 分钟`
      : `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分钟`
}
function Tile({ group, context }: { group: DeskGroup; context: Context }) {
  const { choose, drag, current, tasks, numbers } = context
  const active = group.tabs.find((t) => t.tabId === group.active) ?? group.tabs[0]
  const accent = SPLIT_PANE_ACCENT_PALETTE.find((p) => p.id === group.color)
  const style = accent ? { borderColor: `light-dark(${accent.light},${accent.dark})` } : undefined
  if (!active) {
    return (
      <div className="flex min-h-20 items-center justify-center rounded-md border text-xs text-muted-foreground">
        空白分屏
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
        const task = tasks.find((t) => t.location.tabId === tab.tabId)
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
              <span className="truncate text-[13px] font-medium">{tab.title || '未命名标签'}</span>
            </span>
            {task && Icon && (
              <span
                className={`flex w-full min-w-0 items-center gap-1 truncate text-xs ${task.bucket === 'attention' ? 'text-agent-question-text' : 'text-muted-foreground'}`}
              >
                <Icon className="size-3.5 shrink-0" />
                <span className="truncate">
                  {labels[task.bucket]} · {task.agent} · {age(task.since)}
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
function Region({ tree, context }: { tree: Tree; context: Context }) {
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
function Desktop({ finish }: { finish: Select }) {
  const { views, error } = useViews()
  const [mode, setMode] = useState(false)
  const [source, setSource] = useState<DeskLocation | null>(null)
  const [moving, setMoving] = useState(false)
  const dragged = useRef<DeskLocation | null>(null)
  const sorted = [...(views ?? [])].sort(
    (a, b) => a.win.screen.x - b.win.screen.x || a.win.screen.y - b.win.screen.y
  )
  const numbers = sorted.flatMap(
    (row) =>
      row.view?.groups.flatMap(
        (g) => g.tabs.find((t) => t.tabId === g.active) ?? g.tabs[0] ?? []
      ) ?? []
  )
  const tasks = sorted.flatMap((row) => row.view?.tasks ?? [])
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
        toast.success('标签已移动')
        setMode(false)
        setSource(null)
      } else {
        toast.error('请检查窗口状态。只能移到该工作区支持的目标窗口。')
      }
    } catch {
      toast.error('标签移动失败')
    }
    setMoving(false)
  }
  if (!views) {
    return (
      <p className="text-sm text-muted-foreground">
        {error ? '读取窗口失败，正在重试…' : '正在读取各窗口…'}
      </p>
    )
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="text-agent-question-text">
          {tasks.filter((t) => t.bucket === 'attention').length} 待处理
        </span>
        <span>{tasks.filter((t) => t.bucket === 'working').length} 运行中</span>
        <span>{tasks.filter((t) => t.bucket === 'done').length} 已完成</span>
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
          {mode ? '取消移动' : '移动标签'}
        </Button>
      </div>
      {mode && (
        <p className="text-sm">
          {source ? `已选「${source.title}」，请选择目标窗口。` : '先选择要移动的标签。'}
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
              窗口 {index + 1}
              <span className="truncate font-semibold">{view?.project}</span>
              {win.key === currentWindowKey() && (
                <span className="text-muted-foreground">当前</span>
              )}
              {source && source.key !== win.key && (
                <Button
                  className="ml-auto"
                  disabled={moving}
                  size="xs"
                  onClick={() => void move(source, win.key)}
                >
                  移到此处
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
                {view ? '没有活动工作区' : '窗口未响应，正在重试…'}
              </span>
            )}
          </section>
        ))}
      </div>
    </>
  )
}
export async function overview() {
  const target = await requestDeskPanel<DeskLocation>(
    '多屏总览',
    '点击标签或按 1–9 定位分屏。拖动标签到同一项目的其他窗口，按 Esc 退出。',
    (finish) => <Desktop finish={finish} />,
    { wide: true }
  )
  if (target) {
    await visitDeskLocation(target)
  }
}
