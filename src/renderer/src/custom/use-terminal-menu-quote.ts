import { useEffect, useRef } from 'react'
import { readTerminalClipboardSelection } from '@/components/terminal-pane/clipboard/terminal-clipboard-selection-text'
import type { ManagedPane } from '@/lib/pane-manager/pane-manager-types'
import { isWindowsDesktopClient } from '@/lib/files/os-open/windows-path-access'
import { startQuote } from './desk-actions'
import { targetOfPane, type TerminalTarget } from './terminal-registry'
import { clearQuoteDrag, takeQuoteDrag, trackQuoteDrag } from './terminal-quote-drag'

type Selection = { source: TerminalTarget; text: string }

function capture(tabId: string, pane: ManagedPane | null): Selection | null {
  if (!pane || !isWindowsDesktopClient()) {
    return null
  }
  const source = targetOfPane(tabId, pane)
  if (!source) {
    return null
  }
  const drag = takeQuoteDrag(source)
  const text = readTerminalClipboardSelection(pane.terminal) || drag
  return text ? { source, text } : null
}

// A TUI may redraw between the right button press and the menu item click.
export function useTerminalMenuQuote(tabId: string, open: boolean) {
  const pressed = useRef<Selection | null>(null)
  const selected = useRef<Selection | null>(null)
  const expiry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    if (!open) {
      selected.current = null
    }
    return () => clearTimeout(expiry.current)
  }, [open])

  function begin(pane: ManagedPane | null, event: MouseEvent) {
    if (!pane || event.ctrlKey || event.altKey || event.metaKey || !isWindowsDesktopClient()) {
      return
    }
    const source = targetOfPane(tabId, pane)
    if (source) {
      trackQuoteDrag(source, event)
    }
  }

  function press(pane: ManagedPane | null) {
    clearTimeout(expiry.current)
    pressed.current = capture(tabId, pane)
    if (pressed.current) {
      expiry.current = setTimeout(() => {
        pressed.current = null
      }, 2000)
    }
  }

  function show(pane: ManagedPane | null) {
    clearTimeout(expiry.current)
    const pending = pressed.current
    pressed.current = null
    selected.current =
      pending && pending.source.pane.terminal === pane?.terminal && pending.source.current()
        ? pending
        : capture(tabId, pane)
  }

  function quote(target: TerminalTarget) {
    const saved = selected.current
    selected.current = null
    if (saved && saved.source.pane.terminal === target.pane.terminal) {
      startQuote(saved.source, saved.text)
    } else {
      startQuote(target)
    }
  }
  return { begin, press, show, quote, clear: clearQuoteDrag }
}
