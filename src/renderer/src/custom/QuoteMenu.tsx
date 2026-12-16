import { desktopCopy, useDeskCopy } from '@/custom/desktop-copy'
import { createNonSecureContextUuid } from '../../../shared/identifiers/non-secure-context-uuid'
import { toast } from 'sonner'
import { useEffect, useState } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import {
  currentWindowKey,
  focusWindowByKey,
  workspaceRefForRenderer
} from '@/lib/workspace/ownership/window-ownership-client'
import { revealTerminalPane } from '@/lib/workspace/activation/reveal-terminal-pane'
import { readTerminalClipboardSelection } from '@/components/terminal-pane/clipboard/terminal-clipboard-selection-text'
import { liveTerminals, type TerminalTarget } from './terminal-registry'
import { deskPanelOpen, requestDeskPanel } from './DeskPanel'
import { deskWindows, askWindow, type DeskQuery, type DeskTerminal } from './desk-requests'
import { editTerminalDraft } from './TerminalDraft'

const ids = new WeakMap<object, { ptyId: string; id: string }>()
function ref(t: TerminalTarget): DeskTerminal {
  let record = ids.get(t.pane.terminal)
  if (record?.ptyId !== t.ptyId) {
    record = { ptyId: t.ptyId, id: createNonSecureContextUuid() }
    ids.set(t.pane.terminal, record)
  }
  return {
    id: record.id,
    tabId: t.context.tabId,
    leafId: t.pane.leafId,
    title: t.title,
    host: t.host,
    worktreeId: workspaceRefForRenderer(t.context.worktreeId, t.host).workspaceKey
  }
}
const MAX_QUOTE = 128 * 1024
export function answerTerminalQuery(q: Extract<DeskQuery, { kind: 'terminals' | 'quote' }>) {
  const local = liveTerminals()
  if (q.kind === 'terminals') {
    return local.map(ref).filter((t) => t.host === q.host && t.worktreeId === q.worktreeId)
  }
  const target = local.find((t) => ref(t).id === q.target.id)
  if (
    !target ||
    !target.current() ||
    deskPanelOpen() ||
    !q.text?.trim() ||
    q.text.length > MAX_QUOTE
  ) {
    return false
  }
  const here = ref(target)
  if (
    here.worktreeId !== q.target.worktreeId ||
    here.host !== q.target.host ||
    here.tabId !== q.target.tabId ||
    here.leafId !== q.target.leafId
  ) {
    return false
  }
  if (
    !revealTerminalPane({
      worktreeId: target.context.worktreeId,
      tabId: here.tabId,
      leafId: here.leafId,
      executionHostId: here.host
    })
  ) {
    return false
  }
  void editTerminalDraft(target, q.text)
  return true
}
type Candidate = { key: string; label: string; target: DeskTerminal }
function Picker({ source, pick }: { source: DeskTerminal; pick: (row: Candidate) => void }) {
  const word = useDeskCopy()
  const [choices, setChoices] = useState<Candidate[] | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let stale = false
    void deskWindows()
      .then((windows) =>
        Promise.all(
          windows.map(async (win, i) => {
            const list = await askWindow(win.key, {
              kind: 'terminals',
              host: source.host,
              worktreeId: source.worktreeId
            })
            if (!Array.isArray(list)) {
              if (!stale) {
                setError(true)
              }
              return []
            }
            return list
              .filter((t) => t.id !== source.id)
              .map((target) => ({
                target,
                key: win.key,
                label:
                  win.key === currentWindowKey()
                    ? word('currentWindow')
                    : win.main
                      ? word('mainWindow')
                      : `${desktopCopy('window')} ${i + 1}`
              }))
          })
        )
      )
      .then((rows) => {
        if (!stale) {
          setChoices(rows.flat())
        }
      })
      .catch(() => {
        if (!stale) {
          setError(true)
        }
      })
    return () => {
      stale = true
    }
  }, [source, word])
  return (
    <div className="scrollbar-sleek max-h-72 overflow-auto">
      {error && <p className="text-sm text-destructive">{word('partial')}</p>}
      {!choices && !error && <p className="text-sm">{word('loading')}</p>}
      {choices?.length === 0 && <p className="text-sm">{word('missingTerminals')}</p>}
      {choices?.map(({ target, label, key }) => (
        <Button
          key={target.id}
          variant="ghost"
          className="w-full justify-start"
          onClick={() => pick({ target, label, key })}
        >
          <span className="text-xs text-muted-foreground">{label}</span>
          <span className="truncate">{target.title}</span>
          <span className="ml-auto font-mono text-xs text-muted-foreground">
            {target.tabId.slice(-6)}
          </span>
        </Button>
      ))}
    </div>
  )
}
function PasteQuote({ finish }: { finish: (value: string) => void }) {
  const word = useDeskCopy()
  const [value, setValue] = useState('')
  return (
    <>
      <Textarea
        aria-label={word('quoteText')}
        placeholder={word('quoteText')}
        className="min-h-32"
        value={value}
        onChange={(e) => setValue(e.currentTarget.value)}
      />
      {value.length > MAX_QUOTE && (
        <p role="alert" className="text-sm text-destructive">
          {word('size')}
        </p>
      )}
      <div className="flex justify-end">
        <Button disabled={!value.trim() || value.length > MAX_QUOTE} onClick={() => finish(value)}>
          {word('chooseTerminal')}
        </Button>
      </div>
    </>
  )
}

export async function quoteSelection(
  t: TerminalTarget,
  text = readTerminalClipboardSelection(t.pane.terminal)
) {
  if (!t.current()) {
    toast.error(desktopCopy('sourceChanged'))
    return
  }
  if (!text.trim()) {
    const input = await requestDeskPanel<string>(
      desktopCopy('quote'),
      desktopCopy('pasteQuote'),
      (finish) => <PasteQuote finish={finish} />
    )
    if (!input) {
      return
    }
    text = input
  }
  if (!text.trim() || text.length > MAX_QUOTE) {
    toast.error(desktopCopy('size'))
    return
  }
  const source = ref(t)
  const choice = await requestDeskPanel<Candidate>(
    desktopCopy('quote'),
    `${source.title} · ${text.length} ${desktopCopy('characters')} · ${desktopCopy('quoteHelp')}`,
    (finish) => <Picker source={source} pick={finish} />
  )
  if (!choice) {
    return
  }
  if (!t.current()) {
    toast.error(desktopCopy('sourceChanged'))
    return
  }
  const ok = await askWindow(choice.key, { kind: 'quote', target: choice.target, text })
  if (ok !== true) {
    toast.error(ok === null ? desktopCopy('noAck') : desktopCopy('targetBusy'))
  } else if (choice.key !== currentWindowKey()) {
    void focusWindowByKey(choice.key)
  }
}
