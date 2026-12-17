import type React from 'react'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import { SearchableSetting } from '@/components/settings/section-layout/SearchableSetting'
import { SettingsSwitchRow } from '@/components/settings/form-controls/SettingsFormControls'
import { getDesktopLiteEntries } from './desktop-lite-search'

/** The Windows lite-mode switch in Settings → Appearance → Interface. */
export function DesktopLiteSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}): React.JSX.Element | null {
  const lite = getDesktopLiteEntries()[0]
  if (!lite) {
    return null
  }
  return (
    <SearchableSetting title={lite.title} description={lite.description} keywords={lite.keywords}>
      <SettingsSwitchRow
        label={lite.title}
        description={lite.description}
        checked={settings.windowsDesktopLite !== false}
        onChange={() =>
          updateSettings({ windowsDesktopLite: settings.windowsDesktopLite === false })
        }
      />
    </SearchableSetting>
  )
}
