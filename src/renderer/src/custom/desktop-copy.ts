import { getIntlLocale } from '@/i18n/i18n'
import { useIntlLocale } from '@/i18n/use-translate'

const entries = {
  localHost: ['本机', 'Local'],
  remoteHost: ['远程', 'Remote'],
  overview: ['总览', 'Overview'],
  layout: ['布局', 'Layouts'],
  nextTask: ['下一项', 'Next waiting agent'],
  queue: ['队列', 'Queue'],
  back: ['返回', 'Return'],
  attention: ['待处理', 'Needs you'],
  working: ['运行中', 'Working'],
  idle: ['空闲', 'Idle'],
  done: ['已完成', 'Done'],
  active: ['活动中', 'Active'],
  monitor: ['监控中', 'Monitoring'],
  failed: ['失败', 'Failed'],
  stopped: ['已中断', 'Interrupted'],
  unknown: ['状态待确认', 'Unconfirmed'],
  now: ['刚刚', 'Just now'],
  window: ['窗口', 'Window'],
  windows: ['个窗口', 'windows'],
  pane: ['分屏', 'Pane'],
  panes: ['个分屏', 'panes'],
  current: ['当前', 'Current'],
  empty: ['空白分屏', 'Empty pane'],
  untitled: ['未命名标签', 'Untitled tab'],
  terminal: ['终端', 'Terminal'],
  currentWindow: ['当前窗口', 'This window'],
  mainWindow: ['主窗口', 'Main window'],
  moved: ['标签已移动', 'Tab moved'],
  checkMove: [
    '请检查窗口状态。只能移到该工作区支持的目标窗口。',
    'Check the destination. Choose a window of this workspace.'
  ],
  moveFailed: ['标签移动失败', 'Could not move tab'],
  retryWindows: ['读取窗口失败，正在重试…', 'Could not read windows. Retrying…'],
  loading: ['正在读取窗口…', 'Reading windows…'],
  loadingAll: ['正在读取各窗口…', 'Reading all windows…'],
  cancelMove: ['取消移动', 'Cancel move'],
  move: ['移动标签', 'Move tab'],
  pickWindow: ['请选择目标窗口', 'Choose a destination'],
  selectTab: ['先选择要移动的标签。', 'Choose the tab to move.'],
  moveHere: ['移到此处', 'Move here'],
  inactive: ['没有活动工作区', 'No active workspace'],
  windowRetry: ['窗口未响应，正在重试…', 'Window unavailable. Retrying…'],
  overviewTitle: ['多屏总览', 'Mission Control'],
  overviewMenu: ['多屏总览…', 'Mission Control…'],
  overviewHelp: [
    '点击标签或按 1–9 定位分屏。拖动标签到同一项目的其他窗口，按 Esc 退出。',
    'Click a tab or press 1–9 to jump to a pane. Drag a tab to another window of the same workspace. Esc closes this view.'
  ],
  viewWindow: ['查看窗口', 'View window'],
  loadingError: [
    '有窗口未响应，将自动刷新。',
    'Some windows did not respond. Refreshing automatically.'
  ],
  noSessions: ['没有匹配的会话', 'No matching sessions'],
  tasks: ['Agent 队列', 'Agent queue'],
  tasksHelp: [
    '待处理按等待时间排序。选择会话可直接定位，返回键会保留最初的位置。',
    'Longest waits come first. Select a session to open it. Return takes you back to your starting point.'
  ],
  changed: ['当前位置已改变，请重试', 'Selection changed. Try again.'],
  noResponse: [
    '有窗口未响应，请打开队列查看。',
    'Some windows did not respond. Open the queue to check.'
  ],
  noMore: ['没有其他待处理的 Agent', 'No other agents need you'],
  unavailable: ['无法读取窗口状态', 'Could not read window status'],
  noBack: ['没有可返回的位置', 'No previous location'],
  busy: [
    '目标窗口忙或标签已变更，请重新打开总览。',
    'The window is busy or the tab changed. Reopen the overview.'
  ],
  manualFocus: [
    '已定位标签，请切换到目标窗口。',
    'Tab selected. Switch to the destination window.'
  ],
  missingTerminals: [
    '同一工作区中没有其它在线终端。请先打开目标终端。',
    'No other live terminals here. Open another terminal in this workspace first.'
  ],
  partial: [
    '部分窗口未响应，请稍后重新打开。',
    'Some windows did not respond. Reopen this menu to retry.'
  ],
  size: ['请选择非空文本，最多 128 K 字符', 'Select up to 128K characters'],
  quote: ['引用到其他终端', 'Quote in another terminal'],
  pasteQuote: [
    '未检测到选区。可在下方粘贴要引用的文字，或按 Esc 返回终端重新选择。',
    'No selection found. Paste the text below or press Esc to select it in the terminal.'
  ],
  quoteText: ['要引用的文字', 'Text to quote'],
  chooseTerminal: ['选择目标终端', 'Choose destination terminal'],
  quoteMenu: ['引用到其他终端…', 'Quote in another terminal…'],
  quoteHelp: ['追加到目标草稿，不会自动发送', 'Append to the destination draft without sending'],
  sourceChanged: ['来源已变更，请重新选择', 'Source changed. Select again.'],
  noAck: ['未收到确认，请检查目标草稿。', 'No confirmation. Check the destination draft.'],
  targetBusy: ['终端已变更或正在编辑，请稍后重试。', 'Terminal changed or busy. Try again.'],
  editor: ['编辑终端输入', 'Edit terminal input'],
  editMenu: ['编辑终端输入…', 'Edit terminal input…'],
  draft: ['终端草稿', 'Terminal draft'],
  keep: ['保留草稿', 'Keep draft'],
  send: ['发送并回车', 'Send with Enter'],
  processing: ['处理中…', 'Working…'],
  insert: ['插入终端', 'Insert into terminal'],
  characters: ['字', 'characters'],
  lines: ['行', 'lines'],
  draftHint: [
    '关闭后暂存草稿，发送并回车可能执行命令。',
    'Closing keeps the draft in memory. Sending with Enter can run commands.'
  ],
  offline: ['目标终端暂不可用', 'Terminal unavailable'],
  gone: ['目标终端已关闭或变更，草稿未发送。', 'Terminal closed or changed. Draft kept.'],
  controls: ['请移除控制字符后再插入。', 'Remove control characters before inserting.'],
  agentRefused: [
    'Agent 未确认提交。请先检查终端，避免重复发送。',
    'Agent did not confirm. Check the terminal before retrying.'
  ],
  multiline: [
    '当前 Shell 未启用安全的多行粘贴。请使用支持括号粘贴的终端，或改为单行。',
    'Use a shell with bracketed paste enabled or enter a single line.'
  ],
  pasteError: ['插入未完成，请检查目标终端。', 'Insertion incomplete. Check the terminal.'],
  submitError: [
    '可能已插入文字，回车未确认。请检查终端。',
    'Text may have been inserted. Check the terminal before pressing Enter.'
  ],
  sendError: ['发送失败，请检查目标终端。', 'Send failed. Check the destination.'],
  insertPath: ['插入 WSL 路径', 'Insert WSL path'],
  confirmPath: [
    '请确认转换结果。插入后由你按回车执行。',
    'Check the converted paths. Press Enter in the terminal to run.'
  ],
  upload: ['仍按原方式上传', 'Upload instead'],
  cd: ['插入 cd 命令', 'Insert cd command'],
  path: ['插入路径', 'Insert path'],
  pastePath: ['粘贴为 WSL 路径…', 'Paste as WSL path…'],
  explore: ['在资源管理器中打开当前目录', 'Open current directory in File Explorer'],
  noDirectory: ['无法在资源管理器中打开当前目录', 'Could not open this directory in File Explorer'],
  absolutePath: [
    '请复制绝对路径或同一 WSL 发行版的文件',
    'Copy an absolute path or a file in this WSL distribution'
  ],
  directoryChanged: ['目录不可用或终端已切换', 'Directory unavailable or terminal changed'],
  pasteFailed: ['无法粘贴，检查终端和路径后重试', 'Check the terminal and path and try again'],
  dropChanged: ['终端已切换，未插入目录', 'Terminal changed. Directory not inserted.'],
  windowsPath: ['Windows 路径', 'Windows path'],
  wslPath: ['WSL 路径', 'WSL path'],
  relativePath: ['项目相对路径', 'project-relative path'],
  copy: ['复制', 'Copy'],
  copied: ['已复制', 'Copied'],
  noDistro: ['无法确定路径或 WSL 发行版', 'Could not resolve the path or WSL distribution'],
  copyFailed: ['复制路径失败', 'Could not copy path'],
  one: ['单栏', 'Single'],
  columns: ['左右', 'Columns'],
  rows: ['上下', 'Rows'],
  three: ['左一右二', 'Main and stack'],
  grid: ['四宫格', 'Grid'],
  project: ['当前项目', 'This project'],
  template: ['通用模板', 'Templates'],
  all: ['所有项目', 'All projects'],
  openFirst: ['请先打开项目或文件夹工作区。', 'Open a project or folder first.'],
  changedLayout: ['当前工作区已变化，请重新打开布局面板', 'Workspace changed. Reopen Layouts.'],
  applied: ['已应用布局', 'Layout applied'],
  layoutFailed: ['布局操作失败，请重试', 'Layout failed. Try again.'],
  paneChanged: ['分屏已变更', 'Pane changed'],
  swap: ['当前分屏交换到', 'Swap active pane with'],
  templateHelp: [
    '只保存当前窗口的分屏结构和比例，其他项目也能用。',
    'Reuse this window’s split structure and proportions across projects.'
  ],
  projectHelp: [
    '保存所有正在显示同一工作区的窗口位置和分屏。',
    'Save positions and splits of windows showing this workspace.'
  ],
  allHelp: [
    '保存各窗口当前显示的工作区及其排列。应用前请打开对应项目和窗口。',
    'Save all visible workspaces and their arrangements. Reopen the matching projects and windows before applying.'
  ],
  name: ['方案名称', 'Layout name'],
  save: ['保存当前布局', 'Save layout'],
  delete: ['删除', 'Delete'],
  deleteConfirm: ['确认删除', 'Confirm deletion'],
  undo: ['撤销分屏调整', 'Undo split change'],
  undoAll: ['撤销窗口方案', 'Undo window layout'],
  adjusting: ['正在调整…', 'Adjusting…'],
  layoutsTitle: ['窗口与分屏布局', 'Window and pane layouts'],
  layoutMenu: ['窗口与分屏布局…', 'Window and pane layouts…'],
  layoutHelp: [
    '点选即可应用。分屏变少时标签会合并，新增分屏优先复用现有标签。',
    'Select to apply. Fewer panes merge tabs. New panes reuse available tabs.'
  ],
  invalidBook: ['无法读取已保存布局', 'Could not read layouts'],
  busyWindow: ['有窗口未响应，稍后重试', 'Window unavailable. Try again later.'],
  noWorkspace: ['没有可保存的工作区', 'No workspace to save'],
  duplicate: ['同名方案已存在，请更换名称', 'Layout already exists. Choose another name.'],
  limit: ['已保存 48 套，请先移除不需要的方案', 'Remove a layout before saving more than 48.'],
  missing: [
    '缺少匹配窗口。请先在对应窗口打开保存时的项目。',
    'Open the matching project in each saved window first.'
  ],
  partialLayout: [
    '部分调整未确认。请检查各窗口，可尝试撤销，终端不会被关闭。',
    'Some changes are unconfirmed. Check each window or try Undo.'
  ],
  targetWorkspace: ['请先打开目标工作区', 'Open the destination workspace first'],
  incomplete: [
    '调整未完成，请检查分屏或尝试撤销',
    'Layout incomplete. Check the panes or try Undo.'
  ],
  sidebar: ['点击展开侧边栏', 'Show sidebar'],
  auto: ['自动', 'Auto'],
  autoHelp: ['恢复自动分配不重复颜色', 'Assign distinct colors automatically'],
  border: ['分屏边框颜色', 'Pane border color'],
  pick: ['点击切换', 'Change color'],
  blue: ['靛蓝', 'Blue'],
  emerald: ['翡翠', 'Emerald'],
  violet: ['紫罗兰', 'Violet'],
  amber: ['琥珀', 'Amber'],
  rose: ['玫瑰', 'Rose'],
  cyan: ['青碧', 'Cyan'],
  orange: ['赤橙', 'Orange'],
  fuchsia: ['品红', 'Fuchsia']
} as const
export type DesktopWord = keyof typeof entries
const chinese = (key: DesktopWord) => entries[key][0]
const english = (key: DesktopWord) => entries[key][1]
export function desktopCopy(key: DesktopWord) {
  return (getIntlLocale().startsWith('zh') ? chinese : english)(key)
}
export function useDeskCopy() {
  return useIntlLocale().startsWith('zh') ? chinese : english
}
