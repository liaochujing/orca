import React from 'react'
import WorktreeCard from '@/components/sidebar/workspace-card/surface/WorktreeCard'
import { MergedProjectScope, type MergedProject } from './merged-project-rows'

/** Upstream's WorktreeCard for a sidebar row, inside its merged project's scope when the row has one. */
export function MergedWorktreeCard({
  merged,
  ...cardProps
}: React.ComponentProps<typeof WorktreeCard> & {
  merged: MergedProject | undefined
}): React.JSX.Element {
  return (
    <MergedProjectScope merged={merged}>
      <WorktreeCard {...cardProps} />
    </MergedProjectScope>
  )
}
