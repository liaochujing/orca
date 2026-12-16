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
  ['one', '单栏', Square],
  ['columns', '左右', Columns2],
  ['rows', '上下', Rows2],
  ['three', '左一右二', PanelRight],
  ['grid', '四宫格', Grid2x2]
] as const
function Layouts({
  done,
  lock
}: {
  done: (ok: boolean) => void
  lock: ReturnType<typeof panelLock>
}) {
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
    return <p className="text-sm">请先打开项目或文件夹工作区。</p>
  }
  const scope = filter === 'project' ? initial.scope : filter === 'all' ? '*' : '@'
  const visible = book.filter((p) => p.scope === scope)
  async function run(action: () => Promise<void> | void, close = true) {
    if (lock.busy()) {
      return
    }
    lock.change(true)
    setBusy(true)
    setError('')
    setRemove('')
    try {
      if (captureLayout()?.scope !== initial?.scope) {
        throw new Error('当前工作区已变化，请重新打开布局面板')
      }
      await action()
      if (close) {
        done(true)
        toast.success('已应用布局')
      } else {
        setBook(presets())
        setName('')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '布局操作失败，请重试')
    }
    lock.change(false)
    setBusy(false)
  }
  function swap(other: string) {
    const active = captureLayout()?.shape
    if (!active || !focus || !groupIds(active.tree).includes(focus)) {
      throw new Error('分屏已变更')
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
        {options.map(([value, label, Icon]) => (
          <Button
            key={value}
            variant="outline"
            size="sm"
            onClick={() => void run(() => applyHere(shapeFor(value), true))}
          >
            <Icon />
            {label}
          </Button>
        ))}
      </div>
      {focus && groups && groups.length > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-muted-foreground">当前分屏交换到</span>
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
                    {t?.customLabel || t?.label || '空白分屏'}
                  </span>
                </Button>
              )
            })}
        </div>
      )}
      <div className="flex flex-wrap gap-2 border-t pt-3">
        {(
          [
            ['project', '当前项目'],
            ['template', '通用模板'],
            ['all', '所有项目']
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
          ? '只保存当前窗口的分屏结构和比例，其他项目也能用。'
          : filter === 'project'
            ? '保存所有正在显示同一工作区的窗口位置和分屏。'
            : '保存各窗口当前显示的工作区及其排列。应用前请打开对应项目和窗口。'}
      </p>
      <div className="flex gap-2">
        <Input
          aria-label="方案名称"
          value={name}
          maxLength={48}
          onChange={(e) => setName(e.target.value)}
          placeholder="方案名称"
        />
        <Button
          disabled={!name.trim()}
          onClick={() => void run(() => savePreset(name.trim(), scope), false)}
        >
          保存当前布局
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
                  {p.slots.length} 窗口 ·{' '}
                  {p.slots.reduce((n, s) => n + s.state.shape.tabs.length, 0)} 分屏
                </span>
              </Button>
              {remove === p.name ? (
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => void run(() => deletePreset(p), false)}
                >
                  确认删除
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`删除 ${p.name}`}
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
          撤销分屏调整
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={!hasUndo()}
          onClick={() => void run(undoPreset)}
        >
          撤销窗口方案
        </Button>
        {busy && <span className="text-xs text-muted-foreground">正在调整…</span>}
      </div>
    </fieldset>
  )
}
export function openLayouts() {
  const lock = panelLock()
  return requestDeskPanel<boolean>(
    '窗口与分屏布局',
    '点选即可应用。分屏变少时标签会合并，新增分屏优先复用现有标签。',
    (done) => <Layouts lock={lock} done={done} />,
    { busy: lock.busy }
  )
}
