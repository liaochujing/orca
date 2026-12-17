import { endDeskLine, holdDeskDraft, markDeskInput } from '@/custom/idle-input'
import { desktopCopy, useDeskCopy } from '@/custom/desktop-copy'
import { useAppStore } from '@/store/index'
import { panelLock } from '@/custom/desk-actions'
import { useState, useRef } from 'react'
import { toast } from 'sonner'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { resolveProtectedMultilinePasteOptionsForPane } from '@/components/terminal-pane/input/paste/terminal-agent-paste-bracketing'
import { executeTerminalPaneMenuPasteText } from '@/components/terminal-pane/input/paste/terminal-pane-menu-paste'
import { resolveTerminalInputHostPlatform } from '@/components/terminal-pane/input/terminal-input-host-platform'
import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { sendNotesToActiveAgentSession } from '@/lib/agent-session/messaging/terminal/active-agent-note-send'
import { makePaneKey } from '../../../shared/workspace-layout/stable-pane-id'
import { writeTerminalPastePtyInput } from '@/components/terminal-pane/input/paste/terminal-pty-paste-writer'
import { requestDeskPanel } from './DeskPanel'
import type { TerminalTarget } from './terminal-registry'

type Draft = { text: string; start: number; end: number; ptyId: string }
const drafts = new WeakMap<object, Draft>()
async function deliver(target: TerminalTarget, text: string, submit: boolean) {
  const { context, pane, transport } = target
  if (!target.current()) {
    throw new Error(desktopCopy('gone'))
  }
  if (
    Array.from(text).some(
      (c) => (c.charCodeAt(0) < 32 && !['\n', '\t', '\r'].includes(c)) || c.charCodeAt(0) === 127
    )
  ) {
    throw new Error(desktopCopy('controls'))
  }
  const { worktreeId, tabId } = context
  const state = useAppStore.getState()
  const key = makePaneKey(tabId, pane.leafId)
  const foreground = state.paneForegroundAgentByPaneKey[key]?.agent
  const entry = state.agentStatusByPaneKey.get(key)
  if (submit && (foreground || entry?.agentType)) {
    const result = await sendNotesToActiveAgentSession({
      worktreeId,
      prompt: text,
      noteTarget: { tabId, leafId: pane.leafId }
    })
    if (result.status !== 'sent') {
      throw new Error(desktopCopy('agentRefused'))
    }
    return
  }
  const options = resolveProtectedMultilinePasteOptionsForPane({
    isWindowsClient: true,
    hostPlatform: resolveTerminalInputHostPlatform({
      clientPlatform: 'win32',
      state,
      statuses: readRuntimeStatuses(),
      worktreeId,
      transport
    }),
    agentStatusByPaneKey: state.agentStatusByPaneKey,
    paneForegroundAgentByPaneKey: state.paneForegroundAgentByPaneKey,
    tabId,
    leafId: pane.leafId
  })
  if (
    /[\r\n\t]/.test(text) &&
    !pane.terminal.modes.bracketedPasteMode &&
    !options?.windowsInputRecordNewline &&
    !foreground &&
    !entry?.agentType
  ) {
    throw new Error(desktopCopy('multiline'))
  }
  if (!(await executeTerminalPaneMenuPasteText(context, pane, 'programmatic', text, options))) {
    throw new Error(desktopCopy('pasteError'))
  }
  if (
    submit &&
    (!target.current() || !(await writeTerminalPastePtyInput(transport, '\r', 'driving')))
  ) {
    throw new Error(desktopCopy('submitError'))
  }
}

function Editor({
  draft,
  target,
  finish,
  lock
}: {
  draft: Draft
  target: TerminalTarget
  finish: (result: boolean) => void
  lock: ReturnType<typeof panelLock>
}) {
  const word = useDeskCopy()
  const [text, setText] = useState(draft.text)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const scope = makePaneKey(target.context.tabId, target.pane.leafId)
  const remember = () => {
    if (input.current) {
      drafts.set(target.pane.terminal, {
        ptyId: target.ptyId,
        text: input.current.value,
        start: input.current.selectionStart,
        end: input.current.selectionEnd
      })
      // A kept draft keeps the terminal out of idle cleanup, even after a later /clear.
      holdDeskDraft(scope, target.ptyId, input.current.value)
    }
  }
  async function send(submit: boolean) {
    if (lock.busy() || !text.trim()) {
      return
    }
    lock.change(true)
    setBusy(true)
    setError('')
    try {
      // A sent /clear is judged by the terminal's own input path, which knows what was on the line.
      await deliver(target, text, submit)
      if (submit) {
        endDeskLine(scope)
      }
      drafts.delete(target.pane.terminal)
      holdDeskDraft(scope, target.ptyId, '')
      finish(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : word('sendError'))
      setBusy(false)
    }
    lock.change(false)
  }
  return (
    <>
      <Textarea
        ref={input}
        aria-label={word('draft')}
        className="min-h-48 resize-y"
        readOnly={busy}
        value={text}
        onFocus={(e) => {
          const saved = drafts.get(target.pane.terminal) ?? draft
          e.currentTarget.setSelectionRange(saved.start, saved.end)
        }}
        onChange={(e) => {
          markDeskInput(scope)
          remember()
          setText(e.currentTarget.value)
        }}
        onSelect={remember}
        onBlur={remember}
        onKeyDown={(e) => {
          if (
            !e.nativeEvent.isComposing &&
            e.key === 'Enter' &&
            e.ctrlKey &&
            !e.altKey &&
            !e.shiftKey
          ) {
            e.preventDefault()
            void send(false)
          }
        }}
      />
      {error && (
        <div role="alert" className="text-sm text-destructive">
          {error}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-xs text-muted-foreground">
          {Array.from(text).length} {word('characters')} · {text.split('\n').length} {word('lines')}
        </span>
        <Button variant="ghost" disabled={busy} onClick={() => finish(false)}>
          {word('keep')}
        </Button>
        <Button variant="outline" disabled={busy || !text.trim()} onClick={() => void send(true)}>
          {word('send')}
        </Button>
        <Button disabled={busy || !text.trim()} onClick={() => void send(false)}>
          {busy ? word('processing') : word('insert')}
        </Button>
      </div>
    </>
  )
}

export async function editTerminalDraft(target: TerminalTarget | null) {
  if (!target || !target.current()) {
    toast.error(desktopCopy('offline'))
    return false
  }
  const key = target.pane.terminal
  const old = drafts.get(key)
  const draft: Draft =
    old?.ptyId === target.ptyId ? old : { text: '', start: 0, end: 0, ptyId: target.ptyId }
  const lock = panelLock()
  let opened = false
  await requestDeskPanel<boolean>(
    desktopCopy('editor'),
    `${target.title} · ${desktopCopy('draftHint')}`,
    (finish) => {
      drafts.set(key, draft)
      opened = true
      return <Editor target={target} draft={draft} finish={finish} lock={lock} />
    },
    { busy: lock.busy }
  )
  return opened
}
