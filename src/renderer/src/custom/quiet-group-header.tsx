import React from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'

// Folder groups read as quiet labels so the workspaces under them stay the focus.
export function titleClass(pinned: boolean, quiet: boolean): string {
  return pinned
    ? 'text-[13px] font-medium text-muted-foreground'
    : quiet
      ? 'text-[12px] font-semibold text-muted-foreground'
      : 'text-[13px] font-semibold'
}

/** A quiet group shows its fold state where other headers draw a glyph. */
export function chevron(collapsed: boolean): typeof ChevronDown {
  return collapsed ? ChevronRight : ChevronDown
}

export function withCount(label: string, quiet: boolean, count: number): React.ReactNode {
  return quiet && count > 0 ? (
    <>
      {label}
      <span className="ml-1.5 text-[11px] font-normal text-muted-foreground/70 tabular-nums">
        {count}
      </span>
    </>
  ) : (
    label
  )
}
