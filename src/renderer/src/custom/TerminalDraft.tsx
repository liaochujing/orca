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
    throw new Error('目标终端已关闭或变更，草稿未发送。')
  }
  if (
    Array.from(text).some(
      (c) => (c.charCodeAt(0) < 32 && !['\n', '\t', '\r'].includes(c)) || c.charCodeAt(0) === 127
    )
  ) {
    throw new Error('请移除控制字符后再插入。')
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
      throw new Error('Agent 未确认提交。请先检查终端，避免重复发送。')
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
    throw new Error('当前 Shell 未启用安全的多行粘贴。请使用支持括号粘贴的终端，或改为单行。')
  }
  if (!(await executeTerminalPaneMenuPasteText(context, pane, 'programmatic', text, options))) {
    throw new Error('插入未完成，请检查目标终端。')
  }
  if (
    submit &&
    (!target.current() || !(await writeTerminalPastePtyInput(transport, '\r', 'driving')))
  ) {
    throw new Error('可能已插入文字，回车未确认。请检查终端。')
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
  const [text, setText] = useState(draft.text)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const remember = () => {
    if (input.current) {
      drafts.set(target.pane.terminal, {
        ptyId: target.ptyId,
        text: input.current.value,
        start: input.current.selectionStart,
        end: input.current.selectionEnd
      })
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
      await deliver(target, text, submit)
      drafts.delete(target.pane.terminal)
      finish(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败，请检查目标终端。')
      setBusy(false)
    }
    lock.change(false)
  }
  return (
    <>
      <Textarea
        ref={input}
        aria-label="终端草稿"
        className="min-h-48 resize-y"
        readOnly={busy}
        value={text}
        onFocus={(e) => {
          const saved = drafts.get(target.pane.terminal) ?? draft
          e.currentTarget.setSelectionRange(saved.start, saved.end)
        }}
        onChange={(e) => {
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
          {Array.from(text).length} 字 · {text.split('\n').length} 行
        </span>
        <Button variant="ghost" disabled={busy} onClick={() => finish(false)}>
          保留草稿
        </Button>
        <Button variant="outline" disabled={busy || !text.trim()} onClick={() => void send(true)}>
          发送并回车
        </Button>
        <Button disabled={busy || !text.trim()} onClick={() => void send(false)}>
          {busy ? '处理中…' : '插入终端'}
        </Button>
      </div>
    </>
  )
}

export async function editTerminalDraft(target: TerminalTarget | null, addition?: string) {
  if (!target || !target.current()) {
    toast.error('目标终端暂不可用')
    return false
  }
  const key = target.pane.terminal
  const old = drafts.get(key)
  const draft: Draft =
    old?.ptyId === target.ptyId ? old : { text: '', start: 0, end: 0, ptyId: target.ptyId }
  const lock = panelLock()
  let opened = false
  await requestDeskPanel<boolean>(
    '编辑终端输入',
    `${target.title} · 关闭后暂存草稿，发送并回车可能执行命令。`,
    (finish) => {
      if (addition) {
        draft.text = [draft.text, addition].filter(Boolean).join('\n')
        draft.start = draft.text.length
        draft.end = draft.start
      }
      drafts.set(key, draft)
      opened = true
      return <Editor target={target} draft={draft} finish={finish} lock={lock} />
    },
    { busy: lock.busy }
  )
  return opened
}
