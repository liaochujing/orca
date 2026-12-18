// Custom fork (UX-32): a secondary workspace window holds whole project trees dragged from main,
// so their headers must collapse there. Upstream drops every project-level collapse key in scoped
// windows (a repo collapsed in main must not hide a project window's one project); a workspace
// window keeps them, still without main's host-section and "all" keys.
import {
  filterCollapsedGroupsForProjectWindow,
  type ProjectWindowScope
} from '../../../shared/sidebar-list/project-window-scope'
import { isProjectSectionGroupKey } from '../../../shared/sidebar-list/sections/group-keys'

export function scopedWindowCollapse(
  scope: ProjectWindowScope,
  collapsed: ReadonlySet<string>
): Set<string> {
  const kept = filterCollapsedGroupsForProjectWindow(collapsed)
  if (scope.kind === 'workspace') {
    for (const key of collapsed) {
      if (isProjectSectionGroupKey(key)) {
        kept.add(key)
      }
    }
  }
  return kept
}
