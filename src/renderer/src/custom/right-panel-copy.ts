import { getIntlLocale } from '@/i18n/i18n'
import { useIntlLocale } from '@/i18n/use-translate'

const entries = {
  files: ['文件', 'Files'],
  changes: ['改动', 'Changes'],
  changesCount: ['项未提交改动', 'uncommitted changes']
} as const
export type RightPanelWord = keyof typeof entries
const chinese = (key: RightPanelWord) => entries[key][0]
const english = (key: RightPanelWord) => entries[key][1]
export function rightPanelCopy(key: RightPanelWord) {
  return (getIntlLocale().startsWith('zh') ? chinese : english)(key)
}
export function useRightPanelCopy() {
  return useIntlLocale().startsWith('zh') ? chinese : english
}
