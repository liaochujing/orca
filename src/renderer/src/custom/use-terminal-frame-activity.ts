import { useLayoutEffect, useRef, type RefObject } from 'react'
import {
  isTerminalTabActivityLive,
  type TerminalTabActivityStatus
} from '@/components/tab-bar/terminal-tabs/terminal-tab-activity-status'
import {
  getWindowParkVisible,
  subscribeWindowParkVisibility
} from '@/lib/window-activity/window-park-visibility'

// Chromium snaps a fractional border to device pixels. Only remeasure when the frame resizes.
function observeFrameStroke(frame: HTMLElement): () => void {
  const stroke = '--win-frame-stroke'
  const observer = new ResizeObserver(() => {
    const width = getComputedStyle(frame).borderTopWidth
    if (frame.style.getPropertyValue(stroke) !== width) {
      frame.style.setProperty(stroke, width)
    }
  })
  observer.observe(frame)
  return () => {
    observer.disconnect()
    frame.style.removeProperty(stroke)
  }
}

// Reuse the visible tab's resolved glyph state, including title fallback on remote terminals.
export function useTerminalFrameActivity(
  tab: RefObject<HTMLElement | null>,
  activeId: string | null,
  status: TerminalTabActivityStatus
): void {
  const liveTab = useRef<string | null>(null)
  useLayoutEffect(() => {
    const finished = status === 'done' && liveTab.current === activeId
    liveTab.current = null
    if (!activeId || (!finished && !isTerminalTabActivityLive(status))) {
      return
    }
    const frame = tab.current?.closest<HTMLElement>('[data-active-terminal-surface]')
    if (!frame) {
      return
    }
    const clear = () => {
      delete frame.dataset.winPaneActivity
    }
    if (finished) {
      if (!getWindowParkVisible()) {
        return
      }
      frame.dataset.winPaneActivity = 'done'
      const timer = window.setTimeout(clear, 900)
      return () => {
        window.clearTimeout(timer)
        clear()
      }
    }
    const sync = () => {
      if (getWindowParkVisible()) {
        liveTab.current = activeId
        frame.dataset.winPaneActivity = status === 'permission' ? 'waiting' : 'working'
      } else {
        liveTab.current = null
        clear()
      }
    }
    sync()
    const stopMeasuring =
      status !== 'permission' && frame.hasAttribute('data-split-group')
        ? observeFrameStroke(frame)
        : undefined
    const unsubscribe = subscribeWindowParkVisibility(sync)
    return () => {
      unsubscribe()
      stopMeasuring?.()
      clear()
    }
  }, [activeId, status, tab])
}
