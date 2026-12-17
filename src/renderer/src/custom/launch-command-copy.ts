import type { SettingsSearchEntry } from '@/components/settings/search/settings-search'
import { getIntlLocale } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { useIntlLocale } from '@/i18n/use-translate'
import type { LaunchCommandError, LaunchCommandOs } from './launch-commands'

export const LAUNCH_COMMANDS_SETTINGS_SECTION_ID = 'custom-launch-commands'

const entries = {
  sectionTitle: ['「+」菜单账号启动项', 'Launch commands in the + menu'],
  sectionDescription: [
    '在「+」菜单里一键打开新终端标签，并像手动输入一样执行下面的命令。命令在当前工作区所在主机的 shell 里运行，在 Orca 新建终端里能手动运行的 alias 或脚本这里也能用。配置只保存在本机。',
    'Open a new terminal tab from the + menu and run the command below as if typed manually. It runs in the shell on the workspace host, so any alias or script you can run by hand in a new Orca terminal works here. This list is saved on this computer only.'
  ],
  nameLabel: ['名称（例如 Claude C）', 'Name (e.g. Claude C)'],
  commandLabel: ['命令（例如 claude-c-skip）', 'Command (e.g. claude-c-skip)'],
  commandHint: [
    '原样输入并回车，只能一行，不要写入密钥。请填 alias 或脚本名；直接写 claude、codex 这类智能体命令时，Orca 可能按智能体启动处理。',
    'Typed as-is and submitted with Enter; single line only; do not put secrets here. Use an alias or script name: a bare agent command such as claude or codex may be launched as that agent.'
  ],
  iconLabel: ['图标（基础智能体）', 'Icon (base agent)'],
  iconHint: [
    '仅用于显示图标，不改变启动方式',
    'Only sets the icon; does not change how the command runs.'
  ],
  osLabel: ['显示在', 'Show on'],
  osAny: ['全部', 'All'],
  osPosix: [
    '仅类 Unix shell（WSL、Linux、Git Bash、macOS）',
    'Unix-like shells only (WSL, Linux, Git Bash, macOS)'
  ],
  osWin32: ['仅 Windows PowerShell、cmd', 'Windows PowerShell and cmd only'],
  add: ['添加启动项', 'Add launch command'],
  edit: ['编辑', 'Edit'],
  delete: ['删除', 'Delete'],
  save: ['保存', 'Save'],
  cancel: ['取消', 'Cancel'],
  empty: ['还没有配置账号启动项。', 'No launch commands configured yet.'],
  errorEmptyLabel: ['名称不能为空', 'Name cannot be empty'],
  errorEmptyCommand: ['命令不能为空', 'Command cannot be empty'],
  errorInvalidCommandChars: [
    '命令只能是一行，不能含控制字符',
    'Command must be a single line without control characters'
  ],
  errorCommandTooLong: ['命令过长（最多 512 字节）', 'Command is too long (max 512 bytes)'],
  saveFailed: ['未能保存启动项', 'Could not save launch commands'],
  launchFailed: [
    '未能打开启动项终端，请确认当前工作区所在主机已连接',
    "Couldn't open the launch command terminal. Check that the workspace host is connected."
  ]
} as const

export type LaunchCommandCopyKey = keyof typeof entries

export function launchCommandCopy(key: LaunchCommandCopyKey): string {
  return entries[key][getIntlLocale().startsWith('zh') ? 0 : 1]
}

export function useLaunchCommandCopy(): (key: LaunchCommandCopyKey) => string {
  const index = useIntlLocale().startsWith('zh') ? 0 : 1
  return (key) => entries[key][index]
}

export function launchCommandOsCopyKey(os: LaunchCommandOs): LaunchCommandCopyKey {
  if (os === 'posix') {
    return 'osPosix'
  }
  if (os === 'win32') {
    return 'osWin32'
  }
  return 'osAny'
}

export function launchCommandErrorCopyKey(error: LaunchCommandError): LaunchCommandCopyKey {
  switch (error) {
    case 'empty-label':
      return 'errorEmptyLabel'
    case 'empty-command':
      return 'errorEmptyCommand'
    case 'invalid-command-chars':
      return 'errorInvalidCommandChars'
    case 'command-too-long':
      return 'errorCommandTooLong'
  }
}

export const getLaunchCommandsSearchEntry = createLocalizedCatalog((): SettingsSearchEntry => {
  const index = getIntlLocale().startsWith('zh') ? 0 : 1
  return {
    targetSectionId: LAUNCH_COMMANDS_SETTINGS_SECTION_ID,
    title: entries.sectionTitle[index],
    description: entries.sectionDescription[index],
    keywords: ['账号', '启动', '启动项', '别名', 'claude', 'launch', 'account', 'alias', 'wsl']
  }
})
