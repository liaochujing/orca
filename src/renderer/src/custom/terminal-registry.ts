import { useEffect } from 'react'
import { useAppStore } from '@/store/index'
import type { ManagedPane } from '@/lib/pane-manager/pane-manager-types'
import { paneIsCoveredByNativeChat } from '@/components/terminal-pane/chat/native-chat-covered-pane'
import type { TerminalPaneMenuPasteContext } from '@/components/terminal-pane/input/paste/terminal-pane-menu-paste'
import { isWindowsDesktopClient } from '@/lib/files/os-open/windows-path-access'

const terminals = new Set<TerminalPaneMenuPasteContext>()
export function useDesktopTerminal({
  tabId,
  worktreeId,
  managerRef,
  paneTransportsRef,
  forceBracketedMultilineTextPaste,
  onPasteError
}: TerminalPaneMenuPasteContext) {
  useEffect(() => {
    if (!isWindowsDesktopClient()) {
      return
    }
    const context = {
      tabId,
      worktreeId,
      managerRef,
      paneTransportsRef,
      forceBracketedMultilineTextPaste,
      onPasteError
    }
    terminals.add(context)
    return () => {
      terminals.delete(context)
    }
  }, [
    tabId,
    worktreeId,
    managerRef,
    paneTransportsRef,
    forceBracketedMultilineTextPaste,
    onPasteError
  ])
}

export function terminalTarget(context: TerminalPaneMenuPasteContext, pane: ManagedPane) {
  const { tabId, worktreeId } = context
  const transport = context.paneTransportsRef.current.get(pane.id)
  const host = transport?.getExecutionHostId?.()
  const ptyId = transport?.getPtyId()
  if (
    !ptyId ||
    !transport ||
    !host ||
    !transport.isConnected() ||
    paneIsCoveredByNativeChat(pane)
  ) {
    return null
  }
  const tab = useAppStore.getState().tabsByWorktree[worktreeId]?.find((t) => t.id === tabId)
  const name = tab?.customTitle || tab?.title || '终端'
  const title =
    (context.managerRef.current?.getPaneCount() ?? 1) > 1 ? `${name} · 窗格 ${pane.id}` : name
  function current() {
    return (
      context.paneTransportsRef.current.get(pane.id) === transport &&
      transport?.isConnected() &&
      !transport.isHoldingInput?.() &&
      transport.getPtyId() === ptyId &&
      transport.getExecutionHostId?.() === host &&
      !paneIsCoveredByNativeChat(pane) &&
      !!context.managerRef.current
        ?.getPanes()
        .some((p) => p.terminal === pane.terminal && p.leafId === pane.leafId)
    )
  }
  return { context, transport, ptyId, pane, title, current, host }
}
export type TerminalTarget = NonNullable<ReturnType<typeof terminalTarget>>
export function liveTerminals() {
  return [...terminals].flatMap((c) =>
    (c.managerRef.current?.getPanes() ?? []).flatMap((p) => {
      const target = terminalTarget(c, p)
      return target ? [target] : []
    })
  )
}
export function targetOfPane(tabId: string, pane: ManagedPane | null) {
  if (!pane) {
    return null
  }
  for (const c of terminals) {
    if (
      c.tabId === tabId &&
      c.managerRef.current?.getPanes().some((p) => p.terminal === pane.terminal)
    ) {
      return terminalTarget(c, pane)
    }
  }
  return null
}
