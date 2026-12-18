import { getIntlLocale } from '@/i18n/i18n'
import { useIntlLocale } from '@/i18n/use-translate'

// Copy for dragging workspaces between windows, sending them back and restoring a closed window.
const entries = {
  dropRefused: [
    '这个窗口不能再放入工作区。请把工作区卡片拖到单独弹出的工作区窗口，项目窗口、标签窗口和 Bot 窗口不接收。',
    'That window cannot take more workspaces. Drop workspace cards on a popped-out workspace window, not a project, tab or bot window.'
  ],
  dropJoin: ['松开：放到这个窗口', 'Release to move here'],
  dropBack: ['松开：放回这个窗口', 'Release to move back here'],
  dropJoinProject: [
    '松开：把这个项目的工作区都放到这个窗口',
    "Release to move this project's workspaces here"
  ],
  dropAlreadyThere: [
    '这个项目的工作区都已在这个窗口',
    "This project's workspaces are already here"
  ],
  dropGroupNoWindow: [
    '项目组不能单独开新窗口，请拖到副屏的工作区窗口上',
    'A project group cannot open a window of its own. Drop it on a secondary workspace window.'
  ],
  dropGroupNothing: [
    '这个项目组的工作区都不在这个窗口，松开不会移动',
    "None of this group's workspaces are in this window, so nothing will move."
  ],
  dropNewWindow: ['松开：在新窗口中打开', 'Release to open in a new window'],
  dropFurther: [
    '离窗口边缘太近，松开会取消。再往外拖一点，或拖到另一个 Orca 窗口上',
    'Too close to the edge to move. Drag further out or onto another Orca window.'
  ],
  dropOverlap: [
    '这里有窗口重叠，松开会取消，换个位置',
    'Windows overlap here, so nothing will move. Try another spot.'
  ],
  dropNothing: [
    '这些卡片不能从这个窗口移走（不归这个窗口、已归档或属于 Bot），松开不会移动',
    'These cards cannot leave this window (owned elsewhere, archived or a bot home).'
  ],
  dropNotMain: [
    '它属于一个项目窗口，请拖到那个项目窗口',
    'It belongs to a project window. Drop it on that window.'
  ],
  dropRefusedHint: [
    '这个窗口不接收工作区（项目、标签或 Bot 窗口）',
    'This window does not take workspaces (project, tab or bot window).'
  ],
  returnHome: ['放回主窗口，其他工作区留在这里', 'Move back to main; the rest stay here'],
  returnHomeLast: ['放回主窗口并关闭这个副窗口', 'Move back to main and close this window'],
  returnTo: ['放回', 'Move back to'],
  returnProjectWindow: ['它的项目窗口', 'its project window'],
  returnFailed: ['未能放回，请刷新后重试', 'Could not move it back. Refresh and retry.'],
  screenClosed: [
    '副屏窗口已关闭，内容回到了主窗口',
    'Secondary window closed; its workspaces returned to main'
  ],
  screenClosedBefore: [
    '上次退出前关闭了一个副屏窗口',
    'A secondary window was closed just before Orca last quit'
  ],
  screenRestore: ['恢复副屏', 'Restore window'],
  screenRestorePartial: [
    '副屏已恢复，但有工作区没能放回去，它们留在主窗口',
    'The window is back, but some workspaces could not return and stay in main.'
  ],
  screenRestoreUnplaced: [
    '副屏已恢复，但没能回到原来的位置和大小',
    'The window is back, but not at its old place and size.'
  ],
  screenRestoreFailed: [
    '未能恢复副屏，工作区可能已删除或正在移动',
    'Could not restore the window. Its workspaces may be gone or moving.'
  ]
} as const
export type DropWord = keyof typeof entries
const chinese = (key: DropWord) => entries[key][0]
const english = (key: DropWord) => entries[key][1]
export function dropCopy(key: DropWord) {
  return (getIntlLocale().startsWith('zh') ? chinese : english)(key)
}
export function useDropCopy() {
  return useIntlLocale().startsWith('zh') ? chinese : english
}
