import { getIntlLocale } from '@/i18n/i18n'
import { useIntlLocale } from '@/i18n/use-translate'

const entries = {
  localHost: ['本机', 'Local'],
  remoteHost: ['远程', 'Remote'],
  overview: ['总览', 'Overview'],
  layout: ['布局', 'Layouts'],
  nextTask: ['下一项', 'Next waiting agent'],
  sessions: ['会话列表', 'Sessions'],
  windowMap: ['窗口图', 'Window map'],
  mapHelp: [
    '按 1–9 定位分屏，或在同一工作区的窗口间移动标签。',
    'Jump with 1–9 or move tabs between windows of the same workspace.'
  ],
  hidden: ['后台', 'Background'],
  onscreen: ['当前显示', 'On screen'],
  everything: ['全部', 'All'],
  chat: ['聊天', 'Chat'],
  idleFilter: ['闲置 ≥ 15 分钟', 'Idle ≥ 15 min'],
  idleSearch: [
    '搜索项目、标题、窗口编号或会话类型',
    'Search by project, title, window number, or session type'
  ],
  idleOpened: ['新建', 'Opened'],
  idleAuto: ['自动关闭后台闲置会话', 'Auto-close idle background sessions'],
  idleRule: [
    '仅列出新建后或发送 /clear 后至少 15 分钟没有再输入的终端和聊天。点击会话可跳转。',
    'Terminals and chats with no input for 15 minutes after opening or sending /clear. Select a session to visit it.'
  ],
  idleProtect: [
    '自动关闭仅处理本机可确认安全的后台标签。跳过运行、等待、固定、有草稿或其他设备正在查看的会话。远程独立聊天仅可手动关闭。',
    'Automatic cleanup skips visible, busy, waiting, pinned, drafted or unverified sessions. Close remote standalone chats manually.'
  ],
  idleViewed: ['设备正在查看，跳过', 'In view · protected'],
  idleManual: ['仅手动', 'Manual only'],
  idleClose: ['批量关闭匹配项', 'Close matching sessions'],
  idleWarning: [
    '关闭可能结束共享会话，影响其他设备。请确认远程聊天没有人在用。状态变化或无法核实的终端会跳过。',
    'Closing can end shared sessions on other devices. Check that remote chats are unused. Changed sessions and unverified terminals are skipped.'
  ],
  idleConfirm: ['确认关闭', 'Confirm close'],
  idleClosing: ['正在关闭…', 'Closing…'],
  idleCancel: ['取消', 'Cancel'],
  idleRequested: ['已请求关闭', 'Close requested'],
  idleSkipped: ['跳过或未确认', 'Skipped or unconfirmed'],
  idleSaveFailed: ['未能保存自动关闭偏好', 'Could not save the auto-close preference'],
  tab: ['标签', 'Tab'],
  findSession: [
    '搜索项目、会话标题、Agent 或最近消息',
    'Search projects, titles, agents or recent messages'
  ],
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
  overviewTitle: ['会话总览', 'Session overview'],
  overviewMenu: ['会话总览…', 'Session overview…'],
  overviewHelp: [
    '跨窗口查找未显示的标签和项目。点击进入会话，或在搜索框用上下键选择、回车打开。',
    'Find tabs across windows and projects. Click a row or use the arrow keys and Enter in search.'
  ],
  viewWindow: ['查看窗口', 'View window'],
  loadingError: [
    '有窗口未响应，将自动刷新。',
    'Some windows did not respond. Refreshing automatically.'
  ],
  noSessions: ['没有匹配的会话', 'No matching sessions'],
  changed: ['当前位置已改变，请重试', 'Selection changed. Try again.'],
  noResponse: [
    '有窗口未响应，请打开总览查看。',
    'Some windows did not respond. Open the overview to check.'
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
  project: ['同项目多窗', 'Same workspace'],
  singleWindow: ['所选窗口', 'Selected window'],
  singleHelp: [
    '保存所选项目在这个窗口的分屏、比例和标签分组。应用时只改所选窗口。',
    'Save the splits, proportions and groups for this workspace. Apply to the selected window only.'
  ],
  targetWindow: ['要调整的窗口', 'Window to edit'],
  exchange: ['主副屏互换', 'Swap with main'],
  exchanging: ['正在互换窗口…', 'Swapping windows…'],
  exchanged: ['主副屏项目已互换', 'Workspaces swapped'],
  exchangePick: ['先选要与主窗口互换的副窗口', 'Choose a secondary window to swap with main'],
  exchangeBusy: ['主窗口正在操作，请稍后再试', 'The main window is busy. Try again shortly.'],
  exchangeRefused: [
    '无法单独收回这个窗口，请检查窗口归属和打开的项目。',
    'This window cannot return on its own. Check its workspace and owner.'
  ],
  exchangePartial: [
    '未能确认全部操作，请刷新后核对窗口和分屏。',
    'Some changes are unconfirmed. Refresh to check the windows and panes.'
  ],
  exchangeFailed: [
    '未能互换，已保留原副窗口。请刷新后重试。',
    'Could not swap. The original secondary window was kept. Refresh and retry.'
  ],
  dropRefused: [
    '这个窗口不能再放入工作区。请把工作区卡片拖到单独弹出的工作区窗口，项目窗口、标签窗口和 Bot 窗口不接收。',
    'That window cannot take more workspaces. Drop workspace cards on a popped-out workspace window, not a project, tab or bot window.'
  ],
  refresh: ['刷新', 'Refresh'],
  screen: ['屏幕', 'Screen'],
  saved: ['已保存', 'Saved'],
  deleted: ['已删除', 'Deleted'],
  pickReady: ['请选择一个已打开项目的窗口。', 'Select a window with an open workspace.'],
  template: ['通用模板', 'Templates'],
  all: ['多屏组合', 'All windows'],
  openFirst: ['请先打开项目或文件夹工作区。', 'Open a project or folder first.'],
  changedLayout: [
    '目标窗口的项目或分屏已变化，请刷新后重试',
    'Target changed. Refresh the window list.'
  ],
  applied: ['已应用布局', 'Layout applied'],
  layoutFailed: ['布局操作失败，请重试', 'Layout failed. Try again.'],
  paneChanged: ['分屏已变更', 'Pane changed'],
  swap: ['交换分屏', 'Swap panes'],
  dragPanes: ['拖到另一格交换，也可依次点击两格', 'Drag onto another pane or click two panes'],
  dropPanes: ['松开交换', 'Release to swap'],
  pickPane: ['再选一格交换，点原格取消', 'Pick a second pane or click the first to cancel'],
  tabCount: ['个标签', 'tabs'],
  templateHelp: [
    '只保存所选窗口的分屏结构和比例，其他项目也能用。',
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
  save: ['保存布局', 'Save layout'],
  delete: ['删除', 'Delete'],
  deleteConfirm: ['确认删除', 'Confirm deletion'],
  undo: ['撤销分屏调整', 'Undo split change'],
  undoAll: ['撤销窗口方案', 'Undo window layout'],
  adjusting: ['正在调整…', 'Adjusting…'],
  layoutsTitle: ['窗口与分屏布局', 'Window and pane layouts'],
  layoutMenu: ['窗口与分屏布局…', 'Window and pane layouts…'],
  layoutHelp: [
    '先选窗口，再点分屏样式。调整后可以直接保存，减少分屏会合并标签。',
    'Select a window, then a split. Save the result here. Fewer panes merge tabs.'
  ],
  invalidBook: ['无法读取已保存布局', 'Could not read layouts'],
  busyWindow: ['有窗口未响应，稍后重试', 'Window unavailable. Try again later.'],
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
  incomplete: [
    '调整未确认，目标窗口可能已切换项目或分屏。请刷新后核对。',
    'Layout not confirmed. Refresh to check the target workspace and splits.'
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
