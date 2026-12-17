import { desktopCopy, useDeskCopy } from '@/custom/desktop-copy'
import { panelLock } from '@/custom/desk-actions'
import { useState } from 'react'
import { LayoutTargets } from './LayoutTargets'
import {
  Columns2,
  Rows2,
  Grid2x2,
  PanelRight,
  Square,
  Trash2,
  Undo2,
  ArrowLeftRight
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { requestDeskPanel } from './DeskPanel'
import { groupIds, rebind, shapeFor } from './layout-model'
import {
  presets,
  savePreset,
  applyPreset,
  deletePreset,
  applyAt,
  windowScope,
  type Target,
  undoPreset,
  hasUndo
} from './layout-book'

const options = [
  ['one', Square],
  ['columns', Columns2],
  ['rows', Rows2],
  ['three', PanelRight],
  ['grid', Grid2x2]
] as const
function LayoutEditor({
  target,
  refresh,
  lock,
  setBusy
}: {
  target: Target
  refresh: () => void
  lock: ReturnType<typeof panelLock>
  setBusy: (busy: boolean) => void
}) {
  const word = useDeskCopy()
  const [name, setName] = useState('')
  const [filter, setFilter] = useState<'single' | 'template' | 'project' | 'all'>('single')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [remove, setRemove] = useState('')
  const [book, setBook] = useState(presets)
  const { state, focus, labels, undo } = target.info
  const scope =
    filter === 'single'
      ? windowScope(target)
      : filter === 'project'
        ? state.scope
        : filter === 'all'
          ? '*'
          : '@'
  const visible = book.filter((p) => p.scope === scope)
  async function run(
    action: () => Promise<void> | void,
    result: 'applied' | 'saved' | 'deleted' = 'applied'
  ) {
    if (lock.busy()) {
      return
    }
    lock.change(true)
    setBusy(true)
    setError('')
    setStatus('')
    setRemove('')
    try {
      await action()
      setBook(presets())
      if (result === 'saved') {
        setName('')
      }
      setStatus(word(result))
      if (result === 'applied') {
        refresh()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : word('layoutFailed'))
    } finally {
      lock.change(false)
      setBusy(false)
    }
  }
  function swap(other: string) {
    const active = state.shape
    if (!focus || !groupIds(active.tree).includes(focus)) {
      throw new Error(word('paneChanged'))
    }
    const before = groupIds(active.tree)
    const after = before.map((key) => (key === focus ? other : key === other ? focus : key))
    return applyAt(
      target,
      {
        tree: rebind(active.tree, after),
        tabs: after.map((key) => active.tabs[before.indexOf(key)]!)
      },
      true
    )
  }
  return (
    <div className="min-w-0 space-y-3 border-t pt-3">
      <div className="flex flex-wrap gap-1">
        {options.map(([value, Icon]) => (
          <Button
            key={value}
            variant="outline"
            size="sm"
            onClick={() => void run(() => applyAt(target, shapeFor(value), true))}
          >
            <Icon />
            {word(value)}
          </Button>
        ))}
      </div>
      {focus && labels.length > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-muted-foreground">{word('swap')}</span>
          {groupIds(state.shape.tree).map((id, i) =>
            id === focus ? null : (
              <Button
                key={id}
                size="sm"
                variant="secondary"
                onClick={() => void run(() => swap(id))}
              >
                <ArrowLeftRight />
                <span className="max-w-36 truncate">
                  {i + 1} · {labels[i] || word('empty')}
                </span>
              </Button>
            )
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2 border-t pt-3">
        {(
          [
            ['single', word('singleWindow')],
            ['project', word('project')],
            ['template', word('template')],
            ['all', word('all')]
          ] as const
        ).map(([v, label]) => (
          <Button
            key={v}
            size="sm"
            variant={filter === v ? 'secondary' : 'ghost'}
            aria-pressed={filter === v}
            onClick={() => {
              setFilter(v)
              setStatus('')
              setError('')
              setRemove('')
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {filter === 'single'
          ? word('singleHelp')
          : filter === 'template'
            ? word('templateHelp')
            : filter === 'project'
              ? word('projectHelp')
              : word('allHelp')}
      </p>
      <div className="flex gap-2">
        <Input
          aria-label={word('name')}
          value={name}
          maxLength={48}
          onChange={(e) => setName(e.target.value)}
          placeholder={word('name')}
        />
        <Button
          disabled={!name.trim()}
          onClick={() => void run(() => savePreset(name.trim(), scope, target), 'saved')}
        >
          {word('save')}
        </Button>
      </div>
      {visible.length > 0 && (
        <div className="max-h-48 overflow-y-auto scrollbar-sleek">
          {visible.map((p) => (
            <div className="flex items-center gap-1" key={p.name}>
              <Button
                variant="ghost"
                className="min-w-0 flex-1 justify-start"
                onClick={() => void run(() => applyPreset(p, target))}
              >
                <span className="truncate">{p.name}</span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {p.slots.length} {word('windows')} ·{' '}
                  {p.slots.reduce((n, s) => n + s.state.shape.tabs.length, 0)} {word('panes')}
                </span>
              </Button>
              {remove === p.name ? (
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => void run(() => deletePreset(p), 'deleted')}
                >
                  {word('deleteConfirm')}
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`${word('delete')} ${p.name}`}
                  onClick={() => setRemove(p.name)}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      {error && (
        <div role="alert" className="text-sm text-destructive">
          {error}
        </div>
      )}
      <div className="flex flex-wrap gap-2 border-t pt-2">
        <Button
          variant="ghost"
          size="sm"
          disabled={!undo}
          onClick={() => undo && void run(() => applyAt(target, undo, false))}
        >
          <Undo2 />
          {word('undo')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={!hasUndo()}
          onClick={() => void run(undoPreset)}
        >
          {word('undoAll')}
        </Button>
        {status && (
          <span role="status" className="ml-auto text-xs text-muted-foreground">
            {status}
          </span>
        )}
      </div>
    </div>
  )
}
function Layouts({ lock }: { lock: ReturnType<typeof panelLock> }) {
  const [busy, setBusy] = useState(false)
  return (
    <>
      <LayoutTargets
        busy={busy}
        render={(target, refresh) => (
          <LayoutEditor
            key={JSON.stringify([target.win.key, target.info.state.scope])}
            target={target}
            lock={lock}
            setBusy={setBusy}
            refresh={refresh}
          />
        )}
      />
      {busy && <span className="text-xs text-muted-foreground">{desktopCopy('adjusting')}</span>}
    </>
  )
}
export function openLayouts() {
  const lock = panelLock()
  return requestDeskPanel<boolean>(
    desktopCopy('layoutsTitle'),
    desktopCopy('layoutHelp'),
    () => <Layouts lock={lock} />,
    { busy: lock.busy }
  )
}
