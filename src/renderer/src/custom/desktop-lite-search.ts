import type { SettingsSearchEntry } from '@/components/settings/search/settings-search'
import { getIntlLocale } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { desktopLiteAvailable } from './desktop-lite'

export const getDesktopLiteEntries = createLocalizedCatalog((): SettingsSearchEntry[] => {
  if (!desktopLiteAvailable) {
    return []
  }
  const zh = getIntlLocale().startsWith('zh')
  return [
    {
      title: zh ? '桌面轻量模式' : 'Desktop lite mode',
      description: zh
        ? '重启本机 Orca 后生效。隐藏 Bots，按需加载插件市场和端口列表，暂停 PR 和 CI 后台刷新。'
        : 'Takes effect after restarting Orca on this computer. Hides Bots, loads the plugin catalog and ports on demand, and pauses background PR and CI refreshes.',
      keywords: ['lite', 'performance', 'GitHub', 'Bots', '插件', '端口', '性能']
    }
  ]
})
