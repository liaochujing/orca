# Orca 本地定制 Fork 维护与编译指南

> **本地仓库路径**：`~/code/custom_tool/orca`
> **个人 Fork (`origin`)**：`https://github.com/liaochujing/orca.git`
> **官方上游 (`upstream`)**：`https://github.com/stablyai/orca.git`
> **定制分支**：`custom`（永远以线性 commit 栈方式建立在官方发布 tag `vX.Y.Z` 之上）
> **当前基线版本**：`v1.4.312`

## 使用场景与优化偏好（AGY、Claude Code、Codex 共用）

**三端共用公司 WSL 里的同一个 Orca 服务。** 公司与家里的 Windows 客户端可能同时在线，手机也连接这个服务。考虑新功能时，先分清终端和文件属于哪台主机、界面状态属于哪台客户端。

| 使用端       | 连接与日常操作                                            | 优化时需要兼顾                                                                                                           |
| ------------ | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 公司 Windows | 在公司电脑上操作本机 WSL 中的项目，常用多屏、多窗口、分屏 | 确认属于本机 WSL 后，保留盘符转换、资源管理器直开和拖放插入路径。重启尽量恢复副屏和原有分屏。                            |
| 家里 Windows | 通过 Tailscale 连回公司 WSL，继续同一批项目与终端会话     | 家里电脑的盘符和公司盘符是两套文件系统。文件查找、打开和下载按所属主机处理，避免误开本机同名文件。考虑延迟、断线和重连。 |
| 手机 Orca    | 连接同一公司 WSL 服务                                     | 改共享状态、会话、配对或服务端接口时，兼顾手机同时在线和重新接入。Windows 专用功能留在桌面端。                           |

### 日常工作方式

- 按项目目录组织窗口。同一项目常开多个窗口并行开发，分屏用途随任务变化。阅读和浏览代码主要用 VS Code，Orca 优先方便操作多个终端和 Agent。
- 主副屏可同时显示不同项目。总览优先展示屏幕上没显示的任务，待处理放在同一处。两边都要能调整和保存另一屏的布局。
- 在家也会用 ToDesk 远控公司 Windows。排查输入和剪贴板问题时，区分操作家里的 Orca 和操作远控窗口里的公司 Orca。
- 办公室光线明亮且稳定，常用固定的白色主题。优先提高中文可读性、活动标签和输入焦点的辨识度。状态摘要集中在总览里。可见终端用边框显示运行和等待状态，其他动效保持短暂，避免持续截图、常驻轮询或额外模型调用。
- 两台 Windows 共用同一版本的定制包，分别保留各自的显示器布局、客户端设置和回滚备份。希望双击即可校验、正常退出、安装和重启，尽量不打断另一端及手机正在使用的会话。

### 改动前后的检查重点

- 文件操作以来源终端和工作区的真实主机为准。区分本机回环 WSL、远程连接和混合地址，尤其注意两台电脑上存在同名路径的情况。
- 区分同一客户端的不同窗口与不同设备。跨窗口查找会话、焦点跳转和窗口位置以当前客户端为范围，保留服务端已有的工作区与会话归属规则。
- 验证切换项目、副屏退出和恢复、另一客户端仍在线、断线重连等与改动相关的场景。只更新 Windows 客户端时，让共享 WSL 服务继续运行。涉及服务端升级时，先评估对三端的影响。

---

## 一、核心原则

1. **只用 `rebase`，不要长期 `merge`**：定制改动保持在 `custom` 分支的顶部，每项定制独立成一个语义清晰的 commit；上游发版时将这组 commit 整体 `rebase` 到新 tag。
2. **严格区分“上游 Bug 修复”与“个人交互偏好”**：
   - **A 类（上游 Bug 修复）**：明确提给上游 Issue/PR，一旦上游合入，在后续 `rebase` 时自动丢弃或手动 `--skip`，并从本文件登记表移至“已归档”，避免长期背维护债。
   - **B 类（个人交互偏好）**：属于个人长期习惯，上游可能不采纳，随每次 `rebase` 长期保留。
3. **零冲突隔离定制资产（单真源 + 三端薄入口）**：
   - **不要直接修改上游 `AGENTS.md` 或 `.claude/settings.json`**；
   - **`CUSTOMIZATION.md` 是唯一真源（SSOT）**：所有 A/B 类定制清单、流程与排障只维护在此处；后续增删定制只需更新本文件，三端薄入口几乎无需再改动：
     - `.claude/rules/custom-orca.md`：**Claude Code** 自动常驻加载（薄入口，指向本文件）
     - `.agents/rules/custom-orca.md`（`trigger: always_on`）：**Antigravity (`agy`)** 自动常驻加载（薄入口，指向本文件）
     - `AGENTS.override.md`：**Codex CLI** 自动优先加载（薄入口，指向本文件并同时要求遵守上游 `AGENTS.md`）
     - `scripts/custom/`：同步与编译部署脚本
4. **默认走轻量“方案 B”完整包构建部署**：
   - 每个上游版本首次自动从 GitHub Release 拉取并校验官方签名 Windows 二进制缓存至本机 `~/.cache/orca-custom-win-base/<ver>/`（复用官方 `Orca.exe`、DLL 与原生 C++/Rust 模块），后续本地定制仅编译 JS 层（`build:cli` + `build:electron-vite`）并叠加重打包 `app.asar` 与 `app.asar.unpacked/out/**`，输出跨版本自包含完整更新包（支持任意旧版直升、全量 SHA-256 校验、同级目录快照备份与一键跨版本回滚）。

---

## 二、当前定制清单（登记表）

### A 类：上游 Bug 临时修复（上游修复后即可丢弃）

| 编号      | Commit 主题                                                                             | 涉及文件                                                                                                                                                                                                                                                                                   | 根因与修复说明                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 上游追踪 / 移除条件                                                                                                                                         |
| :-------- | :-------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **BUG-1** | `fix(window-ownership): resolve pure-client remote host for bare workspace ids`         | `src/main/runtime/workspace-layout/remote-server-layout-client.ts`<br>`src/main/runtime/window-ownership/orca-runtime-window-ownership.ts`                                                                                                                                                 | 纯远程 WSL 工作区在 Windows 本地 `profile-state.db` 无 `repos` 记录，`resolveWorkspaceIdentity()` 对裸 `worktreeId` 回落为 `local\|...`，导致副屏弹窗（`kind: "tab"`）的 `splitGroup` / `moveTab` / `createEmptyGroup` 在主进程鉴权被 `window_not_owned` 拒绝。覆写 `OrcaRuntimeWithWindowOwnership.resolveWorkspaceIdentity()`，在回落 `local` 前优先查询活跃纯远程缓存 `remoteServerLayouts.findHostForWorkspace()` 及 `windowOwnership.claimsSnapshot().claims`。                                                                                                                                                                                                                                                   | [stablyai/orca#70999](https://github.com/stablyai/orca/issues/70999)<br>**移除条件**：上游修复纯远程工作区在副屏弹窗拖放分屏后，`rebase` 时跳过并移入归档。 |
| **BUG-2** | `fix(window-ownership): preserve pure-client remote tab windows across startup restore` | `src/main/runtime/workspace-layout/remote-server-layout-types.ts`<br>`src/main/runtime/window-ownership/runtime-split-workspace-layout.ts`<br>`src/main/startup/runtime-startup/main-process-runtime-launch.ts`<br>`src/main/runtime/workspace-layout/remote-server-outdated-host.test.ts` | 1. 启动恢复阶段在 WSL 远端尚未连上时，`splitWorkspaceLayoutPort` 仅检查 `isPureClientHost()`，对尚未激活纯客户端的 `runtime:*` 工作区回退读 `local` 分区；导致 `readWorkspace` 返回 `undefined` 但 `hasLayoutPartition` 返回 `true`，`settledLayouts()` 凭空合成 `{ groups: [] }`，在 `finishRestore()` 时将副屏 WSL `tab` 窗口直接裁剪销毁。<br>2. `launchDesktopMode` 调用 `restoreSecondaryWindowsAfterPrimary()` 前未等待 `windowOwnership.claimsReady`，微任务竞态下 `restoreFilter` 读不到 `restoredRecordsByKey` 而误裁所有副屏窗口。<br>修复：`resolveManagedRemoteLayouts()` 对尚未证实为旧版服务器的 `runtime:*` 主机一律归远端管理（未收到快照前 `hasLayoutPartition=false`）；启动恢复先等 `claimsReady`。 | 待提/关联上游 Issue<br>**移除条件**：上游修复纯远程副屏 `tab` 窗口重启丢失后，`rebase` 时跳过并移入归档。                                                   |

### B 类：长期个人交互偏好（跨版本保留）

| 编号     | Commit 主题                                                                                     | 涉及文件                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 行为定制说明                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| :------- | :---------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **UX-1** | `feat(terminal): split terminal into split tab group with top tab bar`                          | `src/renderer/src/runtime/workspace-layout/commands/empty-group-layout-owner.ts`<br>`src/renderer/src/store/terminals/tabs/creation/terminal-active-workspace-creation.ts`<br>`src/renderer/src/components/terminal-pane/layout/split/terminal-pane-split-with-inherited-cwd.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 1. 将用户触发的“向右拆分终端 / 向下拆分终端”（标签右键、终端右键、`Ctrl+Shift+D`）改走 `openNewTerminalTabInWorkspace()`，直接拆出带完整顶部标签栏（标题、`×`、`+`、可拖放分屏）的独立 **Tab Group**，并继承当前窗格工作目录 `cwd`。<br>2. 在 `empty-group-layout-owner.ts` 增加 `waitForEmptyGroupCreated()`，远程 WSL/副屏场景下等待 `createEmptyGroup` 确认落盘并被窗口 claim 后再发起 `createWebRuntimeSessionTerminal`，消除竞态。                                                                                                                                                                                                                                                                                                       |
| **UX-2** | `feat(links): reveal WSL files in Explorer and link Windows drive paths in WSL sessions`        | `src/shared/remote-runtime/host-catalog/runtime-environments.ts`<br>`src/main/windows/windows-path-access-host.ts`<br>`src/main/ipc/shell/shell-owned-path-target.ts`<br>`src/main/ipc/shell/shell.ts`<br>`src/renderer/src/lib/files/os-open/windows-path-access.ts`<br>`src/renderer/src/lib/files/os-open/local-path-open-guard.ts`<br>`src/renderer/src/runtime/files/reads/runtime-file-wsl-host-open.ts`<br>`src/renderer/src/components/terminal-pane/links/files/terminal-file-link-actions.ts`<br>`src/renderer/src/components/terminal-pane/links/files/terminal-folder-open.ts`<br>`src/renderer/src/components/terminal-pane/links/files/terminal-link-handlers.ts`<br>`src/renderer/src/components/terminal-pane/links/files/terminal-file-link-target.ts`<br>`src/renderer/src/components/terminal-pane/host-files/terminal-host-workspace-file.ts`<br>`src/renderer/src/components/native-chat/links/actions/native-chat-file-link-existence.ts`<br>`src/renderer/src/components/terminal-pane/links/files/terminal-file-link-target-wsl-host.test.ts` | 1. **WSL 链接支持“在文件资源管理器中显示”与本地直开**：识别经本地回环配对的 WSL 环境（`ws://127.0.0.1` / `localhost` / `[::1]`，名为 `WSL`）并自动回退读取 Windows 默认 WSL 发行版；路径自动转换（`/mnt/<drive>/...` 优先转为 `<DRIVE>:\...`，其余 Linux 路径转为 `\\wsl.localhost\<distro>\...`，支持自动展开 `~/...`），并在链接左键菜单中直接提供“在文件资源管理器中显示”与“使用默认应用打开”（无需先下载）；外部 WSL 目录点击也直接用资源管理器打开。<br>2. **WSL 会话中的 Windows 盘符路径可点击触发左键菜单**：终端和 Native Chat 按文件所属主机判断盘符。本机 WSL 可直开，Tailscale 等远程工作区在远端解析挂载路径，详见下文 UX-6。                                                                                                    |
| **UX-3** | `feat(window): quit entire Windows app when closing main window to preserve secondary windows`  | `src/main/window/main-window/main-window-contracts.ts`<br>`src/main/window/main-window/main-window-close-lifecycle.ts`<br>`src/main/startup/main-window/main-window-controller.ts`<br>`src/main/window/ownership/secondary-window-quit-close.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 在 Windows 端且未开启“关闭时最小化到托盘”时，若存在副屏弹窗，点击主窗口 `×` 或按 `Alt+F4` 时直接升级为 `app.quit()`（先触发 `before-quit` 冻结并落盘 `window-list.json` 中的全部主/副窗口位置、最大化状态与分屏 group claims，再统一优雅关闭）；单独点击副屏弹窗 `×` 时仍保持把标签页归还主窗口的原有语义。配合 `stage-win-patch.py` 仅向主窗口句柄发送 `WM_CLOSE`，确保重启和打补丁后副屏分屏布局完整恢复。                                                                                                                                                                                                                                                                                                                                  |
| **UX-4** | `feat(split-layout): style split panes as unified color-coded cards with per-pane color picker` | `src/renderer/src/components/tab-group/panel/split-pane-accent-colors.ts`<br>`src/renderer/src/components/tab-group/panel/SplitPaneColorPicker.tsx`<br>`src/renderer/src/components/tab-group/TabGroupSplitLayout.tsx`<br>`src/renderer/src/components/tab-group/TabGroupSplitNodeTree.tsx`<br>`src/renderer/src/components/tab-group/TabGroupPanel.tsx`<br>`src/renderer/src/components/tab-group/panel/TabGroupHeaderStrip.tsx`<br>`src/renderer/src/components/tab-group/panel/TabGroupStripActions.tsx`<br>`src/renderer/src/components/tab-group/panel/TabGroupPaneActionsMenu.tsx`<br>`src/renderer/src/components/floating-terminal/FloatingTerminalPanelSurface.tsx`<br>`src/renderer/src/app-shell/AppWorkspaceShell.tsx`<br>`src/renderer/src/app-shell/chrome/use-app-chrome-layout.ts`<br>`src/renderer/src/app-shell/chrome/TitleBarOverlaySync.tsx`<br>`src/renderer/src/hooks/theme/use-split-divider-setting.ts`<br>`src/renderer/src/assets/main.css`                                                                                                | 1. **与侧边栏和单窗格一体化的圆角卡片分屏**：分屏时透明化外层壳边框，沟槽直接复用 `--shell-frame` 与侧边栏无缝连通，分屏间留出 `6px` 物理沟槽与同规格 `--shell-card-radius` 圆角；单终端与分屏统一柔和标题栏底色 `--unified-strip-base`，消除切换跳档与 CLI 输入框横线干扰。<br>2. **每分屏自动分配不撞色 + 手动指定持久化**：内置浅/深色自适应 8 色调色盘（自动分配顺序按区分度排，前 4 色相距最远），同窗口新增分屏自动分配未占用颜色且关闭兄弟分屏不跳色；点击标题栏左侧彩色圆点或右上角 `⋯` 菜单可手动换色或恢复自动（`localStorage` 跨窗口同步持久化）。<br>3. **焦点清晰与原生按钮融合**：恒定 `1.5px` 柔和彩边避免切换抖动，顶行淡染向右渐隐并同步 `TitleBarOverlaySync`；同时将设置里的 `非活动窗格不透明度` 联动到非聚焦 Tab Group。 |
| **UX-5** | `feat(titlebar): show active project badge when left sidebar is collapsed`                      | `src/renderer/src/app-shell/chrome/CollapsedSidebarProjectBadge.tsx`<br>`src/renderer/src/app-shell/chrome/TitlebarLeftControls.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 当左侧边栏关闭时（含拉出的副屏弹窗及主窗口折叠侧边栏），在左上角控制区右侧展示紧凑的项目上下文胶囊（带项目/分组色点，如 `分组名 / 项目名` 或 `仓库 · 分支`），完整兼容 Folder Workspace + ProjectGroup、Git Worktree 及纯远程 WSL 工作区；悬浮显示完整路径，点击直接展开左侧边栏，宽度自动参与 `ResizeObserver` 测量不遮挡标签页。                                                                                                                                                                                                                                                                                                                                                                                                            |

### Windows 多窗口并行开发计划书

面向同一项目目录下的多路并行开发。保留自由分屏配色和现有项目徽标，主要在 VSCode 阅读代码。以 Windows 桌面与本机 WSL 为主，继续支持文件夹工作区。所有新增入口均需兼容已打开的副窗口，避免改动其它平台的原有操作。

| 次序             | 范围                   | 验收目标                                                                                                                                                              |
| ---------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 · UX-6         | Windows / WSL 路径联动 | 文件链接可复制 Windows、WSL、相对路径。支持资源管理器打开当前目录、反向拖入目录和路径粘贴预览，保留原始粘贴。处理中文、空格、盘符、UNC，区分本机 WSL 与普通远程主机。 |
| 2 · UX-13        | 临时多行输入框         | 终端右键和快捷键呼出，按终端留存本次会话草稿。支持中文编辑、撤销、字数行数、插入与明确发送。切换或关闭目标时不误投。                                                  |
| 3 · UX-8         | 待处理筛选与原位返回   | 利用真实 Agent 状态，汇总待回复、运行与完成情况。支持跨窗口定位、下一项和返回原标签与分屏，尽量保留滚动和输入。                                                       |
| 4 · UX-9         | 标签与终端边框状态     | 保留 Agent 图标和手动标题，悬停查看最近动态。可见分屏按自身配色标出运行、等待和完成。                                                                                 |
| 5 · UX-10、UX-14 | 浅色主题与输入位置提示 | 优化浅色层次、中文可读性、分屏焦点。切回、久置首键时短暂提示目标。尊重减少动效设置，不在后台截图。                                                                    |
| 6 · UX-11        | 布局方案               | 项目方案、通用模板、命名保存与切换、窗口位置尺寸、分屏结构比例、交换、吸附、双击均分与撤销。优先复用存活会话，缺屏、断连或目标变化时不关闭会话。                      |
| 7 · UX-12        | Mission Control        | 优先列出后台会话，按项目、标题和最近消息搜索，汇总 Agent 状态。窗口图用于分屏定位和移动标签。                                                                         |

每步独立提交业务变更。对路径转换、布局与目标身份等高风险逻辑做定向验证。最终统一检查格式、静态分析、类型、受影响测试，使用模拟数据在后台校验界面，构建并校验方案 B 补丁。只准备补丁，保留用户正在使用的客户端、终端和数据库。更新本登记表并附操作方法、异常处理、验证边界及回滚说明。

本轮不做固定分屏职责、独立监控页、多主题、时间轴、回放、任务栏、冲突检测或自动切换输入法。

### Windows 多窗口开发使用说明（B 类 UX-6 至 UX-14）

**终端菜单用 `Ctrl+右键` 打开。** 在「设置 → 终端 → 终端交互」里开启「右键单击粘贴」时，普通右键会复制并清除选区，没有选区则粘贴。想用普通右键打开菜单，可以关闭这个开关。

主窗口底部有「总览」和「布局」。没有状态栏的独立工作区窗口或标签窗口可点标题栏左侧的显示器、分屏图标，标签栏的 `⋯` 菜单也有入口。快捷键在 Windows 桌面端生效。输入法正在组词、其他对话框打开时，请先结束组词或关闭对话框。

| 快捷键           | 操作                                       |
| ---------------- | ------------------------------------------ |
| `Ctrl+Shift+F5`  | 打开窗口与分屏布局                         |
| `Ctrl+Shift+F6`  | 打开会话总览，直接输入关键词查找后台标签   |
| `Ctrl+Shift+F7`  | 打开总览的「待处理」筛选                   |
| `Ctrl+Shift+F8`  | 在有焦点的 CLI 终端打开多行输入框          |
| `Ctrl+Shift+F9`  | 跳到下一条待处理会话                       |
| `Ctrl+Shift+F10` | 返回连续处理前的起始标签                   |
| `Ctrl+Enter`     | 在多行输入框内插入到终端，保留手动提交步骤 |

#### UX-13 · 多行输入与草稿

- 点一下要输入的终端，按 `Ctrl+Shift+F8`，或用 `Ctrl+右键` 选「编辑终端输入…」。先核对弹窗标题中的目标终端。这里可以编辑多段提示词，`Enter` 换行。
- `Ctrl+Enter` 或「插入终端」只粘贴，不追加回车。「发送并回车」会提交，在普通 Shell 中可能直接执行命令。
- `Esc`、关闭或「保留草稿」会在当前终端的内存里保留文字和选区。回到同一个终端再按 `Ctrl+Shift+F8` 继续编辑。关闭、重建、跨窗口迁移或退出后不保证保留。
- 若 Shell 不支持安全的多行粘贴，可改成单行。若提示未确认提交，先检查终端是否已有文字或已发送。

#### UX-6 · Windows 与 WSL 路径

- 左键点终端或聊天中的文件链接，选「复制 Windows 路径」「复制 WSL 路径」。项目目录下的文件还可选「复制项目相对路径」。原有直接打开方式保留。
- 在 Windows 的 Codex CLI 全屏终端中，左键点旧回复里带下划线的文件名或链接标题。即使已经发了下一个问题或收到新回复，仍可调出原来的菜单。看 MP4 等视频时，选「用默认应用打开」。远程文件可选「下载并用默认应用打开」。
- 每个窗格在内存中保留本次连接期间收到的已完成回复里的最近 128 个链接标题。不同文件使用相同标题时，Orca 不猜测目标，点击可能交给 Codex。切换主机、会话或会话目录会清空记录。重启客户端后不补读历史对话。遇到「No preview available for this file」时，可让 Codex 重新给出带有不同标题的链接，或打开更新目录中的 `Orca-Guide.html` 查看内嵌演示。
- 本机 WSL 终端用 `Ctrl+右键` 选「粘贴为 WSL 路径…」，支持剪贴板文件列表、带双引号的盘符路径、每行一条路径和同发行版 UNC。可直接将资源管理器中的文件或文件夹拖到终端。预览中选择「插入路径」，单个目录也可选「插入 cd 命令」，再手动回车。需要传副本时可选「仍按原方式上传」。正常文本粘贴保持原样。
- 在 Windows 或本机 WSL 终端用 `Ctrl+右键` 选「在资源管理器中打开当前目录」。使用终端报告的目录，无法取得实时目录时使用缓存或工作区目录。
- 盘符按默认挂载点转换，例如 `D:\Work Space\demo` 对应 `/mnt/d/Work Space/demo`。Linux 文件通过相应发行版的 `\\wsl.localhost` 路径访问。普通远程主机沿用 Orca 原操作。手动配对的回环 WSL 沿用 UX-2 的默认发行版解析，自定义挂载点或多发行版使用前请核对预览。
- 实现位于 `src/main/ipc/shell/shell-wsl-desktop.ts`、`src/preload/api/terminal/`、`src/renderer/src/custom/{wsl-paths,wsl-desktop,terminal-paths}.ts`、`PathPreview.tsx` 和终端文件链接、拖放入口。Codex 链接识别和按窗格订阅位于 `src/renderer/src/components/terminal-pane/links/{files/terminal-reply-file-links,terminal-pane-pane-links}.ts`。

**本机与远程工作区识别**（Windows，UX-2 / UX-6）

- 底部「总览」左侧的「本机」「远程」表示当前工作区的文件位置。没有活动工作区或主机尚未确认时隐藏。标识会随工作区切换，不表示网络是否连通。
- 本机 Windows、Orca 在本机管理的 WSL，以及名称中有独立 WSL 字样、所有地址均为回环且没有 SSH 依赖的手动配对 WSL 可以使用本机盘符。同时配置 localhost 和 Tailscale 地址时，按远程处理。
- 部分手动配对只有回环地址，但带有 `ssh-tunnel` 标记。客户端会比较已验证的 Linux 服务安装标识和本机正在运行的默认 WSL 中的 Orca 安装标识。匹配后才显示「本机」。尚未验证、配对更换、标识不匹配或另有 SSH 访问配置时保留远程处理。此检查不修改配对或启动已停止的 WSL。
- 在哪台设备上生成输出不影响后续识别。点击时以当前客户端和终端所属主机为准。独占一行且没有歧义的盘符路径可以直接点开操作菜单，实际打开时仍检查路径。旧更新目录会随新补丁安装成功而清理，请使用最新目录中的说明文件。
- 在 Windows 桌面端，直接配对的远程 POSIX 工作区打印 `D:\项目\a.txt` 时，会在对应主机上查找 `/mnt/d/项目/a.txt`。这也支持自行命名的 WSL。只有主机能确认文件存在。其他挂载方式请用真实 Linux 路径。远端 Windows 保留原盘符，SSH 沿用主机路径。远端找不到文件时，不会改开家里电脑上的同名文件。
- 远程打开、下载、目录访问按原有主机权限执行。终端与原生聊天按主机检查路径，默认应用使用下载副本。本机资源管理器、粘贴为 WSL 路径和本地路径拖入只供本机使用，远程拖放按原传输流程走。
- 主要入口位于 `src/renderer/src/lib/files/os-open/{windows-path-access,verified-local-wsl}.ts`、`components/terminal-pane/host-files/terminal-file-path-mapping.ts`、`components/terminal-pane/links/files/terminal-file-link-readings.ts`、`custom/DeskButtons.tsx`、`src/main/windows/windows-path-access-host.ts` 和 `src/main/ipc/shell/shell-owned-path-target.ts`。

#### UX-12 · 找到后台会话

1. 点「总览」或按 `Ctrl+Shift+F6`。默认看「后台」，包括当前分屏下未选中的标签、已经打开但还没切回的其他项目、最小化窗口里的标签。没有后台会话时显示「全部」。这里只列出本机客户端持有的已打开标签，不含手机或另一台电脑独有的窗口。
2. 直接输入项目名、标题、Agent 名或最近消息的关键词。可用空格组合多个词，例如「网关 迁移」。按上下键选一行，回车进入，也可以直接点。查不到时切换「全部」看看在屏幕上显示的标签。
3. 需要回复的任务按等待时长优先显示，后面是已完成、运行中和其他标签。每行注明项目、窗口和显示状态。有 Agent 消息的会显示问题或最近一条消息的前 180 个字符。普通 Shell 显示标题。列表仅在面板打开期间约每 3 秒刷新，不截屏、不额外调用模型。
4. 「窗口图」保留显示器分布与分屏位置。鼠标点击或按 `1–9` 定位分屏，拖标签到其他窗口或使用「移动标签」。只允许在同一工作区支持的窗口之间移动。按 `Esc` 关闭。

#### UX-8 · 处理等待回复的 Agent

- 点总览的「待处理」，或按 `Ctrl+Shift+F7` 直接进入。会列出各窗口中等待输入或被阻塞的任务，包含当前正在显示的标签。原来的独立队列已合并到总览。
- 按 `Ctrl+Shift+F9` 跳到下一项。连续处理后按 `Ctrl+Shift+F10` 或点「返回」回到最初的标签。返回点只保存在当前客户端的窗口内存中，终端缓冲区仍可用时尽量恢复原滚动行。窗口关闭或标签被移走后，请重新查找。
- 实现位于 `src/renderer/src/custom/{DeskButtons,SessionList,MissionControl,WindowRegion,ScreenMap}.tsx`、`session-model.ts`、`desk-visits.ts`、`desk-navigation.ts` 和 `desk-move.ts`。跨窗口消息使用 `src/shared/window-ownership/desktop-tools.ts`、`src/main/window/ownership/desktop-tools.ts`、`src/preload/api/window-ui/ownership-*` 与 `desk-requests.ts`。

#### UX-9 · 终端边框状态与标签提示

Windows 主、副窗口自动生效。每个分屏跟随自己正在显示的终端标签，无需先点一下获得焦点。标签上的小圆圈仍然保留。

| 看到的提示                                      | 表示什么                                                             |
| ----------------------------------------------- | -------------------------------------------------------------------- |
| 一道或对称两道流光沿边框匀速巡航，约 4.8 秒一圈 | Agent 正在工作或监控任务                                             |
| 整圈边框持续明暗变化，约 1.9 秒一次             | 等待你澄清、批准或处理阻塞。回复后跟随任务的新状态切换               |
| 边框亮一次，约 0.9 秒后恢复                     | 刚刚收到本轮完成状态。中断、失败、状态丢失或切回已完成的标签不会触发 |

- 运行态采用纯 CSS `@property` 锥形流光环，并通过 `ResizeObserver` 按窗格实际尺寸预计算 `linear(...)` 弧长逆映射时间函数（零每帧 JS / `requestAnimationFrame`），无论 3.2:1 宽单栏还是 2:1 / 1:2 分屏，顶边、转角与侧边均保持恒定线速度（双流转的 0° 与 180° 对称双峰按中心对称同步匀速）；同时按实测 `borderTopWidth` 贴齐边框外缘。
- 支持在 Windows 桌面端即时切换运行边框流光样式，保存于本机 `localStorage`（`orca.custom.terminalBorderStyle.v1`）并通过 `storage` 事件实时同步至所有主、副窗口（`:root[data-win-border-style]`）：
  - **单流转**：`钛金棱镜`（默认，阳极金属倒角折光 + 3.2px 内缘冷光）、`极光玻影`（OKLCH 液态玻璃连续流光环 + 对侧轻盈余芒）。
  - **双流转**（对称 0° 与 180° 同步匀速）：`双钛金`（C2+C2）、`双极光`（H2+H2）、`钛金 + 极光`（C2+H2 混搭）。
  - **关闭**：隐藏运行中流光，仅保留静态边框以及等待（呼吸）和完成（0.9 秒闪烁）提示。
- 切换入口：可在「设置 → 外观 → 终端（展开高级 → 终端窗格）」（或在设置搜索“运行边框流光”“钛金棱镜”“极光玻影”）配置，也可直接在任意终端窗格右上角 `⋯` 菜单中一键切换。
- Windows 分屏固定预留 2 像素外沿，外晕收敛在 `<= 3.5px`，相邻分屏之间仍相隔 6 像素，分隔线的拖拽范围仍为 10 像素。单栏运行时自动收敛至边框内侧不裁切，任务开始和结束时不会改变终端大小。
- 点标题栏左侧的彩色圆点换色，边框、流光和闪烁立即一起变色。单栏没有独立配色时沿用主题强调色。打开 Orca 的「减少视觉效果」或系统的减少动画选项后，运行和等待改用静态提示；高对比度模式（`forced-colors`）下自动切换为系统高亮弧段；离屏窗口自动暂停动画。
- 后台标签不占用当前分屏的边框。最小化窗口时暂停，恢复时只显示当前状态。按 `Ctrl+Shift+F7` 查找其他待处理会话。
- 状态与 Orca 标签一致。普通 Shell 输出或仅有标题变化时，Orca 可能收不到明确的完成信号。这样会停止绕行，不额外提示完成。
- 鼠标悬停在终端标签标题上。保留现有 Agent 图标和手动标题。自动标题精简部分重复的工具名前缀。活动标签获得更多宽度，需处理和失败的标题有颜色提示。悬停可看完整标题、状态、分屏编号以及可用的时间、模型与最近回复摘要。普通 Shell 或只有工具输出时，可能没有回复摘要。

#### UX-10 · 白色主题

- 在浅色模式下自动生效。打开两个分屏，交替点击，观察焦点边框、活动标签与背景的明暗层次。点分屏标题栏的彩色圆点可以单独选色，选「自动」恢复自动配色。终端自己的配色可以独立设置。
- 自动配色依次是蓝、琥珀、绿、品红、玫红、青、紫、橙。前四种在浅色和深色下都相距最远，开到第五个分屏才会出现蓝紫、琥珀橙这类相近色。手动选过颜色的分屏不受影响，重启 Orca 后自动配色按新顺序重新分配。
- 未选中分屏的标题栏也带一层分屏色，选中的再深一档。顶行标题栏的底色向右渐隐，右上角的 Windows 窗口按钮保持原色。

#### UX-14 · 输入焦点提示

- 点一个终端，切到其他应用再切回 Orca。获得焦点的终端会短暂描边约 0.6 秒。停顿超过 30 秒后按普通字符键，也会提示这次输入落在哪个分屏。提示不会移动焦点，也不会拦下按键。
- 输入焦点提示只短暂出现，和上面的 Agent 运行状态独立。
- 实现位于 `src/renderer/src/assets/main.css`、`components/tab-bar/terminal-tabs/SortableTab.tsx`、`components/tab-group/TabGroupPanel.tsx`、`components/tab-group/panel/TabGroupPaneActionsMenu.tsx`、`components/settings/terminal/appearance/{TerminalPaneAppearanceSection.tsx,terminal-pane-appearance-search.ts}`、`custom/{terminal-border-style.ts,terminal-border-copy.ts,TerminalBorderStyleMenuSection.tsx,uniform-border-sweep.ts,use-terminal-frame-activity.ts,desk-shortcuts.ts,tab-details.ts,input-cue.ts}`。分屏树和选色菜单订阅 `components/tab-group/panel/split-pane-accent-colors.ts` 的配色快照，手动改色无需调整布局。

#### UX-11 · 修改副屏项目和保存多屏布局

1. 在任意窗口点「布局」或按 `Ctrl+Shift+F5`。顶部每张卡显示屏幕、窗口、项目和分屏数量。带勾的卡片是操作目标。「当前」表示打开面板的窗口。屏幕按位置编号，可能与 Windows 显示设置中的编号不同。
2. 例如主屏显示 Orca，副屏显示网关平台。选中「网关平台」，点「左右」或「上下」，副屏立即调整，主屏保持原样。面板会保持打开。减少分屏会合并标签，增加分屏优先使用已有标签，不够时留空。
3. 保持默认「所选窗口」，输入「联调双栏」，点「保存布局」。以后选同一项目的目标窗口，点方案名就能恢复。若在其他窗口手动调了布局，先点「刷新」核对后再保存。

**在一个窗口内交换分屏**

- 在「交换分屏」缩略图里，把一格拖到另一格。看到两格高亮和「松开交换」后松手即可。比如左一右二时，将右上拖到右下，左侧保持原样。也可以依次点击两格。点击同一格两次或拖到图外松手可取消。
- 编号、颜色和标题对应所选窗口的分屏。分屏内的所有标签一起移动，分隔线比例保持原样，空白分屏也可以交换。点「撤销分屏调整」可撤回最近一次交换。单栏时不显示交换图。

**把主窗口和副窗口的项目对调**

- 只有一个副窗口时，点顶部「主副屏互换」立即执行。有多个副窗口时，先点目标窗口卡片，再点「主副屏互换」。主副窗口按 Orca 的窗口身份区分，与 Windows 的主显示器设置无关。
- 例如主窗口显示 Orca，副窗口显示网关平台。互换后，网关平台回到主窗口，Orca 出现在原副窗口的位置。客户端先把主窗口当前工作区移到新窗口，确认接收和定位后再收回旧副窗口。过程中可能短暂出现第三个窗口。想换回去，再执行一次互换。
- 两边属于同一工作区时，以两边的分屏组为单位交换。标签回到原有标签栏时沿用 Orca 的合并规则。遇到多项目共用一个副窗口、嵌套归属、同一工作区含无法移动的空分屏或目标已变更等情况，可能无法直接互换。若提示未确认，请先刷新查看当前窗口归属。

| 保存范围   | 保存和应用的内容                                               |
| ---------- | -------------------------------------------------------------- |
| 所选窗口   | 只改选定窗口当前项目的分屏、比例和标签分组，不移动窗口         |
| 同项目多窗 | 同一主机、同一工作区的多个窗口及其位置，对应旧版「当前项目」   |
| 通用模板   | 只取所选窗口的结构和比例。可以给不同项目套用，不带走原项目标签 |
| 多屏组合   | 各窗口当前显示的项目、分屏、位置和大小，对应旧版「所有项目」   |

- 「撤销分屏调整」作用于带勾的目标窗口。「撤销窗口方案」从发起窗口回退最近一次多窗口方案。关闭窗口后撤销记录失效。拖动分隔线时靠近 25%、1/3、50%、2/3、75% 会吸附，按住 Shift 可微调，双击均分。
- 沿用本机已有方案，最多 48 套。应用组合前请在各窗口打开相应项目。项目切换、标签变动、窗口未响应或匹配不明确时，请刷新后核对。若部分窗口已调整，可尝试撤销。布局不会重建已关闭的终端，也不会替你打开未运行的项目。
- 分屏比例及窗口排列保存在本机。涉及标签分组和移动的操作沿用 Orca 的工作区归属规则，服务端布局变化时优先采用服务端的新结构。

入口位于 `src/renderer/src/custom/{Layouts,LayoutTargets,PanePreview,DeskButtons}.tsx` 与 `app-shell/chrome/TitlebarLeftControls.tsx`。分屏交换、方案保存和应用位于 `layout-model.ts`、`layout-book.ts`、`desk-layout.ts`、`desk-workspace.ts` 和 `window-arrangement.ts`。主副窗口互换由主窗口中的 `desk-exchange.ts` 协调，使用 Orca 的窗口归属接口，窗口尺寸由 `src/main/window/ownership/desk-bounds.ts` 处理。

终端草稿位于 `src/renderer/src/custom/{TerminalDraft,TerminalToolsMenu}.tsx`、`terminal-registry.ts` 和 `components/terminal-pane/context-menu/`。

公共桌面入口位于 `src/renderer/src/custom/{DeskPanel.tsx,desk-shortcuts.ts,desk-actions.ts,desktop-copy.ts}`。定制操作提供中英文文案，中文界面显示中文，其他语言回退到英文。方案 B 的安装与回滚见第六节。

### 侧栏适配使用说明（B 类 UX-15 至 UX-24）

左栏按「一行一个工作区、先看谁在等你」整理，右栏改为终端的配套工具。全部是 Windows 客户端渲染层和主进程改动，不改 WSL 服务、共享状态和手机端。新开关都存在本机 localStorage，同一客户端的多个窗口自动同步，两台电脑各自保留。

| 编号  | 提交主题                                                                                           | 作用                                                              |
| ----- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| UX-15 | `feat(sidebar): quiet folder-group headers and hide the connected server mark`                     | 项目组头改为灰色小标签，卡片不再重复显示服务器图标                |
| UX-16 | `feat(sidebar): show compact agent marks on the workspace title row`                               | Agent 标记移到标题行，大多数工作区只占一行                        |
| UX-17 | `feat(sidebar): merge single-workspace projects into one row`                                      | 只有一个工作区的项目合并成一行                                    |
| UX-18 | `feat(sidebar): badge workspaces with the screen that shows them`                                  | 卡片显示「屏 N」，点击切到那个窗口                                |
| UX-19 | `feat(sidebar): show a mini rail of workspaces when the list is collapsed`                         | 左栏折叠后显示 44px 迷你栏                                        |
| UX-20 | `feat(right-sidebar): keep only titled Files and Changes tabs in the top activity strip`           | 右栏顶部只留「文件」「改动」两个带文字的标签                      |
| UX-21 | `feat(right-sidebar): add VS Code, Explorer, path and terminal actions to explorer rows`           | 文件树右键补齐 Windows/WSL 操作，双击用 VS Code 打开              |
| UX-22 | `feat(right-sidebar): list uncommitted files above the explorer tree and hide dotfiles by default` | 文件页顶部「本次改动」，点号文件默认隐藏                          |
| UX-23 | `feat(right-sidebar): choose a docked, floating or hidden right panel from its toggle`             | 右栏可选常驻、浮窗、隐藏                                          |
| UX-24 | `fix(titlebar): reserve top chrome row when right sidebar hides on Windows`                        | Windows 右栏隐藏或浮窗时预留 36px 顶部壳栏，避免 `— □ ×` 遮挡终端 |

#### UX-15 至 UX-19 · 左栏

- **分组与图标**：文件夹项目组显示为灰色小字、折叠箭头和工作区数量，点击整行折叠。服务器连接正常时卡片不再显示服务器图标；断开、连接中、发行版停止时照常显示。
- **标题行 Agent**：v2 卡片在紧凑模式下，把 Agent 标记放在名称右侧，后面是「待处理 / 失败」胶囊和时间。展开 Agent 列表的箭头保留在标记旁边。
- **合并单工作区项目**：项目里只有一个顶层工作区时，不再显示项目头，卡片前显示项目色标。右键卡片 →「项目」可新建工作树、打开项目设置，或选「不合并显示（可拖动排序）」恢复项目头后拖动调整顺序，排好后在侧栏选项「卡片显示 → 侧栏」里重新勾选「合并单工作区项目」。WSL 停止或项目扫描失败时，原来项目头上的提示和恢复按钮改在卡片标题行显示。出现第二个工作区或子工作区时自动恢复项目头。同一项目分布在多台主机时不合并。
- **屏幕标记**：同一台电脑打开两个及以上窗口时，正在显示的工作区旁出现「屏 N」，编号与「布局」面板一致，蓝色表示当前窗口。点击灰色标记会切到对应窗口。独立工作区窗口和标签窗口按它们占用的工作区计算；主窗口按真正显示的工作区计算，切到设置页或新建工作区界面时不算。主窗口侧栏里显示为窗口标记的行（工作区已弹出到别的窗口）也带「屏 N」，在箭头图标左侧。各窗口只写自己的记录，在获得或失去焦点、调整大小、切换工作区时更新一次，不常驻轮询。最小化的窗口不计入。只统计本机客户端的窗口，不含另一台电脑和手机。窗口只是被拖到另一块屏而没有触发焦点或尺寸变化时，编号要等下一次聚焦才更新。
- **迷你栏**：折叠左栏后出现 44px 迷你栏，按侧栏顺序列出工作区，分组之间有细线。右上角圆点表示状态：橙色待处理、红色失败、蓝色运行中、绿色已完成。左下角的数字表示该工作区正在另一块屏上显示。单击切换工作区，双击切到显示它的窗口，顶部按钮展开左栏。不需要时关闭「卡片显示 → 侧栏 → 折叠时显示迷你栏」。
- 实现位于 `src/renderer/src/custom/{quiet-group-header,merged-project-rows,MiniRail,SidebarPrefRows,screen-presence,sidebar-card-parts}.tsx`、`card-template-patch.ts`、`sidebar-{prefs,copy}.ts`。上游接入点：`SectionHeader.tsx`、`virtual-row-dispatch.tsx`、`item-row.tsx`、`VirtualizedWorktreeViewport.tsx`、`default-workspace-card.ts`、`card-element-registry.ts`、`worktree-card-runtime-host-mark.tsx`、`worktree-card-display-menu.tsx`、`AppShellLeftColumn.tsx`、`AppWorkspaceShell.tsx`。模板补丁找不到预期结构时保留上游原模板，不报错。

#### UX-20 至 UX-24 · 右栏与窗口控制防遮挡

- **两个标签**：活动条在顶部时只显示「文件」和「改动 N」，顺序固定，不能拖动。Checks、端口、Agents、插件面板在右侧 `⋯` 菜单里，原快捷键仍能直接打开。没有 git 的文件夹工作区只有「文件」。bot 页面不变。
- **文件树右键**：本机 Windows 或本机 WSL（包括 UX-2 认可的手动回环配对）才显示「在 VS Code 中打开」直开、「在资源管理器中显示」「复制 WSL 路径」「复制 Windows 路径」。归属按文件所在的实际主机判断：WSL 服务管理的 SSH 主机、家里经 Tailscale 连接的工作区按远程处理，只保留 Orca 原有的远程操作，不会打开本机同名文件。VS Code 打开 WSL 目录用 `--remote wsl+发行版`，单个文件用 `--file-uri`。手动回环配对下，只有本栏的「在 VS Code 中打开」、双击和「本次改动」的 VS Code 按钮可用，Orca 原有的「Open in」菜单保持禁用。
- **插入到当前终端**：只在 Windows 桌面端出现，文件必须和终端在同一台主机上。本机 WSL Shell 会自动换成 Linux 路径。路径含控制字符，或在 Windows Shell 中含 `$`、反引号、`%`、`"` 或 PowerShell 弯引号时不插入；无法确认终端的 Shell 类型（例如终端刚启动）时也不插入，请改用复制路径。插入后不回车。
- **双击文件**：Windows 桌面端默认用 VS Code 打开，不可用时退回 Orca 原来的双击行为。单击仍是 Orca 预览。资源管理器工具栏 `⋯` →「双击文件打开方式」可改为「Orca 编辑器」。macOS、Linux 默认保持上游行为。
- **本次改动**：文件页顶部「本次改动 · N」列出未提交文件，已跟踪的改动排在前面。点击打开 diff，悬停显示「VS Code」「复制路径」。最多 8 行，超出时点「全部 N 项」跳到「改动」。未跟踪文件超过 20 个时（如构建产物、未忽略的生成目录）不逐个列出，合成一行显示数量和最多的目录；「改动」标签上的数字只算已跟踪改动。未跟踪文件很多的仓库，git status 本身就慢，可在该仓库的 `.gitignore` 或 `.git/info/exclude` 里忽略这些目录。数据与文件树着色同源，不新增轮询。
- **点号文件**：每个工作区默认隐藏，按 `Ctrl+Shift+.` 或树底部的「显示」切换。「在文件树中显示」点号文件时会立即显示点号文件并定位；编辑器打开点号文件时不会自动显示。显示状态按工作区记在本机，工作区改名或迁移后恢复隐藏。上游共享状态里的点号开关不再读写。
- **右栏显示方式**：右键右栏切换按钮，选「常驻」「浮窗」或「隐藏」。左键和快捷键仍是显示或隐藏，按当前方式显示。浮窗盖在工作区右侧，不改变终端尺寸，避免 Claude Code、Codex 因窗口变化整屏重绘。浮窗在通知和浮动终端之下。按 `Esc`（焦点不在终端或输入框时）、再点切换按钮或点击面板外关闭，可拖拽调宽，点面板头部的图钉改回常驻。
- **窗口控制防遮挡（UX-24）**：在 Windows（及右侧原生按钮的 Linux）桌面端，当右栏处于**隐藏**或**浮窗**状态时，主窗口与弹出的副窗口/标签窗口会在工作区卡片上方挂载一条 `36px`（`--app-header-height`）的 `--shell-frame` 顶栏（`[data-workspace-top-chrome]`）承接窗口拖拽、右栏切换按钮（与展开态 `0px` 水平对齐）和原生 `— □ ×` 按钮，同时同步 `TitleBarOverlaySync` 为 `frame` 底色并释放标签栏两侧占位。这样单栏与分屏右上角终端的边框、圆角、`⋯` 菜单和运行流光均 100% 不被 `— □ ×` 裁切；右栏**常驻展开**或 **F11 全屏**（以及 macOS / Web / Linux 平铺模式）时零高度开销；浮窗展开/收起保持 `0px` 工作区重排（不触发 PTY 尺寸变化），折叠左栏 + AppRail 时自动关闭 `cardBelowHeader` 避免双层顶栏。
- Cursor 通过 `--file-uri` 打开 WSL 单个文件时不加 `--new-window`，其他情况保持上游行为。
- 实现位于 `src/renderer/src/custom/` 下的 `right-panel-{prefs,copy,tabs,file-actions,terminal-insert}.ts`、`RightPanelFileMenu.tsx`、`ExplorerChanges.tsx`、`explorer-dotfiles.ts`、`RightPanelDock.tsx`，顶部壳栏防遮挡位于 `src/renderer/src/app-shell/chrome/{workspace-top-chrome.ts,TitleBarOverlaySync.tsx,sync-title-bar-overlay-colors.ts}`、`App.tsx`、`AppWorkspaceShell.tsx`、`TabGroupHeaderStrip.tsx`、`TeammateViewingRow.tsx` 与 `main.css`，主进程 `src/main/ipc/shell/shell-owned-path-target.ts` 与 `src/main/external-editors/external-editor-launch.ts`。

#### 验证边界与回滚

- 已验证：`pnpm tc:web`、`pnpm tc:node`、改动文件的 `oxlint` 与 `oxfmt`，右栏活动条、文件树目录与外部编辑器相关测试（56 个文件、353 个测试）。Codex 只读评审两轮，阻塞项均已处理；第二轮之后的修复（回环 WSL 只在本栏入口放行、PowerShell 弯引号、Shell 类型确认、点号文件定位时序、合并表头吸顶边界）未再经独立评审。界面用组件 fixture 截图核对（`custom/SidebarAdapt:*`、`custom/right-panel-tabs:*`、`custom/RightPanelFileMenu:*`、`custom/ExplorerChanges:*`、`custom/RightPanelDock:*`，浅色和深色），全部使用模拟数据。fixture 截图需设置 `ORCA_FIXTURES_BROWSER=~/.cache/ms-playwright/chromium-1148/chrome-linux/chrome`。
- 未在真实 Electron 窗口中验证：合并行与项目吸顶、恢复项目头后的拖动排序、多窗口屏幕标记、浮窗遮挡与关闭、VS Code `--file-uri` 打开 WSL 单个文件、手动回环配对下的 VS Code 放行。装补丁后请在公司电脑上逐项试一次；家里电脑确认远程工作区的右键菜单不出现本机路径操作。
- 单项不满意时先用开关关闭（合并单工作区项目、迷你栏、双击打开方式、右栏显示方式）。整体回滚使用补丁目录的 `rollback-patch.bat`。

### Windows 桌面轻量模式与闲置会话（B 类 UX-25 至 UX-30）

**UX-25 · 桌面轻量模式** 在 Windows 标准桌面启动时默认开启。设置中搜索「桌面轻量模式」，或打开「外观 → 界面 → 高级」。关闭后完整退出并重新启动 Orca，即可恢复原来的后台行为。主副窗口使用本次启动时的同一份选择。两台电脑各自设置，不写入配对的 WSL 主机。Web、手机、独立服务和实验性的 backend 启动路径保持原行为。开关经本机设置保存为 `windowsDesktopLite`。

| 编号  | 轻量模式开启时                                                                                                                                                                                                                                | 保留的操作                                                                                                                                    |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| UX-26 | 停止普通插件市场的启动拉取与自动更新。主题、语言的被动查询只读缓存。                                                                                                                                                                          | 打开插件市场时加载目录，支持手动刷新、安装和更新。已安装插件、团队策略和安全检查保留。                                                        |
| UX-27 | 不启动工作区端口定时扫描，不因终端输出地址或新建浏览器标签扫描。状态栏保留端口图标。                                                                                                                                                          | 右栏「⋯ → 端口」和状态栏弹窗打开时按主机扫描。可手动刷新。SSH 端口转发、已有隧道和远端 localhost 路由保留。其它位置的端口提示只反映上次结果。 |
| UX-28 | 隐藏本机 Bots 导航与设置，停止列表、分组和专属状态订阅。                                                                                                                                                                                      | 保留主机归属识别、普通聊天及远程文件夹移动。不会停用服务端的 Bot 或自动化。                                                                   |
| UX-29 | 暂停本机的 PR、CI 和关联 GitHub Issue 后台刷新，跳过自动识别终端和聊天中的 PR。本机独立聊天的 PR、CI 监视不启动。多仓库任务文件夹打开 PR 弹窗时才读取，Checks 面板不随窗口切回重读，磁盘空间卡片悬停只读一次 Issue。PR 更新控件显示「手动」。 | 可主动打开 Checks 或刷新。Git 状态、文件树、「本次改动」、Diff 和 VS Code 入口保留。配对主机自身的刷新设置不变。                              |

入口位于 `src/main/custom/desktop-lite.ts`、`src/preload/api/platform-bridge.ts`、`src/renderer/src/custom/desktop-lite*.ts`。主进程在配置载入后决定本次启动模式，渲染进程从窗口启动参数读取。插件控制在 `main-process-plugins.ts` 和 `plugin-marketplaces.ts`，本机聊天的 PR 监视在 `pr-watch-runtime.ts`，渲染端的后台服务由 `AppBackgroundServices.tsx`、`ActiveWorkspaceSyncGate.tsx` 和 `use-app-shell-services.ts` 等入口控制。

#### UX-30 · 闲置会话

- 按 `Ctrl+Shift+F6`，点击「闲置 ≥ 15 分钟」。仅检查这台 Windows 客户端各窗口持有的终端和独立 Agent 聊天。新建后从未输入，或提交完整的 `/clear` 后未再输入，满 15 分钟才会列出。一次普通输入就会结束本次计时，已有对话放置再久也不会因此进入列表。切换焦点和普通输出不重置计时。终端上切换的聊天视图沿用终端身份，聊天里的 `/clear` 在回车确认提交后才开始计时。多行输入框（`Ctrl+Shift+F8`）里保留的未发送草稿会让该终端不进入列表。
- 点「刷新」重新核实，按项目、标题、窗口编号或类型筛选，点击会话可以跳转。点「批量关闭匹配项」后确认一次。已标记正在查看的终端跳过。关闭终端前需要主机证明 shell 空闲：配对 WSL 主机和 Windows 本机的 PowerShell、cmd 一般可以证明，本机 `wsl.exe` 终端无法证明，会被跳过；前台是对应智能体 CLI 的终端只在手动批量时关闭；没有 hooks 的智能体（如用另一个 `CLAUDE_CONFIG_DIR` 启动的 Claude）按前台进程识别类型。关闭可能结束共享主机上的会话，手动关闭远程独立聊天前请确认其他设备无人使用。结果显示已请求和跳过或未确认数量。
- 「自动关闭后台闲置会话」与轻量模式独立，默认关闭，存于本机 `orca.custom.autoCloseIdle.v1`，同一客户端跨窗口同步。开启后约每分钟检查一次后台标签，关闭后停止。状态变化、固定、运行、等待、草稿、多个终端叶子、主机证据不足或进程状态无法核实时跳过。自动关闭只处理这台电脑上的终端：配对主机的终端在客户端看不出是否带启动命令，一律只能手动批量关闭。快捷命令、智能体启动等带启动命令打开的终端和浮动面板里的会话也不自动关闭。被拒的会话 15 分钟内不再重查，状态变化后重新检查。终端会检查手机接管、远程显示和主机最后输入时间。独立聊天的接口缺少跨设备查看证明，远程独立聊天只允许手动处理，本机独立聊天有手机或运行时配对授权时也不自动关闭。
- 程序只记录输入标记和时间，不记录输入正文。终端识别实际提交的完整 `/clear`，不会根据输出内容猜测。恢复的会话、编辑过的命令、主机不支持确认、时钟偏差或重启后缺少清空回执时可能不会列出。远程终端关闭绑定到当时的终端句柄，拒绝和超时均不强制重试。远端输入检查和关闭分两次请求完成，无法排除检查后其他设备立即开始使用的情况。已知限制：非 Codex 智能体的聊天发送在正文已送达、回车被拒时仍报告已提交，带图片的 `/clear` 也按清空处理；轻量模式下不加载 Bot 目录，认不出 Bot 主页标签；输入标记按会话存在 localStorage，关闭后不清理（每条几十字节）。
- 入口位于 `src/renderer/src/custom/{SessionList,IdleSessions}.tsx`、`idle-*.ts` 和 `desk-requests.ts`。每个窗口负责复核自己的会话。输入标记分别来自终端已发送输入、聊天草稿、聊天清空结果与多行输入框。

**验证范围** 使用模拟数据检查 Windows 轻量模式、完整模式、主副窗口启动参数、按需加载、闲置筛选与关闭时的输入竞态。已做定向测试和浅色、深色组件校验。进程证明、草稿保护、聊天 `/clear` 提交时机和启动命令排除有单元测试（`idle-state.test.ts`、`idle-input.test.ts`），轻量模式下的 PR 与 Issue 按需读取只做了类型检查和完整模式回归。尚未在真实 Windows 双机、手机与 WSL 联机场景下关闭会话或测量性能。部署前先合入同版本的其他定制，统一构建 Windows 补丁。需要停止清理时单独关闭自动关闭开关。

### 「+」菜单账号启动项（B 类 UX-31）

- 打开 设置 → 智能体 →「「+」菜单账号启动项」，添加名称和命令（例如名称 `Claude C`、命令 `claude-c-skip`）。图标只用于显示，不改变启动方式。显示范围可选全部、仅类 Unix shell（WSL、Linux、Git Bash、macOS）或仅 Windows PowerShell、cmd，按新终端实际使用的 shell 判断。
- 标签栏「+」里的智能体列表上方会出现这些条目，搜索框也能搜到。点击后像「+ 新建终端」一样开一个终端标签，并由终端所在主机在 shell 就绪后输入命令并回车，在 Orca 新建终端里能手动运行的 alias 或脚本都能用。搜索框输入 `claude` 回车仍然打开默认 Claude；主机未连上或智能体列表还在加载时，搜索结果里的启动项暂不可选，菜单里的条目照常可点。打开失败会弹出提示。
- 配置存在本机 localStorage（`orca.custom.launchCommands.v1`），两台电脑各配一次，同一客户端的窗口自动同步。命令只能一行，不含控制字符，最多 512 字节，不要写入密钥。
- 启动的是普通终端，不走 Orca 的智能体启动链路：不注入启动参数，不做休眠和 resume。命令请写 alias 或脚本名，直接写 `claude`、`codex` 这类智能体命令时 Orca 可能按智能体启动处理。另一个 `CLAUDE_CONFIG_DIR` 默认没有 Orca 的 hooks，这时工作中、等待、完成状态依靠标题和前台进程识别，拿不到提问内容和会话 ID。要和默认 Claude 一样完整，在该账号目录 `settings.json` 的 `env.CLAUDE_CODE_PLUGIN_DIRS` 末尾追加 Orca 维护的 hook 插件目录（终端里 `echo $ORCA_CLAUDE_HOOK_PLUGIN_DIR` 可查，WSL 上一般是 `~/.orca/claude-hook-plugin/orca-status-hooks`，用 `:` 分隔，先备份），用 `CLAUDE_CONFIG_DIR=<目录> claude plugin list` 确认 `orca-status-hooks` 显示已加载。插件随 Orca 升级原地更新，在 Orca 之外不做任何事。不要再把默认目录里的 Orca hook 条目复制进去，否则每个事件会上报两次。hook 文本不含账号目录，账号由会话记录路径区分；装上后休眠和重启 resume 会加上该目录的 `CLAUDE_CONFIG_DIR=` 前缀，bash 会照常展开 `claude` alias；会先跑其它初始化脚本的 wrapper 在 resume 时会被绕过，这类账号不要装。闲置会话：从未输入或在终端里提交 `/clear` 后满 15 分钟会列出，可手动批量关闭，不会被自动关闭。Windows 本机工作区需要在 PowerShell `$PROFILE` 里定义同名函数才能用同一条命令。
- 入口位于 `src/renderer/src/custom/launch-command*.ts`、`LaunchCommandMenuItems.tsx` 和 `LaunchCommandSettings.tsx`，上游只改「+」菜单、搜索选项、智能体设置页及其搜索项的挂载点。启动路由照抄 `openNewTerminalTabInWorkspace`，升级上游后要对照该函数复核。

### 原生配置偏好（无需改代码，在设置 UI 配置即可）

- **终端分隔线显眼配色**：`设置 → 终端` 中直接配置 `分隔线颜色（浅色/深色）`、`分隔线粗细`、`非活动窗格不透明度`。建议选用与 Shell 输出不易撞色的琥珀橙（`#F59E0B` / `#FF9F1C`）、品红紫（`#D946EF` / `#EC4899`）或珊瑚红（`#F43F5E`）。

---

## 三、仓库结构与稀疏检出说明

为了避免拉取 5GB+ 完整历史以及移动端/文档大体积二进制素材，本仓库采用 `--depth=1 --filter=blob:none` + `--cone` 稀疏检出模式：

- **已检出目录**（桌面端开发、类型检查与方案 B 编译所需全部源码）：根目录文件、`src/`、`cloud/`（`src/main` 类型引用）、`native/`（pnpm workspace 解析所需）、`config/`、`resources/`、`scripts/`、`skills/`、`.github/`，以及自定义目录 `.agents/`、`.claude/`、`scripts/custom/`。
- **默认跳过目录**：`mobile/`、`docs/`、`examples/`、`tests/`、`Casks/`。
- 如需额外检出某个目录（例如跑 `tests/` 里的单测）：
  ```bash
  git sparse-checkout add tests
  ```
- 如需恢复完整检出：
  ```bash
  git sparse-checkout disable
  ```

---

## 四、新增定制的开发与提交规范

1. 确认当前处于 `custom` 分支且工作区干净：
   ```bash
   git checkout custom
   git status
   ```
2. 按功能拆分提交：
   - **代码定制 commit**：只改业务源码，1 项功能/修复 = 1 个独立 commit，使用 `fix(scope): ...`（A 类）或 `feat(scope): ...`（B 类）。
   - **元信息 commit**：更新 `CUSTOMIZATION.md` 登记表、规则文件或 `scripts/custom/` 时单独提交（`chore(custom): ...`），放在 commit 栈顶部或底部，避免与源码 patch 纠缠。
3. 提交前按上游规范做局部检查（**禁止直接运行裸 `tsc`**，上游要求使用 `tc:*`）：
   - 单个改动文件的轻量 `oxlint` / `oxfmt` 可留在本机 WSL，重型类型检查、测试与 `check:changed` **默认卸载到 `ssh 5090`**（详见第六节）：
   ```bash
   pnpm exec oxlint <改过的文件>
   pnpm exec oxfmt --write <改过的文件>
   ./scripts/custom/remote-5090.sh check --tc node --tc web
   ./scripts/custom/remote-5090.sh test <受影响测试文件>
   ./scripts/custom/remote-5090.sh check --changed
   ```
4. 同步推送到个人 Fork 备份：
   ```bash
   git push --force-with-lease origin custom
   ```

---

## 五、上游更新合并（Rebase）标准流程

Orca 发版较频繁，建议**每 1–2 周或有重要功能/修复时同步一次**，不必追每个日常小版本。

### 方式 1：一键脚本（推荐）

```bash
cd ~/code/custom_tool/orca

# 同步到指定官方版本（推荐与 Windows 侧准备升级的版本一致）
./scripts/custom/sync-upstream.sh v1.4.325

# 或自动拉取上游最新 vX.Y.Z tag
./scripts/custom/sync-upstream.sh --latest
```

### 方式 2：等价手动命令

```bash
cd ~/code/custom_tool/orca
OLD_BASE=$(git describe --tags --abbrev=0 custom)
NEW_TAG=v1.4.325

GIT_LFS_SKIP_SMUDGE=1 git fetch upstream --depth=1 --filter=blob:none tag "$NEW_TAG"
git rebase --onto "${NEW_TAG}^{commit}" "${OLD_BASE}^{commit}" custom
```

### 冲突处理决策

1. **A 类（上游 Bug 修复）发生冲突或变成空 commit**：
   - 先检查上游新版本对应文件是否已经官方修复该 Bug；
   - 若已修复：直接 `git rebase --skip` 丢弃该 commit，rebase 完成后更新 `CUSTOMIZATION.md` 移除该条 A 类登记；
   - 若未修复只是周边代码重构：按新代码结构适配并 `git add` → `git rebase --continue`。
2. **B 类（个人交互偏好）发生冲突**：
   - 保留上游周边重构，将个人偏好逻辑重新接入对应入口；
   - `git add <file>` → `git rebase --continue`。
3. **随时可安全取消**：`git rebase --abort`。

### Rebase 后必做校验

```bash
# 若 pnpm-lock.yaml 有变化，更新依赖（方案 B 在 WSL 只需 JS 构建，用 --ignore-scripts 跳过无用的 120MB Linux Electron 下载）
pnpm install --frozen-lockfile --ignore-scripts && pnpm run build:packages

# 类型检查（默认卸载到 5090，同步时会自动按 lockfile 增量更新远端依赖）
./scripts/custom/remote-5090.sh check --tc node --tc web

# 推送更新后的 custom 分支到个人 Fork
git push --force-with-lease origin custom
```

---

## 六、编译与部署方案

### 5090 远程测试与打包规则（默认卸载重型任务）

本机 WSL 内存仅约 23 GiB 且常驻承载公司/家里/手机三端共享的生产 `orca-server` 与活跃终端会话；`ssh 5090` 拥有独立的 32 核 CPU、125 GiB 内存、756 GiB 可用 NVMe 以及无头 Chromium/Playwright 环境。**AGY、Claude Code、Codex 三端代理在 WSL 开发时默认遵循以下分工**：

| 执行位置        | 负责任务                                                                                                                                                  | 说明                                                                                                           |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **本机 WSL**    | 代码阅读与编辑、`git` 操作（`status` / `diff` / `commit` / `push` / `sync-upstream.sh`）、针对单文件的轻量 `pnpm exec oxlint` / `pnpm exec oxfmt`         | 保持低内存占用与源码真源在本地，零延迟编辑与提交                                                               |
| **远端 `5090`** | `pnpm tc:node` / `tc:web` / `tc:cli`、`vitest`（`pnpm test`）、`pnpm check:changed`、Playwright / Chromium UI 与 fixture 校验、Windows 完整更新包编译打包 | 通过 `scripts/custom/remote-5090.sh` 自动同步并执行（全程自带 `ORCA_BACKGROUND_LAUNCH=1`），不挤占本机生产服务 |

**常用命令（`scripts/custom/remote-5090.sh`）**：

```bash
# 1. 首次一次性零 sudo 初始化 5090（装用户态 pnpm/7zz/bun、稀疏检出含 tests/docs、装依赖并编 packages）
./scripts/custom/remote-5090.sh bootstrap

# 2. 只读查看 5090 资源、工具链、当前 HEAD 与已缓存官方基线版本
./scripts/custom/remote-5090.sh status

# 3. 同步本地 HEAD + 基准 ref + 未提交改动到 5090（后续 check/test/package/exec 均会自动先 sync）
./scripts/custom/remote-5090.sh sync

# 4. 远端类型检查与变更门禁（不带参数默认执行 --changed，自动以 origin/custom 为基准）
./scripts/custom/remote-5090.sh check --tc web
./scripts/custom/remote-5090.sh check --tc node --tc web
./scripts/custom/remote-5090.sh check --changed

# 5. 远端运行定向单测（默认 --maxWorkers=4）
./scripts/custom/remote-5090.sh test src/renderer/src/app-shell/chrome/workspace-top-chrome.test.ts

# 6. 远端执行任意校验命令（如组件 fixture 截图、Playwright 脚本）
./scripts/custom/remote-5090.sh exec pnpm fixtures:shot custom/RightPanelDock:widthStaysPut

# 7. 远端构建并回传完整 Windows 更新包（build-win-patch.sh 在 WSL 上默认自动调用此入口）
./scripts/custom/remote-5090.sh package --portable-dir /mnt/d/Orca/Updates --stage-dir /mnt/d/Orca/Updates/1.4.312-Custom

# 8. 手动清扫 5090 与本机残留临时文件及旧版基线缓存（按需加 --local-cache / --local-tmp / --force）
./scripts/custom/remote-5090.sh clean
```

- **缓存、回传与自动收口**：官方 Windows 二进制基线缓存（`~/.cache/orca-custom-win-base/<ver>/`）保存在 `5090` 的 NVMe 上，每版仅下载一次，默认自动仅保留当前版本与最近 1 个旧版本（共 2 个版本，可通过 `--keep-base-versions N` 或 `ORCA_WIN_BASE_KEEP` 调整），每次命中或刷新都会顺手清扫超过 1 小时的中断残留（`.extracting-*` / `.asar-repack-*` / `.pkg-work-*` / `downloads/*.part`）；远端打包中转目录 `.tmp/remote-win-out/<run_id>` 与本地 `.part` 传输文件均在退出时自动删除，并在下次打包时兜底清扫超时的孤儿残留；拉回 `D:\Orca\Updates\` 并校验通过后，还会自动清掉更早且**未安装**的草稿定制包（始终保留本次新包、当前 `App/resources/app.asar` 对应的现役回滚包与官方 `.exe`，传 `--keep-old-packages` 可关闭）。同时不要把手工验证脚本或打包产物长期遗留在仓库 `.tmp/` 中。
- **主机与路径覆写**：可通过前置参数 `--host HOST` / `--remote-repo PATH` 或环境变量 `ORCA_REMOTE_HOST`（默认 `5090`）、`ORCA_REMOTE_REPO`（默认 `~/code/custom_tool/orca`）覆写；本地 `build-win-patch.sh` 在 WSL 检测到 `ssh 5090` 可解析且未传 `--local` / `--win-resources` 时自动卸载至 `5090`，仅在需要强制本机编译时传 `--local` 或 `ORCA_BUILD_LOCAL=1`。

---

### 方案 B（主力推荐）：官方二进制基线缓存 + 本地纯 JS 构建完整更新包

**核心优势**：

- **每版仅下载一次官方二进制基线**：首次针对目标上游版本 `vX.Y.Z` 构建时，`scripts/custom/official_win_base.py` 自动从 `stablyai/orca` GitHub Release 拉取并校验官方 `orca-windows-setup.exe`（校验 `latest.yml` SHA-512 与 Release SHA-256，校验内嵌 `app.asar` 版本），原子解包缓存到 `~/.cache/orca-custom-win-base/<ver>/`（可通过 `--base-cache-dir` 或 `ORCA_WIN_BASE_CACHE` 覆写）。同一版本后续本地优化全部命中本地缓存（`<0.3s` 校验、零网络下载、零重复解包）。
- **WSL 内零原生编译链**：只需 Node/pnpm 编 JS 层（`build:cli` + `build:electron-vite`），自动按上游 `config/electron-builder.config.cjs` 的 `asarUnpack` 规则重打包 `app.asar` 与 `app.asar.unpacked/out/**`，再叠加至官方签名 `Orca.exe` / DLL / `locales/` / 原生模块树。
- **自包含跨版本完整更新包**：默认输出完整 ZIP（含 `_orca-manifest.txt` 全量 SHA-256 清单、事务换装脚本与一键跨版本回滚），**不再要求公司/家里 Windows 电脑先装官方版升级**，任意旧版（如 `1.4.300 → 1.4.312`）及同版本修订均可双击直接更新。

#### 完整升级与本地迭代步骤

1. **同步上游版本并安装依赖**（仅升级上游新版本时执行；同版本本地迭代可跳过）：
   ```bash
   cd ~/code/custom_tool/orca
   ./scripts/custom/sync-upstream.sh vX.Y.Z
   # 首次或 lockfile 变更时执行（WSL 无需 Linux Electron 二进制，--ignore-scripts 避免下载 120MB 二进制卡住）
   pnpm install --frozen-lockfile --ignore-scripts && pnpm run build:packages
   ```
   > 若本地 `pnpm` 版本低于 `package.json` 的 `packageManager` 声明，可先执行 `corepack enable && corepack prepare --activate` 或通过 `pnpm` 自动切换。
2. **编译桌面 JS 并打包 Windows 完整更新包**：
   ```bash
   # 默认（WSL 上自动卸载到 5090 编译并回传）：输出完整 ZIP 与 .sha256 到 /mnt/d/Orca/Updates
   ./scripts/custom/build-win-patch.sh

   # 同时输出立即可双击运行的解压目录（不会修改运行中的 /mnt/d/Orca/App）
   ./scripts/custom/build-win-patch.sh --portable-dir /mnt/d/Orca/Updates --stage-dir /mnt/d/Orca/Updates/1.4.312-Custom
   ```
   常用参数：
   - `--remote [HOST]` / `--local`（或 `ORCA_BUILD_LOCAL=1`）：显式指定远端构建主机（默认 `5090`），或强制在当前机器本地构建（关闭 WSL 自动卸载）；
   - `--skip-build`：复用当前已编好的 `out/`（仅改脚本或重打包时快速出包）；
   - `--full-js`：运行完整 JS 构建（含移动网页端）；
   - `--portable-dir DIR` / `--no-portable`：指定 ZIP + `.sha256` 输出目录（默认 `/mnt/d/Orca/Updates`）或跳过 ZIP；
   - `--stage-dir DIR`：额外生成可直接双击的解压安装目录；
   - `--base-cache-dir DIR` / `--refresh-base` / `--official-installer FILE` / `--keep-installer`：覆盖官方基线缓存路径、强制刷新缓存、复用本机已有官方安装包或保留安装包；
   - `--keep-base-versions N` / `--keep-old-packages`：控制官方基线缓存保留版本数（默认 `2`，`0` 为不自动裁剪），或保留 `Updates` 中更早的未安装草稿包；
   - `--win-resources DIR`：保留的旧版同版本局部补丁模式（直接写入 `resources/_patch-<ver>/`，禁止与 `--portable-dir` / `--stage-dir` 混用）。
3. **应用更新（在 Windows 侧执行）**：
   - 双击解压目录中的 `apply-patch.bat`；
   - 脚本先在临时目录完整校验全部文件 SHA-256（此时不打断运行中的 Orca），通过后仅请求主窗口优雅退出以保留副屏与分屏布局（**WSL 内的 `orca-server` 和所有终端会话保持存活**），在 `App` 同级目录建立 `_before-app-<hash>` 快照后执行原子换装，并通过桌面 `explorer.exe` 进程外脱离方式重启 Orca（关闭脚本 CMD 窗口不会连带关闭 Orca；资源管理器双击运行结束后自动暂停显示结果，命令行/`--check`/`--no-pause` 不阻塞）。
4. **跨版本升级时同步 WSL 服务端**：
   - 若从旧版本跨版本升级到新版本 `vX.Y.Z`，更新 Windows 客户端的同时请同步更新 WSL 内 `~/.local/share/orca-server/current` 并重启 `orca-serve.service`（用 `orca-ide status` 确认 `ready`），保持桌面端与服务端版本一致。
5. **一键跨版本回滚**：
   - 若新版本出现任何异常，直接双击同一解压目录中的 `rollback-patch.bat` 即可从 `App` 同级 `_before-app-<hash>` 快照完整恢复更新前的程序文件（支持多步链式跨版本回滚），随后脱离重启 Orca。

---

### Windows 通用更新包（家里和办公室）

两台电脑共用同一份 `Orca-Windows-<ver>-custom-<hash>.zip` 与 `.zip.sha256`。包内自带官方签名二进制与全部桌面定制，**支持跨版本直接升级与同版本修订覆盖**，无需提前运行官方安装程序；安装器不会修改 WSL 服务端（跨版本时脚本会提醒同步升级 WSL `orca-server`）。

Windows 脚本由 `scripts/custom/portable-update.ps1` 与 `scripts/custom/portable-cleanup.ps1` 经 `scripts/custom/portable_win_patch.py` 组装，自动保留安装目录内的 `Uninstall Orca.exe`（`unins*`）、`resources\windows-update-origin.txt` 与 `_backup*`/`_before*`/`_patch*`/`_orca-*`；备份目录位于 `App` 同级（`D:\Orca\_before-app-<hash>`），避免递归嵌套。

**发布与清理** · 两台电脑都使用 Orca 安装根目录下的 `Updates` 存放通用 ZIP、同名 `.sha256` 和解压目录。解压目录命名为 `<版本>`、`<版本>-<修订名>`（如 `1.4.312-CaptionFix`）或与 ZIP 主文件名相同。每次发布新修订时使用独立目录，旧包留到安装成功后再清理，不要手工覆盖还在使用的回滚入口。

- 打包器将构建时间和 `scripts/custom/portable-cleanup.ps1` 嵌入 `update.ps1`。优先按版本号比较，相同版本按构建时间比较，同时兼容旧版局部包与新版完整包格式。
- 安装成功后只检查当前更新目录里的定制 ZIP。校验文件存在时需与 ZIP 匹配，解压目录里的所有文件都与该旧包一致才清理；同时清扫 `Updates` 中超过 1 小时的中断 `.part`/`.tmp` 文件、`App` 同级超时残留的 `_orca-tmp-*`、已无对应更新包入口的失效旧 `_before-app-*` 完整备份（始终保留当前更新包的回滚备份），以及旧版局部补丁遗留在 `App\resources\` 内的 `_before-*` / `_backup-*` / `_patch-*` 目录。保留无法核对的目录、链接、混有其他文件的目录，以及当前包、更新的包和官方 `orca-windows-setup*.exe`。检查、回滚和安装失败均不触发清理。
- 当前更新包已安装时，可在对应目录用 `powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File ".\update.ps1" -Action Clean` 单独清理（不关闭或重启客户端）。

<!-- portable-guide -->

Orca Windows 完整定制更新包 · `<ver>`

1. 适用范围：内含官方签名的 Orca `<ver>` 完整 Windows 运行时二进制与当前全部桌面定制，支持从任意已安装旧版本直接跨版本升级，也支持同版本定制修订直接覆盖更新。保留这台电脑的账号、布局方案、配对信息和本地设置。
2. 解压准备：把整个 ZIP 复制到本机，解压到一个新目录（如 `D:\Orca\Updates\<ver>-Custom`）。若 Windows 标记了下载文件，请核对来源和 SHA-256 后，在 ZIP 属性中解除锁定再解压。保留内层 `payload.zip` 原样，不要解压内层压缩包。
3. 一键安装：保存编辑中的文件，双击 `apply-patch.bat`。脚本会先在临时目录完整校验全部应用文件（不打断运行中的 Orca），通过后优先识别运行中的客户端（或拖入 `Orca.exe`），仅请求主窗口优雅退出以保留副屏与分屏布局，自动在安装目录同级建立 `_before-app-` 更新前快照，换装完成后通过系统桌面脱离重启 Orca（关闭命令窗口不会关闭 Orca；双击结束会自动暂停便于查看结果）。
4. 跨版本服务端提醒：若从旧版本跨版本升级到 `<ver>`，请同步升级公司 WSL 侧 `orca-server` 至 `v<ver>` 并用 `orca-ide status` 确认就绪，以免桌面端与服务端版本不一致。在家通过 Tailscale 连接的工作区，底部应显示「远程」，点击 `D:\项目\a.txt` 按远端 `/mnt/d/项目/a.txt` 解析，找不到时不会误开家里本机同名文件。
5. 一键跨版本回滚：双击同一份解压目录中的 `rollback-patch.bat`。脚本会校验备份完整性、优雅关闭 Orca、完整恢复更新前版本的程序文件并脱离重启（支持多步链式回滚）。回滚前请保留安装目录同级以 `_before-app-` 开头的备份文件夹。
6. 命令行参数：
   - 仅校验更新包与当前客户端状态（不退出 Orca、不改文件、不暂停）：`.\apply-patch.bat --check`（命令行静默运行可加 `--no-pause`）；
   - 指定安装目录（回滚将 `Apply` 改为 `Rollback`）：

   powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File ".\update.ps1" -Action Apply -InstallDir "D:\Orca\App"

两个批处理入口仅在本次更新进程使用 `RemoteSigned`，无需修改电脑的长期执行策略。如果 Orca 提示保存文件，请在窗口内处理；若缩到托盘或无法确认主窗口，请从托盘退出。脚本最多等 60 秒，超时即停止，绝不强制结束进程。

若将 ZIP 和解压目录放在 Orca 安装根目录下的 `Updates` 中，安装成功后将自动清理可核对的更早定制 ZIP、对应 `.sha256`、干净解压目录、已失效的旧 `_before-app-*` 备份及遗留局部补丁目录，保留当前更新包与对应回滚备份、官方安装程序以及含有自定义文件的目录。本包只更新 Windows 应用程序文件，保留现有 WSL 服务、Tailscale 和配对信息。

<!-- portable-guide -->

---

### 方案 A（备选）：GitHub Actions (`windows-latest`) 全量编译完整安装包

**适用场景**：修改了 `native/`（Rust/C++）、Electron 启动壳配置，或想离线分发独立 `.exe` 安装包。

- 在自己的 Fork 仓库新增 `.github/workflows/custom-windows-build.yml`（不改上游自带 workflow，避免 rebase 冲突），监听 `custom` 分支或手动 `workflow_dispatch`，在 `windows-latest` runner 上执行 `pnpm install --frozen-lockfile && pnpm run build:win`，把 `dist/*.exe` 上传为 Artifact 或发布到个人 Fork 的 Release。
- **注意点**：
  - 自编译安装包没有官方数字签名，Windows SmartScreen 首次运行需手动点“仍要运行”；
  - 无法直接吃官方增量自动更新，升级需手动覆盖安装。

---

## 七、红线与排障备忘

1. **严禁直接改写运行中的 `profile-state.db`**：`D:\Orca\Data\profiles\local-default\profile-state.db` 处于 WAL 活跃同步状态，需要查数据时应先复制到 `/tmp` 只读查询。
2. **严禁泄露敏感信息**：不要把 `authToken`、SSH 密码、私人本机绝对路径提交到公开 Fork 或上游 Issue。
3. **文件锁提醒**：Windows `Orca.exe` 运行时会锁定 `app.asar`，不要在未退出 `Orca.exe` 时手动只覆盖 `app.asar.unpacked`（会导致主进程与渲染进程 chunk hash 不一致）。
4. **常用排障入口**：
   - 剪贴板异常时，先在每台电脑各自的记事本内用鼠标菜单复制并粘贴测试文字。若使用 ToDesk，可先关闭「控制 → 共享剪切板」。若仍失败，在对应桌面会话用 `GetOpenClipboardWindow` 检查持续占用剪贴板的程序。`GetClipboardOwner` 只表示内容归属。不要读取剪贴板正文，也不要在没有备用连接时结束被控端的远控进程。
   - 副屏分屏/窗口所有权问题：查 `/mnt/d/Orca/Data/logs/main.trace.ndjson` 中是否出现 `topology.refusal` / `window_not_owned`；
   - WSL 服务端状态与版本对齐：运行 `orca-ide status`；
   - 网络拉代码提速：Clash Verge Rev 的 `📥 高速下载` 组优先使用 BBR 优化后的 `azure-us` 兜底，拉取大仓库时优先用 `--depth=1 --filter=blob:none`。

---

## 八、已归档定制（上游已合入或不再需要）

- **UX-7 跨终端引用** 已于 1.4.312-Desk2 移除。右键引用、专用快捷键、拖选文字暂存和跨终端发送通道均已删除。正常终端复制粘贴与 UX-13 多行输入保留。
