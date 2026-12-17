import React from 'react'
import { DropdownMenuCheckboxItem, DropdownMenuLabel } from '@/components/ui/dropdown-menu'
import { setSidebarPref, useSidebarPref, type SidebarPrefs } from './sidebar-prefs'
import { useSidebarCopy } from './sidebar-copy'

const keepOpen = (event: Event): void => event.preventDefault()

function PrefRow({ pref, label }: { pref: keyof SidebarPrefs; label: string }): React.JSX.Element {
  const checked = useSidebarPref(pref)
  return (
    <DropdownMenuCheckboxItem
      checked={checked}
      onCheckedChange={(next) => setSidebarPref(pref, next === true)}
      onSelect={keepOpen}
    >
      {label}
    </DropdownMenuCheckboxItem>
  )
}

/** Custom sidebar switches, appended to the sidebar's Card display menu. */
export function SidebarPrefRows(): React.JSX.Element {
  const word = useSidebarCopy()
  return (
    <div role="group" aria-label={word('sidebarSection')} className="mt-0.75">
      <DropdownMenuLabel inset>{word('sidebarSection')}</DropdownMenuLabel>
      <PrefRow pref="mergeSingleProjects" label={word('mergeSingleProjects')} />
      <PrefRow pref="miniRail" label={word('miniRail')} />
    </div>
  )
}
