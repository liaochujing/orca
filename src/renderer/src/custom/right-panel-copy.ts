import { getIntlLocale } from '@/i18n/i18n'
import { useIntlLocale } from '@/i18n/use-translate'

const entries = {
  files: ['文件', 'Files'],
  changes: ['改动', 'Changes'],
  changesCount: ['项未提交改动', 'uncommitted changes'],
  openInVsCode: ['在 VS Code 中打开', 'Open in VS Code'],
  revealExplorer: ['在资源管理器中显示', 'Reveal in File Explorer'],
  copyWslPath: ['复制 WSL 路径', 'Copy WSL Path'],
  copyWindowsPath: ['复制 Windows 路径', 'Copy Windows Path'],
  insertTerminal: ['插入到当前终端', 'Insert into Active Terminal'],
  noTerminal: ['此工作区没有活动终端', 'No active terminal in this workspace'],
  terminalOtherHost: ['活动终端与此文件不在同一主机', 'The active terminal runs on another host'],
  shellUnknown: [
    '无法确认该终端的 Shell 类型，请改用复制路径',
    "Can't tell which shell this terminal runs; copy the path instead"
  ],
  insertUnsafe: [
    '此路径无法在该终端安全输入，请改用复制路径',
    'This path cannot be typed safely in that shell; copy it instead'
  ],
  noDistro: ['无法确定 WSL 发行版', 'Could not determine the WSL distribution'],
  copied: ['已复制', 'Copied'],
  copyFailed: ['复制失败', 'Copy failed'],
  doubleClickOpen: ['双击文件打开方式', 'Double-click opens files in'],
  openWithVsCode: ['VS Code', 'VS Code'],
  openWithOrca: ['Orca 编辑器', 'Orca editor'],
  sessionChanges: ['本次改动', 'Uncommitted'],
  untracked: ['未跟踪', 'untracked'],
  untrackedSummary: ['另有', 'Plus'],
  untrackedFiles: ['个未跟踪文件，', 'untracked files,'],
  mostIn: ['多在', 'mostly in'],
  allPrefix: ['全部', 'All'],
  allSuffix: ['项 →', '→'],
  copyPath: ['复制路径', 'Copy Path'],
  dotfilesHidden: ['已隐藏点号文件', 'Dotfiles hidden'],
  show: ['显示', 'Show'],
  panelMode: ['右栏显示方式', 'Right panel'],
  docked: ['常驻', 'Docked'],
  floating: ['浮窗', 'Floating'],
  hidden: ['隐藏', 'Hidden'],
  modeHint: ['右键可选择常驻、浮窗或隐藏', 'Right-click for docked, floating or hidden'],
  pinDocked: ['固定为常驻', 'Dock the panel']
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
