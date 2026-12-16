import { useMemo } from 'react'
import type { SplitPaneAccentColor } from '@/components/tab-group/panel/split-pane-accent-colors'

/** CSS variables that tint a split pane's card in its assigned accent; none outside split layouts. */
export function useSplitAccentStyle(
  hasSplitGroups: boolean,
  splitAccent: SplitPaneAccentColor | undefined
): React.CSSProperties | undefined {
  return useMemo<React.CSSProperties | undefined>(() => {
    if (!hasSplitGroups || !splitAccent) {
      return undefined
    }
    return {
      '--split-pane-accent-light': splitAccent.light,
      '--split-pane-accent-dark': splitAccent.dark
    } as React.CSSProperties
  }, [hasSplitGroups, splitAccent])
}
