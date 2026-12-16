import { desktopCopy, useDeskCopy } from '@/custom/desktop-copy'
import { panelLock } from '@/custom/desk-actions'
import { useState } from 'react'
import { toast } from 'sonner'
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
import { useAppStoreEntry, useAppStoreKey } from '@/store/use-app-store-keys'
import { requestDeskPanel } from './DeskPanel'
import { groupIds, rebind, shapeFor } from './layout-model'
import { captureLayout } from './desk-layout'
import {
  presets,
  savePreset,
  applyPreset,
  deletePreset,
  previousHere,
  applyHere,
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
function Layouts({
  done,
  lock
}: {
  done: (ok: boolean) => void
  lock: ReturnType<typeof panelLock>
}) {
  const word = useDeskCopy()
  const [name, setName] = useState('')
  const [filter, setFilter] = useState<'project' | 'template' | 'all'>('project')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [remove, setRemove] = useState('')
  const [book, setBook] = useState(presets)
  const [initial] = useState(captureLayout)
  const id = useAppStoreKey('activeWorktreeId') ?? ''
  const tabs = useAppStoreEntry('unifiedTabsByWorktree', id)
  const focus = useAppStoreEntry('activeGroupIdByWorktree', id)
  const groups = useAppStoreEntry('groupsByWorktree', id)
  const undo = previousHere()
  if (!initial) {
    return <p className="text-sm">{word('openFirst')}</p>
  }
  const scope = filter === 'project' ? initial.scope : filter === 'all' ? '*' : '@'
  const visible = book.filter((p) => p.scope === scope)
  async function run(action: () => Promise<void> | void, close = true) {
    if (lock.busy()) {
      return
    }
    if (captureLayout()?.scope !== initial?.scope) {
      setError(word('changedLayout'))
      return
    }
    lock.change(true)
    setBusy(true)
    setError('')
    setRemove('')
    try {
      await action()
      if (close) {
        done(true)
        toast.success(word('applied'))
      } else {
        setBook(presets())
        setName('')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : word('layoutFailed'))
    }
    lock.change(false)
    setBusy(false)
  }
  function swap(other: string) {
    const active = captureLayout()?.shape
    if (!active || !focus || !groupIds(active.tree).includes(focus)) {
      throw new Error(word('paneChanged'))
    }
    const before = groupIds(active.tree)
    const after = before.map((key) => (key === focus ? other : key === other ? focus : key))
    return applyHere(
      {
        tree: rebind(active.tree, after),
        tabs: after.map((key) => active.tabs[before.indexOf(key)]!)
      },
      true
    )
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <div className="flex flex-wrap gap-1">
        {options.map(([value, Icon]) => (
          <Button
            key={value}
            variant="outline"
            size="sm"
            onClick={() => void run(() => applyHere(shapeFor(value), true))}
          >
            <Icon />
            {word(value)}
          </Button>
        ))}
      </div>
      {focus && groups && groups.length > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-muted-foreground">{word('swap')}</span>
          {groups
            .filter((g) => g.id !== focus)
            .map((g) => {
              const t = tabs?.find((tab) => tab.id === g.activeTabId)
              return (
                <Button
                  key={g.id}
                  size="sm"
                  variant="secondary"
                  onClick={() => void run(() => swap(g.id))}
                >
                  <ArrowLeftRight />
                  <span className="max-w-36 truncate">
                    {t?.customLabel || t?.label || word('empty')}
                  </span>
                </Button>
              )
            })}
        </div>
      )}
      <div className="flex flex-wrap gap-2 border-t pt-3">
        {(
          [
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
              setRemove('')
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {filter === 'template'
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
          onClick={() => void run(() => savePreset(name.trim(), scope), false)}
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
                onClick={() => void run(() => applyPreset(p))}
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
                  onClick={() => void run(() => deletePreset(p), false)}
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
          onClick={() => undo && void run(() => applyHere(undo, false))}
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
        {busy && <span className="text-xs text-muted-foreground">{desktopCopy('adjusting')}</span>}
      </div>
    </fieldset>
  )
}
export function openLayouts() {
  const lock = panelLock()
  return requestDeskPanel<boolean>(
    desktopCopy('layoutsTitle'),
    desktopCopy('layoutHelp'),
    (done) => <Layouts lock={lock} done={done} />,
    { busy: lock.busy }
  )
}
