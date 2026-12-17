import {
  DndContext,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors
} from '@dnd-kit/core'
import { ArrowLeftRight, GripVertical } from 'lucide-react'
import { useCallback, useState, type ReactNode } from 'react'
import { SPLIT_PANE_ACCENT_PALETTE } from '@/components/tab-group/panel/split-pane-accent-colors'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import type { DeskLayoutInfo } from '../../../shared/window-ownership/desktop-tools'
import { useDeskCopy } from './desktop-copy'
import { groupIds, type Tree } from './layout-model'

function rows(tree: Tree): number {
  if (tree.type === 'leaf') {
    return 1
  }
  const top = rows(tree.first)
  const bottom = rows(tree.second)
  return tree.direction === 'horizontal' ? Math.max(top, bottom) : top + bottom
}

function Split({ tree, leaf }: { tree: Tree; leaf: (id: string) => ReactNode }): ReactNode {
  if (tree.type === 'leaf') {
    return leaf(tree.groupId)
  }
  const horizontal = tree.direction === 'horizontal'
  const ratio = tree.ratio ?? 0.5
  return (
    <div className={cn('flex flex-1 gap-1.5', !horizontal && 'flex-col')}>
      <div className="flex" style={{ flex: ratio }}>
        <Split tree={tree.first} leaf={leaf} />
      </div>
      <div className="flex" style={{ flex: 1 - ratio }}>
        <Split tree={tree.second} leaf={leaf} />
      </div>
    </div>
  )
}

function Cell({
  pane,
  number,
  count,
  focused,
  selected,
  pick
}: {
  pane: DeskLayoutInfo['panes'][number]
  number: number
  count: number
  focused: boolean
  selected: boolean
  pick: () => void
}) {
  const word = useDeskCopy()
  const { id, title, color } = pane
  const drag = useDraggable({ id })
  const drop = useDroppable({ id })
  const setDrag = drag.setNodeRef
  const setDrop = drop.setNodeRef
  const ref = useCallback(
    (el: HTMLButtonElement | null) => {
      setDrag(el)
      setDrop(el)
    },
    [setDrag, setDrop]
  )
  const accent = SPLIT_PANE_ACCENT_PALETTE.find((p) => p.id === color)
  const ink = accent ? `light-dark(${accent.light},${accent.dark})` : 'var(--theme-accent)'
  const over = drop.isOver && !drag.isDragging
  const marked = selected || drag.isDragging || over
  const label = title || word('empty')
  return (
    <Button
      ref={ref}
      variant="ghost-inset"
      type="button"
      {...drag.attributes}
      {...drag.listeners}
      aria-label={`${word('pane')} ${number} · ${label}`}
      aria-pressed={selected}
      onClick={pick}
      className={cn(
        'h-auto min-h-14 w-0 min-w-24 flex-1 touch-none select-none flex-col items-stretch gap-1 overflow-hidden rounded-md border px-2 py-1.5 text-left',
        drop.active ? 'cursor-grabbing' : 'cursor-grab',
        drag.isDragging && 'border-dashed',
        over && 'shadow-xs'
      )}
      style={{
        borderColor: marked ? ink : `color-mix(in srgb, ${ink} 48%,var(--border))`,
        backgroundColor: `color-mix(in srgb, ${ink} ${marked ? 16 : 5}%,var(--background))`,
        boxShadow: marked ? `inset 0 0 0 1px ${ink}` : undefined
      }}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <span
          className="inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-xs font-semibold tabular-nums"
          style={{
            color: ink,
            backgroundColor: `color-mix(in srgb, ${ink} 12%,var(--background))`
          }}
        >
          {number}
        </span>
        {focused && <span className="text-2xs text-muted-foreground">{word('current')}</span>}
        <span className="ml-auto text-2xs font-normal text-muted-foreground">
          {count > 1 ? `${count} ${word('tabCount')}` : ''}
        </span>
        {over ? (
          <ArrowLeftRight className="size-4" style={{ color: ink }} />
        ) : (
          <GripVertical className="size-3.5 text-muted-foreground" />
        )}
      </span>
      <span className="block min-w-0 truncate text-sm">{label}</span>
    </Button>
  )
}

export function PanePreview({
  info,
  swap
}: {
  info: DeskLayoutInfo
  swap: (a: string, b: string) => void
}) {
  const word = useDeskCopy()
  const [chosen, setChosen] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const {
    panes,
    focus,
    state: { shape }
  } = info
  const order = groupIds(shape.tree)
  function clear() {
    setChosen(null)
    setOver(null)
  }
  function exchange(a: string, b: string | null) {
    clear()
    if (b && a !== b) {
      swap(a, b)
    }
  }
  const source = panes.findIndex((p) => p.id === chosen)
  const destination = panes.findIndex((p) => p.id === over && p.id !== chosen)
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex min-h-5 flex-wrap items-center justify-between gap-1 text-xs">
        <span className="font-medium">{word('swap')}</span>
        <span className="flex items-center gap-2 text-muted-foreground" aria-live="polite">
          {source === -1 ? (
            word('dragPanes')
          ) : destination === -1 ? (
            <>
              {source + 1} · {word('pickPane')}
            </>
          ) : (
            <>
              {source + 1}
              <ArrowLeftRight className="size-3.5" />
              {destination + 1} · {word('dropPanes')}
            </>
          )}
        </span>
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={(e) => setChosen(String(e.active.id))}
        onDragOver={(e) => setOver(e.over ? String(e.over.id) : null)}
        onDragCancel={clear}
        onDragEnd={(e) => exchange(String(e.active.id), e.over ? String(e.over.id) : null)}
      >
        <div
          className="scrollbar-sleek flex max-h-56 min-h-24 overflow-auto rounded-md bg-muted p-1.5"
          style={{ height: rows(shape.tree) * 80 }}
        >
          <Split
            tree={shape.tree}
            leaf={(id) => {
              const i = panes.findIndex((p) => p.id === id)
              const pane = panes[i]
              return (
                pane && (
                  <Cell
                    key={id}
                    pane={pane}
                    number={i + 1}
                    count={shape.tabs[order.indexOf(id)]?.length ?? 0}
                    focused={id === focus}
                    selected={chosen === id}
                    pick={() => (chosen ? exchange(chosen, id) : setChosen(id))}
                  />
                )
              )
            }}
          />
        </div>
      </DndContext>
    </div>
  )
}
