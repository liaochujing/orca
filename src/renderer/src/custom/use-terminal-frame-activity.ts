import { useLayoutEffect, useRef, type RefObject } from 'react'
import {
  isTerminalTabActivityLive,
  type TerminalTabActivityStatus
} from '@/components/tab-bar/terminal-tabs/terminal-tab-activity-status'
import {
  getWindowParkVisible,
  subscribeWindowParkVisibility
} from '@/lib/window-activity/window-park-visibility'
import { useTerminalBorderStyle } from './terminal-border-style'
import { observeUniformFrameSweep } from './uniform-border-sweep'

// Reuse the visible tab's resolved glyph state, including title fallback on remote terminals.
export function useTerminalFrameActivity(
  tab: RefObject<HTMLElement | null>,
  activeId: string | null,
  status: TerminalTabActivityStatus
): void {
  const sweepEnabled = useTerminalBorderStyle() !== 'off'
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
      status !== 'permission' && sweepEnabled ? observeUniformFrameSweep(frame) : undefined
    const unsubscribe = subscribeWindowParkVisibility(sync)
    return () => {
      unsubscribe()
      stopMeasuring?.()
      clear()
    }
  }, [activeId, status, sweepEnabled, tab])
}
