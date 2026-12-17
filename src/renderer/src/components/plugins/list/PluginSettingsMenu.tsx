import { desktopLite } from '@/custom/desktop-lite'
import { Ellipsis, FolderCog, Globe } from 'lucide-react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { Button } from '../../ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '../../ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'
import { PluginAddMenu } from './PluginAddMenu'

/** Set-once plugin preferences, kept out of the catalog's way. */
export function PluginSettingsMenu({
  featureEnabled,
  suggestionsEnabled,
  onToggleSuggestions,
  autoUpdateEnabled,
  onToggleAutoUpdate,
  open,
  onOpenChange,
  onSources,
  onDevelopment,
  railPage = false
}: {
  featureEnabled: boolean
  suggestionsEnabled: boolean
  onToggleSuggestions: () => void
  autoUpdateEnabled: boolean
  onToggleAutoUpdate: () => void
  open: boolean
  onOpenChange: (open: boolean) => void
  onSources: () => void
  onDevelopment: () => void
  /** Rail page header sizing: a ghost icon like the other pages' "…". */
  railPage?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const zh = useIntlLocale().startsWith('zh')
  const label = t('auto.components.settings.PluginSettingsMenu.label', 'Plugin settings')
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant={railPage ? 'ghost' : 'outline'}
              size={railPage ? 'icon-toolbar' : 'icon-sm'}
              aria-label={label}
            >
              <Ellipsis className={railPage ? 'size-4' : undefined} />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side={railPage ? 'bottom' : 'top'} sideOffset={railPage ? 6 : 4}>
          {label}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuCheckboxItem
          checked={suggestionsEnabled}
          onCheckedChange={onToggleSuggestions}
          onSelect={(event) => event.preventDefault()}
        >
          {t(
            'auto.components.settings.PluginsSettingsSection.fileTypeSuggestionsLabel',
            'Suggest plugins for unknown files'
          )}
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={!desktopLite && autoUpdateEnabled}
          disabled={!featureEnabled || desktopLite}
          onCheckedChange={onToggleAutoUpdate}
          onSelect={(event) => event.preventDefault()}
          className="items-start"
        >
          <span className="min-w-0">
            <span className="block">
              {t(
                'auto.components.settings.PluginSettingsMenu.autoUpdateLabel',
                'Update plugins automatically'
              )}
            </span>
            <span className="block text-muted-foreground">
              {desktopLite
                ? zh
                  ? '桌面轻量模式已暂停自动更新'
                  : 'Automatic updates are paused in desktop lite mode'
                : t(
                    'auto.components.settings.PluginSettingsMenu.autoUpdateHint',
                    'Asks again only for new access'
                  )}
            </span>
          </span>
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!featureEnabled} onSelect={onSources}>
          <Globe />
          {t('auto.components.settings.PluginAddMenu.sources', 'Catalog sources…')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onDevelopment}>
          <FolderCog />
          {t('auto.components.settings.PluginSettingsMenu.development', 'Development folders…')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The Plugins header: the rare ways to add a plugin, then its set-once settings. */
export function PluginsHeaderActions({
  onAdd,
  ...menu
}: React.ComponentProps<typeof PluginSettingsMenu> & {
  onAdd: (kind: 'local-path' | 'git') => void
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-1.5">
      <PluginAddMenu disabled={!menu.featureEnabled} onChoose={onAdd} railPage={menu.railPage} />
      <PluginSettingsMenu {...menu} />
    </div>
  )
}
