import type { IBuffer } from '@xterm/xterm'
import { getTerminalBufferPositionForMouseEvent } from '@/components/terminal-pane/input/pointer/terminal-mouse-buffer-position'
import { formatTerminalSelection } from '@/components/terminal-pane/clipboard/terminal-clipboard-selection-text'
import type { TerminalTarget } from './terminal-registry'

type Cell = { x: number; y: number }
export const MAX_QUOTE = 128 * 1024

// A mouse-reporting TUI highlights its own cells without creating an xterm selection.
export function draggedText(buffer: IBuffer, a: Cell, b: Cell): string {
  const [start, end] = a.y < b.y || (a.y === b.y && a.x <= b.x) ? [a, b] : [b, a]
  let text = ''
  for (let y = start.y; y <= end.y; y++) {
    const line = buffer.getLine(y - 1)
    if (!line) {
      return ''
    }
    if (y !== start.y && !line.isWrapped) {
      text += '\n'
    }
    let left = y === start.y ? start.x - 1 : 0
    if (left > 0 && line.getCell(left)?.getWidth() === 0) {
      left--
    }
    text += line.translateToString(true, left, y === end.y ? end.x : undefined)
    if (text.length > MAX_QUOTE) {
      return ''
    }
  }
  return text.replaceAll('\u00a0', ' ')
}

let drag: { source: TerminalTarget; text: string; cancel: () => void } | undefined

export function trackQuoteDrag(source: TerminalTarget, down: MouseEvent) {
  const { terminal } = source.pane
  const start = getTerminalBufferPositionForMouseEvent(terminal, down)
  if (!start || !(down.target instanceof Node) || !terminal.element?.contains(down.target)) {
    return
  }
  drag?.cancel()
  const buffer = terminal.buffer.active
  const { viewportY } = buffer
  const { cols } = terminal
  const controller = new AbortController()
  const options = { capture: true, signal: controller.signal }
  const cancel = () => {
    controller.abort()
    clearTimeout(timer)
    drag = undefined
  }
  const timer = setTimeout(cancel, 30_000)
  const pending = { source, text: '', cancel }
  drag = pending
  window.addEventListener('blur', cancel, { signal: controller.signal })
  window.addEventListener('wheel', cancel, { ...options, passive: true })
  window.addEventListener(
    'mousedown',
    (e) => {
      if (
        e.button !== 2 ||
        !(e.target instanceof Node) ||
        !source.pane.container.contains(e.target)
      ) {
        cancel()
      }
    },
    options
  )
  window.addEventListener(
    'keydown',
    (e) => {
      if (!['Control', 'Shift'].includes(e.key) && !(e.ctrlKey && e.shiftKey && e.key === 'F4')) {
        cancel()
      }
    },
    options
  )
  window.addEventListener(
    'mouseup',
    (up) => {
      const end = getTerminalBufferPositionForMouseEvent(terminal, up)
      if (
        up.button !== 0 ||
        !end ||
        !source.current() ||
        terminal.buffer.active !== buffer ||
        terminal.cols !== cols ||
        buffer.viewportY !== viewportY ||
        (start.x === end.x && start.y === end.y) ||
        Math.hypot(up.clientX - down.clientX, up.clientY - down.clientY) < 4
      ) {
        cancel()
        return
      }
      // Snapshot before the TUI can repaint on release. Never read or write the OS clipboard.
      const text =
        terminal.getSelection() ||
        (terminal.modes.mouseTrackingMode !== 'none' ? draggedText(buffer, start, end) : '')
      if (!text.trim() || text.length > MAX_QUOTE) {
        cancel()
        return
      }
      pending.text = formatTerminalSelection(text)
    },
    { ...options, once: true }
  )
}

export function takeQuoteDrag(target: TerminalTarget): string {
  const saved = drag
  saved?.cancel()
  return saved && saved.source.pane.terminal === target.pane.terminal && saved.source.current()
    ? saved.text
    : ''
}

export function clearQuoteDrag() {
  drag?.cancel()
}
