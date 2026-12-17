import { DEFAULT_TERMINAL_INACTIVE_PANE_OPACITY } from '../../../../../../shared/terminal/appearance/terminal-pane-opacity'
import {
  NumberField,
  SettingsRow,
  SettingsSegmentedControl
} from '../../form-controls/SettingsFormControls'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { searchKeywords } from '../../search/settings-search-keywords'
import { SettingsGroupSubsection } from '../../section-layout/SettingsGroup'
import { clampNumber, resolvePaneStyleOptions } from '@/lib/terminal/appearance/terminal-theme'
import { useTranslate } from '@/i18n/use-translate'
import { isWindowsDesktopClient } from '@/lib/files/os-open/windows-path-access'
import { useTerminalBorderCopy } from '@/custom/terminal-border-copy'
import {
  parseTerminalBorderStyle,
  setTerminalBorderEffect,
  setTerminalBorderMode,
  useTerminalBorderStyle,
  type TerminalBorderDualEffect,
  type TerminalBorderMode,
  type TerminalBorderSingleEffect
} from '@/custom/terminal-border-style'
import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'

const BORDER_STYLE_KEYWORDS = [
  'border',
  'glow',
  'stream',
  'working',
  'single',
  'dual',
  'hybrid',
  'aurora',
  'titanium',
  'prism',
  'pane',
  '边框',
  '流光',
  '运行',
  '单流转',
  '双流转',
  '混合',
  '极光玻影',
  '钛金棱镜',
  '双钛金',
  '双极光'
]

function WindowsBorderStyleSettingRow(): React.JSX.Element {
  const word = useTerminalBorderCopy()
  const style = useTerminalBorderStyle()
  const { mode, effect } = parseTerminalBorderStyle(style)
  const modeDescKey =
    mode === 'dual'
      ? 'borderModeDualDesc'
      : mode === 'single'
        ? 'borderModeSingleDesc'
        : 'borderModeOffDesc'
  const singleDescKey = effect === 'aurora' ? 'borderStyleAuroraDesc' : 'borderStyleTitaniumDesc'
  const dualDescKey =
    effect === 'aurora'
      ? 'borderStyleDualAuroraDesc'
      : effect === 'hybrid'
        ? 'borderStyleDualHybridDesc'
        : 'borderStyleDualTitaniumDesc'

  return (
    <>
      <SearchableSetting
        title={word('borderStyle')}
        description={word('borderStyleDesc')}
        keywords={BORDER_STYLE_KEYWORDS}
      >
        <SettingsRow
          label={word('borderStyle')}
          description={word(modeDescKey)}
          control={
            <SettingsSegmentedControl<TerminalBorderMode>
              wrap
              ariaLabel={word('borderStyle')}
              value={mode}
              onChange={(next) => setTerminalBorderMode(next)}
              options={[
                { value: 'off', label: word('borderModeOff') },
                { value: 'single', label: word('borderModeSingle') },
                { value: 'dual', label: word('borderModeDual') }
              ]}
            />
          }
        />
      </SearchableSetting>
      {mode === 'single' ? (
        <SearchableSetting
          title={word('borderSingleEffect')}
          description={word(singleDescKey)}
          keywords={BORDER_STYLE_KEYWORDS}
        >
          <SettingsRow
            label={word('borderSingleEffect')}
            description={word(singleDescKey)}
            control={
              <SettingsSegmentedControl<TerminalBorderSingleEffect>
                wrap
                ariaLabel={word('borderSingleEffect')}
                value={effect === 'aurora' ? 'aurora' : 'titanium'}
                onChange={(next) => setTerminalBorderEffect(next)}
                options={[
                  { value: 'titanium', label: word('borderStyleTitanium') },
                  { value: 'aurora', label: word('borderStyleAurora') }
                ]}
              />
            }
          />
        </SearchableSetting>
      ) : null}
      {mode === 'dual' ? (
        <SearchableSetting
          title={word('borderDualEffect')}
          description={word(dualDescKey)}
          keywords={BORDER_STYLE_KEYWORDS}
        >
          <SettingsRow
            label={word('borderDualEffect')}
            description={word(dualDescKey)}
            control={
              <SettingsSegmentedControl<TerminalBorderDualEffect>
                wrap
                ariaLabel={word('borderDualEffect')}
                value={effect}
                onChange={(next) => setTerminalBorderEffect(next)}
                options={[
                  { value: 'titanium', label: word('borderStyleDualTitanium') },
                  { value: 'aurora', label: word('borderStyleDualAurora') },
                  { value: 'hybrid', label: word('borderStyleDualHybrid') }
                ]}
              />
            }
          />
        </SearchableSetting>
      ) : null}
    </>
  )
}

type TerminalPaneAppearanceSectionProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

export function TerminalPaneAppearanceSection({
  settings,
  updateSettings
}: TerminalPaneAppearanceSectionProps): React.JSX.Element {
  const t = useTranslate()
  const paneStyleOptions = resolvePaneStyleOptions(settings)

  return (
    <SettingsGroupSubsection
      title={t('auto.components.settings.TerminalAppearanceSection.0f6515bf50', 'Terminal panes')}
    >
      <SearchableSetting
        title={t(
          'auto.components.settings.TerminalAppearanceSection.4d8b35c479',
          'Inactive pane opacity'
        )}
        description={t(
          'auto.components.settings.TerminalAppearanceSection.db632cb50e',
          'Opacity applied to panes that are not currently active.'
        )}
        keywords={searchKeywords(
          [
            { key: 'auto.components.settings.terminal.search.846a7a1204', fallback: 'pane' },
            { key: 'auto.components.settings.terminal.search.46d99ef4bb', fallback: 'opacity' },
            { key: 'auto.components.settings.terminal.search.6c4c85ba43', fallback: 'dimming' }
          ],
          t
        )}
      >
        <NumberField
          label={t(
            'auto.components.settings.TerminalAppearanceSection.4d8b35c479',
            'Inactive pane opacity'
          )}
          description={t(
            'auto.components.settings.TerminalAppearanceSection.dimUnfocusedPanes',
            'Dim unfocused panes.'
          )}
          value={paneStyleOptions.inactivePaneOpacity}
          defaultValue={DEFAULT_TERMINAL_INACTIVE_PANE_OPACITY}
          min={0}
          max={1}
          step={0.05}
          suffix="0-1"
          onChange={(value) =>
            updateSettings({
              terminalInactivePaneOpacity: clampNumber(value, 0, 1)
            })
          }
        />
      </SearchableSetting>
      <SearchableSetting
        title={t(
          'auto.components.settings.TerminalAppearanceSection.835aad4f9d',
          'Divider thickness'
        )}
        description={t(
          'auto.components.settings.TerminalAppearanceSection.a14a427ae4',
          'Thickness of the pane divider line.'
        )}
        keywords={searchKeywords(
          [
            { key: 'auto.components.settings.terminal.search.846a7a1204', fallback: 'pane' },
            { key: 'auto.components.settings.terminal.search.781f49d942', fallback: 'divider' },
            { key: 'auto.components.settings.terminal.search.f637a7dee9', fallback: 'thickness' }
          ],
          t
        )}
      >
        <NumberField
          label={t(
            'auto.components.settings.TerminalAppearanceSection.835aad4f9d',
            'Divider thickness'
          )}
          description=""
          value={paneStyleOptions.dividerThicknessPx}
          defaultValue={3}
          min={1}
          max={32}
          step={1}
          suffix="px"
          onChange={(value) =>
            updateSettings({
              terminalDividerThicknessPx: clampNumber(value, 1, 32)
            })
          }
        />
      </SearchableSetting>
      {isWindowsDesktopClient() ? <WindowsBorderStyleSettingRow /> : null}
    </SettingsGroupSubsection>
  )
}
