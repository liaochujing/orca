# Orca 定制改动记录

> 记录 `custom` 分支上每项定制改了什么、怎么用、验证到哪一步和已知限制。开发规则、上游同步、构建打包与排障流程见 [CUSTOMIZATION.md](./CUSTOMIZATION.md)（通用），客户端与服务端各自的规则见 [CUSTOMIZATION-CLIENT.md](./CUSTOMIZATION-CLIENT.md)、[CUSTOMIZATION-SERVER.md](./CUSTOMIZATION-SERVER.md)。
>
> 新增或调整定制时：在登记表或对应使用说明里写编号（A 类 `BUG-n`、B 类 `UX-n`，编号不复用）、commit 主题、行为、入口文件、验证范围和限制，并在「更新记录」顶部加一行；上游合入或删除的定制移到文末「已归档」。

## 更新记录（新的在上）

- **2026-12-18 · WSL 服务端定制包 `68173ef3d8` + 1.4.312 定制包 `20aaa24e9f`**（构建自 `3b49ef25`，出包时工作区只有本条记录未提交；取代未安装的草稿 `6f6cb79806`）· UX-30 客户端重启后还没显示过的后台终端不再一律按「等待终端挂载（pending）」排除，新开或 `/clear` 后放在后台的 Claude Code 能进闲置列表；Agent 上报载入了已有对话（`claude --continue`、`--resume`、`/resume`）的终端改按不确定处理（服务端改动）。BUG-3 重启后启动时的服务端帧把分屏组改回第一个标签时，按记录改回来，不再把它当成你的选择存下。UX-32 拖到副屏的项目树可以点项目头、项目组头折叠。服务端由 `deploy-server.sh` 从 `dc59433a41` 升级，25 个终端全部保留；两台 Windows 都要更新客户端。
- **2026-12-18 · 1.4.312 定制包 `4189c9e4e7`**（构建自 `b6f7ac30`，出包时工作区只有本条记录未提交；取代未安装的草稿 `49b7b2618a`）· BUG-3 配对服务器的工作区重启后，每个分屏组回到退出前的标签，副屏和主窗口都是（此前全部回到第一个标签）；UX-33 左栏项目和项目组下面的工作区缩进加大，层级更明显；UX-32 可以把项目头或项目组头拖到副屏，一次搬走它下面的工作区。只更新 Windows 客户端，服务端不变。
- **2026-12-18 · WSL 服务端定制包 `dc59433a41` + 1.4.312 定制包 `200a430004`**（构建自 `fb9dd6ec`，出包时工作区只有本条记录未提交）· UX-30 Claude Code 的 `/clear` 以它自己的清空上报为准（含服务端改动）：手打、从斜杠菜单选中、从历史调出都算，服务端升级前就开着的会话也不用先按两次回车；Codex 仍按按键规则。闲置面板新增「未列出 · N」，写明每个会话被哪条规则排除。服务端由 `deploy-server.sh` 从 `bd3baf930e` 升级，28 个终端全部保留。本包同时带上下面两条此前未发布的整理（功能不变）。两台 Windows 都要更新客户端。
- **随 `200a430004` 发布** · 热点上游文件里的定制改成薄接入（功能不变）：`AppWorkspaceShell`、侧栏项目行、右栏切换按钮与懒加载宿主、`TabGroupPanel`、主窗口关闭、轻量模式设置项、回环 WSL 判断改由 `custom/` 下的替身组件或新文件承载，上游文件只留接入行；`App.tsx` 和 `runtime-environments.ts` 不再改动。各项整理已并进原功能提交，提交号随之改变，整理前的栈留在 `backup/custom-before-thin-hooks`。左栏迷你栏改为自带 `TooltipProvider`，上游 `AppShellLeftColumn.test.tsx` 的 3 个用例不再因定制失败。
- **随 `200a430004` 发布** · 定制样式从 `main.css` 末尾整体移到 `src/renderer/src/custom/custom-desktop.css`，由 `main.css` 末尾一行 `@import` 引入，功能不变（本机 Tailwind 编译与 5090 生产构建的 CSS 产物逐字节相同）。为让以后同步少冲突，定制栈逐个提交改写，提交标题不变、提交号改变，改写前的栈留在 `backup/custom-before-css-split`。
- **2026-12-18 · WSL 服务端定制包 `bd3baf930e` + 1.4.312 定制包 `f6335ba91b`**（构建自改写前的 `60df6410`）· UX-30 终端的打字与 `/clear` 改由终端所在主机判断（含服务端改动）：鼠标点击和悬停不再算输入，三端输入一致，记录写盘，服务重启后不丢；主机说不清的终端不再误列。服务端由 `deploy-server.sh` 从 `fe311e222a` 升级，26 个终端全部保留；部署前已开着的终端先按两次回车再 `/clear` 才会重新计时。
- **2026-12-17 · WSL 服务端定制包 `fe311e222a`**（1.4.312，commit `19e96cda`）· 服务端改走方案 S（官方服务端包 + 本分支服务端 JS），由 `deploy-server.sh` 从官方 1.4.311 升级，27 个终端全部保留。进入服务端包的 8 个定制源文件只在 Windows 客户端或纯客户端场景生效，服务端行为与官方 1.4.312 一致。家里 Windows 同日升级到客户端包 `31e9f154e2`。
- **2026-12-17 · 1.4.312 定制包 `31e9f154e2`** · UX-30 运行中带会话 ID 的 Agent（装了 hook 的 Claude Code 等）不再因 Orca 为崩溃恢复保存的记录而被排除在闲置列表外；当前行是否为空跨窗口和重启保留，重启后第一次手打的 `/clear` 也能计时。
- **2026-12-17 · 1.4.312 定制包 `1cfe722e1c`** · UX-32 拖动时在目标窗口显示能否放下及原因，副窗口卡片加「放回主窗口」按钮，手动关掉的副屏可一键恢复（含关完就退出的情况）；UX-30 不再把终端对程序查询的自动应答记成本地输入（此前刚启动、没输入过的 Claude Code 因此不被列出；配对 WSL 主机侧是否同样计入待现场日志确认）。
- **2026-12-17 · 1.4.312 定制包 `e23904b978`** · UX-32 把工作区拖到副屏；左栏迷你栏随窗口归属刷新，副窗口的「屏 N」跟随它当前显示的工作区。
- **2026-12-17 · 1.4.312 定制包 `94f970ce62`** · UX-25 至 UX-31：Windows 桌面轻量模式、闲置会话清理及其修复、「+」菜单账号启动项。
- 更早的定制没有逐版记录，按编号见下方登记表与使用说明。

## 当前定制清单（登记表）

### A 类：上游 Bug 临时修复（上游修复后即可丢弃）

| 编号      | Commit 主题                                                                             | 涉及文件                                                                                                                                                                                                                                                                                                     | 根因与修复说明                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 上游追踪 / 移除条件                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| :-------- | :-------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **BUG-1** | `fix(window-ownership): resolve pure-client remote host for bare workspace ids`         | `src/main/runtime/workspace-layout/remote-server-layout-client.ts`<br>`src/main/runtime/window-ownership/orca-runtime-window-ownership.ts`                                                                                                                                                                   | 纯远程 WSL 工作区在 Windows 本地 `profile-state.db` 无 `repos` 记录，`resolveWorkspaceIdentity()` 对裸 `worktreeId` 回落为 `local\|...`，导致副屏弹窗（`kind: "tab"`）的 `splitGroup` / `moveTab` / `createEmptyGroup` 在主进程鉴权被 `window_not_owned` 拒绝。覆写 `OrcaRuntimeWithWindowOwnership.resolveWorkspaceIdentity()`，在回落 `local` 前优先查询活跃纯远程缓存 `remoteServerLayouts.findHostForWorkspace()` 及 `windowOwnership.claimsSnapshot().claims`。                                                                                                                                                                                                                                                   | [stablyai/orca#70999](https://github.com/stablyai/orca/issues/70999)<br>**移除条件**：上游修复纯远程工作区在副屏弹窗拖放分屏后，`rebase` 时跳过并移入归档。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **BUG-2** | `fix(window-ownership): preserve pure-client remote tab windows across startup restore` | `src/main/runtime/workspace-layout/remote-server-layout-types.ts`<br>`src/main/runtime/window-ownership/runtime-split-workspace-layout.ts`<br>`src/main/startup/runtime-startup/main-process-runtime-launch.ts`<br>`src/main/runtime/workspace-layout/remote-server-outdated-host.test.ts`                   | 1. 启动恢复阶段在 WSL 远端尚未连上时，`splitWorkspaceLayoutPort` 仅检查 `isPureClientHost()`，对尚未激活纯客户端的 `runtime:*` 工作区回退读 `local` 分区；导致 `readWorkspace` 返回 `undefined` 但 `hasLayoutPartition` 返回 `true`，`settledLayouts()` 凭空合成 `{ groups: [] }`，在 `finishRestore()` 时将副屏 WSL `tab` 窗口直接裁剪销毁。<br>2. `launchDesktopMode` 调用 `restoreSecondaryWindowsAfterPrimary()` 前未等待 `windowOwnership.claimsReady`，微任务竞态下 `restoreFilter` 读不到 `restoredRecordsByKey` 而误裁所有副屏窗口。<br>修复：`resolveManagedRemoteLayouts()` 对尚未证实为旧版服务器的 `runtime:*` 主机一律归远端管理（未收到快照前 `hasLayoutPartition=false`）；启动恢复先等 `claimsReady`。 | 待提/关联上游 Issue<br>**移除条件**：上游修复纯远程副屏 `tab` 窗口重启丢失后，`rebase` 时跳过并移入归档。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **BUG-3** | `fix(tabs): put each split group back on its tab after a restart on a paired server`    | `src/renderer/src/custom/tab-selection-memory.ts`<br>`src/renderer/src/custom/tab-selection-plan.ts`<br>`src/renderer/src/custom/tab-hydration-marks.ts`<br>`src/renderer/src/custom/desk-shortcuts.ts`<br>`src/renderer/src/store/slices/tabs/tabs-session-actions.ts`（`hydrateTabsSession` 开头一行接入） | 纯远程配对服务器的工作区，客户端启动时先用离线缓存 `remote-server-last-seen.json` 画出来（`remote-server-last-seen-projection.ts` 把每组当前标签设成第一个、当前组设成第一组），副屏拿到窗口归属后又会按缓存重新加载一次；服务端帧到达后客户端保留「当前可见标签」，服务端按设备记住的选择（`client-session-tab-selection.ts`）只在桌面端没有自己的分组时才交回。结果重启后每个分屏组都回到第一个标签。修复：主窗口和整工作区副屏按工作区在 localStorage（`orca.custom.tabSelection.v2:<主机>                                                                                                                                                                                                                          | <工作区>`）记下本窗口持有的每组当前标签（按主机标签 id）和本窗口的当前组，按组合并；窗口开始持有一个工作区（启动、拖入、新建）时和每次会话重新加载后，先用 `activateTab`（只改选择、保留预览、让位于待处理的跳转）恢复，恢复前不记录。恢复后 8 秒内、用户在该窗口按键或点按之前，启动时陆续到达的服务端帧若把组改离记录，就按记录改回去（最多 3 次），这段时间也不记录，免得把服务端改回的第一个标签当成用户的选择存下（实测重启约 1.5 秒后主窗口右组被改回第一个标签并被记下，下次重启也回到第一个）。限制：护航期间从别的窗口（总览、`Ctrl+Shift+F9`、工作区搜索）或服务端发来的跳转可能被改回记录的标签，再跳一次即可；本窗口第一次按键或点按就结束这个窗口所有工作区的护航。独立的标签窗口（拖出一个分组形成的窗口）不参与，重启后仍显示第一个标签。验证：纯函数单测（`tab-selection-memory.test.ts`，含恢复后护航的时限、用户输入与改回次数），护航经一轮 Codex 评审无阻塞、tabs 切片测试、两轮 Codex 评审（第二轮指出的拆出标签窗口与拖入时提前保存两项已按收窄范围修正，未再复评）。 | 待提上游 Issue<br>**移除条件**：上游让纯客户端启动缓存保留每组当前标签，或服务端帧能覆盖缓存的默认选择后，`rebase` 时跳过并移入归档。 |

### B 类：长期个人交互偏好（跨版本保留）

| 编号     | Commit 主题                                                                                     | 涉及文件                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 行为定制说明                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| :------- | :---------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **UX-1** | `feat(terminal): split terminal into split tab group with top tab bar`                          | `src/renderer/src/runtime/workspace-layout/commands/empty-group-layout-owner.ts`<br>`src/renderer/src/store/terminals/tabs/creation/terminal-active-workspace-creation.ts`<br>`src/renderer/src/components/terminal-pane/layout/split/terminal-pane-split-with-inherited-cwd.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 1. 将用户触发的“向右拆分终端 / 向下拆分终端”（标签右键、终端右键、`Ctrl+Shift+D`）改走 `openNewTerminalTabInWorkspace()`，直接拆出带完整顶部标签栏（标题、`×`、`+`、可拖放分屏）的独立 **Tab Group**，并继承当前窗格工作目录 `cwd`。<br>2. 在 `empty-group-layout-owner.ts` 增加 `waitForEmptyGroupCreated()`，远程 WSL/副屏场景下等待 `createEmptyGroup` 确认落盘并被窗口 claim 后再发起 `createWebRuntimeSessionTerminal`，消除竞态。                                                                                                                                                                                                                                                                                                       |
| **UX-2** | `feat(links): reveal WSL files in Explorer and link Windows drive paths in WSL sessions`        | `src/shared/custom/loopback-wsl-environment.ts`<br>`src/main/windows/windows-path-access-host.ts`<br>`src/main/ipc/shell/shell-owned-path-target.ts`<br>`src/main/ipc/shell/shell.ts`<br>`src/renderer/src/lib/files/os-open/windows-path-access.ts`<br>`src/renderer/src/lib/files/os-open/local-path-open-guard.ts`<br>`src/renderer/src/runtime/files/reads/runtime-file-wsl-host-open.ts`<br>`src/renderer/src/components/terminal-pane/links/files/terminal-file-link-actions.ts`<br>`src/renderer/src/components/terminal-pane/links/files/terminal-folder-open.ts`<br>`src/renderer/src/components/terminal-pane/links/files/terminal-link-handlers.ts`<br>`src/renderer/src/components/terminal-pane/links/files/terminal-file-link-target.ts`<br>`src/renderer/src/components/terminal-pane/host-files/terminal-host-workspace-file.ts`<br>`src/renderer/src/components/native-chat/links/actions/native-chat-file-link-existence.ts`<br>`src/renderer/src/components/terminal-pane/links/files/terminal-file-link-target-wsl-host.test.ts` | 1. **WSL 链接支持“在文件资源管理器中显示”与本地直开**：识别经本地回环配对的 WSL 环境（`ws://127.0.0.1` / `localhost` / `[::1]`，名为 `WSL`）并自动回退读取 Windows 默认 WSL 发行版；路径自动转换（`/mnt/<drive>/...` 优先转为 `<DRIVE>:\...`，其余 Linux 路径转为 `\\wsl.localhost\<distro>\...`，支持自动展开 `~/...`），并在链接左键菜单中直接提供“在文件资源管理器中显示”与“使用默认应用打开”（无需先下载）；外部 WSL 目录点击也直接用资源管理器打开。<br>2. **WSL 会话中的 Windows 盘符路径可点击触发左键菜单**：终端和 Native Chat 按文件所属主机判断盘符。本机 WSL 可直开，Tailscale 等远程工作区在远端解析挂载路径，详见下文 UX-6。                                                                                                    |
| **UX-3** | `feat(window): quit entire Windows app when closing main window to preserve secondary windows`  | `src/main/window/main-window/main-window-contracts.ts`<br>`src/main/window/main-window/main-window-close-lifecycle.ts`<br>`src/main/startup/main-window/main-window-controller.ts`<br>`src/main/custom/quit-with-secondary-windows.ts`<br>`src/main/window/ownership/secondary-window-quit-close.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 在 Windows 端且未开启“关闭时最小化到托盘”时，若存在副屏弹窗，点击主窗口 `×` 或按 `Alt+F4` 时直接升级为 `app.quit()`（先触发 `before-quit` 冻结并落盘 `window-list.json` 中的全部主/副窗口位置、最大化状态与分屏 group claims，再统一优雅关闭）；单独点击副屏弹窗 `×` 时仍保持把标签页归还主窗口的原有语义。配合 `stage-win-patch.py` 仅向主窗口句柄发送 `WM_CLOSE`，确保重启和打补丁后副屏分屏布局完整恢复。                                                                                                                                                                                                                                                                                                                                  |
| **UX-4** | `feat(split-layout): style split panes as unified color-coded cards with per-pane color picker` | `src/renderer/src/components/tab-group/panel/split-pane-accent-colors.ts`<br>`src/renderer/src/components/tab-group/panel/SplitPaneColorPicker.tsx`<br>`src/renderer/src/components/tab-group/TabGroupSplitLayout.tsx`<br>`src/renderer/src/components/tab-group/TabGroupSplitNodeTree.tsx`<br>`src/renderer/src/components/tab-group/TabGroupPanel.tsx`<br>`src/renderer/src/custom/split-accent-style.ts`<br>`src/renderer/src/components/tab-group/panel/TabGroupHeaderStrip.tsx`<br>`src/renderer/src/components/tab-group/panel/TabGroupStripActions.tsx`<br>`src/renderer/src/components/tab-group/panel/TabGroupPaneActionsMenu.tsx`<br>`src/renderer/src/components/floating-terminal/FloatingTerminalPanelSurface.tsx`<br>`src/renderer/src/app-shell/AppWorkspaceShell.tsx`<br>`src/renderer/src/app-shell/chrome/use-app-chrome-layout.ts`<br>`src/renderer/src/app-shell/chrome/TitleBarOverlaySync.tsx`<br>`src/renderer/src/hooks/theme/use-split-divider-setting.ts`<br>`src/renderer/src/custom/custom-desktop.css`                  | 1. **与侧边栏和单窗格一体化的圆角卡片分屏**：分屏时透明化外层壳边框，沟槽直接复用 `--shell-frame` 与侧边栏无缝连通，分屏间留出 `6px` 物理沟槽与同规格 `--shell-card-radius` 圆角；单终端与分屏统一柔和标题栏底色 `--unified-strip-base`，消除切换跳档与 CLI 输入框横线干扰。<br>2. **每分屏自动分配不撞色 + 手动指定持久化**：内置浅/深色自适应 8 色调色盘（自动分配顺序按区分度排，前 4 色相距最远），同窗口新增分屏自动分配未占用颜色且关闭兄弟分屏不跳色；点击标题栏左侧彩色圆点或右上角 `⋯` 菜单可手动换色或恢复自动（`localStorage` 跨窗口同步持久化）。<br>3. **焦点清晰与原生按钮融合**：恒定 `1.5px` 柔和彩边避免切换抖动，顶行淡染向右渐隐并同步 `TitleBarOverlaySync`；同时将设置里的 `非活动窗格不透明度` 联动到非聚焦 Tab Group。 |
| **UX-5** | `feat(titlebar): show active project badge when left sidebar is collapsed`                      | `src/renderer/src/app-shell/chrome/CollapsedSidebarProjectBadge.tsx`<br>`src/renderer/src/app-shell/chrome/TitlebarLeftControls.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 当左侧边栏关闭时（含拉出的副屏弹窗及主窗口折叠侧边栏），在左上角控制区右侧展示紧凑的项目上下文胶囊（带项目/分组色点，如 `分组名 / 项目名` 或 `仓库 · 分支`），完整兼容 Folder Workspace + ProjectGroup、Git Worktree 及纯远程 WSL 工作区；悬浮显示完整路径，点击直接展开左侧边栏，宽度自动参与 `ResizeObserver` 测量不遮挡标签页。                                                                                                                                                                                                                                                                                                                                                                                                            |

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
- 实现位于 `src/renderer/src/custom/custom-desktop.css`、`components/tab-bar/terminal-tabs/SortableTab.tsx`、`components/tab-group/TabGroupPanel.tsx`、`components/tab-group/panel/TabGroupPaneActionsMenu.tsx`、`components/settings/terminal/appearance/{TerminalPaneAppearanceSection.tsx,terminal-pane-appearance-search.ts}`、`custom/{terminal-border-style.ts,terminal-border-copy.ts,TerminalBorderStyleMenuSection.tsx,WinPaneSweep.tsx,uniform-border-sweep.ts,use-terminal-frame-activity.ts,desk-shortcuts.ts,tab-details.ts,input-cue.ts}`。分屏树和选色菜单订阅 `components/tab-group/panel/split-pane-accent-colors.ts` 的配色快照，手动改色无需调整布局。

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

公共桌面入口位于 `src/renderer/src/custom/{DeskPanel.tsx,desk-shortcuts.ts,desk-actions.ts,desktop-copy.ts}`。定制操作提供中英文文案，中文界面显示中文，其他语言回退到英文。方案 B 的安装与回滚见 CUSTOMIZATION.md 第六节。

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
- 实现位于 `src/renderer/src/custom/{quiet-group-header,merged-project-rows,MergedWorktreeCard,MiniRail,SidebarPrefRows,screen-presence,sidebar-card-parts}.tsx`、`card-template-patch.ts`、`sidebar-{prefs,copy}.ts`。上游接入点：`SectionHeader.tsx`、`virtual-row-dispatch.tsx`、`item-row.tsx`、`VirtualizedWorktreeViewport.tsx`、`default-workspace-card.ts`、`card-element-registry.ts`、`worktree-card-runtime-host-mark.tsx`、`worktree-card-display-menu.tsx`、`AppShellLeftColumn.tsx`、`AppWorkspaceShell.tsx`。模板补丁找不到预期结构时保留上游原模板，不报错。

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
- 实现位于 `src/renderer/src/custom/` 下的 `right-panel-{prefs,copy,tabs,file-actions,terminal-insert}.ts`、`RightPanelFileMenu.tsx`、`ExplorerChanges.tsx`、`explorer-dotfiles.ts`、`RightPanelDock.tsx`，顶部壳栏防遮挡位于 `src/renderer/src/custom/WorkspaceShellContent.tsx`、`src/renderer/src/app-shell/chrome/{workspace-top-chrome.ts,TitleBarOverlaySync.tsx,sync-title-bar-overlay-colors.ts}`、`AppWorkspaceShell.tsx`、`TabGroupHeaderStrip.tsx`、`TeammateViewingRow.tsx` 与 `main.css`，主进程 `src/main/ipc/shell/shell-owned-path-target.ts` 与 `src/main/external-editors/external-editor-launch.ts`。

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

入口位于 `src/main/custom/desktop-lite.ts`、`src/preload/api/platform-bridge.ts`、`src/renderer/src/custom/desktop-lite*.ts`、`src/renderer/src/custom/DesktopLiteSetting.tsx`。主进程在配置载入后决定本次启动模式，渲染进程从窗口启动参数读取。插件控制在 `main-process-plugins.ts` 和 `plugin-marketplaces.ts`，本机聊天的 PR 监视在 `pr-watch-runtime.ts`，渲染端的后台服务由 `AppBackgroundServices.tsx`、`ActiveWorkspaceSyncGate.tsx` 和 `use-app-shell-services.ts` 等入口控制。

#### UX-30 · 闲置会话

- 按 `Ctrl+Shift+F6`，点击「闲置 ≥ 15 分钟」。仅检查这台 Windows 客户端各窗口持有的终端和独立 Agent 聊天。新建后从未输入，或提交完整的 `/clear` 后未再输入，满 15 分钟才会列出。一次普通输入就会结束本次计时，已有对话放置再久也不会因此进入列表。切换焦点和普通输出不重置计时。终端上切换的聊天视图沿用终端身份，聊天里的 `/clear` 在回车确认提交后才开始计时。多行输入框（`Ctrl+Shift+F8`）里保留的未发送草稿会让该终端不进入列表。
- 列表下方折叠显示「未列出 · N」：这台客户端各窗口持有、但没进列表的终端和聊天，每行写明第一条把它排除的规则和规则代码（例如「主机无法确认是否用过：/clear 后开始计时（unsure）」「有人输入过（/clear 后重新计时）· 12m（typed）」「打开未满 15 分钟（young）」），点击可跳转，搜索框同样过滤。排查「为什么没列出」时先看这里。所在主机不明、没有窗口认领的标签两边都不出现。
- 点「刷新」重新核实，按项目、标题、窗口编号或类型筛选，点击会话可以跳转。点「批量关闭匹配项」后确认一次。已标记正在查看的终端跳过。关闭终端前需要主机证明 shell 空闲：配对 WSL 主机和 Windows 本机的 PowerShell、cmd 一般可以证明，本机 `wsl.exe` 终端无法证明，会被跳过；前台是对应智能体 CLI 的终端只在手动批量时关闭；没有 hooks 的智能体（如用另一个 `CLAUDE_CONFIG_DIR` 启动的 Claude）按前台进程识别类型。关闭可能结束共享主机上的会话，手动关闭远程独立聊天前请确认其他设备无人使用。结果显示已请求和跳过或未确认数量。
- 「自动关闭后台闲置会话」与轻量模式独立，默认关闭，存于本机 `orca.custom.autoCloseIdle.v1`，同一客户端跨窗口同步。开启后约每分钟检查一次后台标签，关闭后停止。状态变化、固定、运行、等待、草稿、多个终端叶子、主机证据不足或进程状态无法核实时跳过。自动关闭只处理这台电脑上的终端：配对主机的终端在客户端看不出是否带启动命令，一律只能手动批量关闭。快捷命令、智能体启动等带启动命令打开的终端和浮动面板里的会话也不自动关闭。被拒的会话 15 分钟内不再重查，状态变化后重新检查。终端会检查手机接管、远程显示和主机记录的打字时间。独立聊天的接口缺少跨设备查看证明，远程独立聊天只允许手动处理，本机独立聊天有手机或运行时配对授权时也不自动关闭。
- 程序只记录时间和「当前这一行能否构成 `/clear`」的状态（一个数字），不记录输入正文。终端是否有人打过字、何时提交过 `/clear`，由终端所在的主机统一判断：配对 WSL 的终端由 WSL 服务端判断，Windows 本机终端由本机桌面端判断。公司、家里和手机的按键都经过主机，三端看到的结果一致。鼠标点击、悬停、滚轮、焦点上报和程序查询的自动应答都不算打字；Orca 代发的消息（多行输入框发给 Agent、团队消息）和启动时写入的 prompt、启动草稿算作用过。主机把这些记在数据目录的 `custom/idle-input-ledger.json`（WSL 服务端是 `~/.orca/custom/`），每条记录绑定终端当前进程的 incarnation，换了进程就作废。打破安静状态的那次打字立即写盘，其余变化 1 秒内合并写入，服务重启后接着用；`deploy-server.sh` 发现被换下的服务端不带账本（例如官方版本），或自动恢复前短暂运行过的版本不带账本时，会把账本移到一边（`idle-input-ledger.json.stale`），所有终端重新从「不确定」开始。已知限制：Windows 客户端回滚到不带账本的旧包再升级回来，本机终端的账本不会自动作废，需要对本机终端 `/clear` 一次；守护进程收下写入通知后 PTY 才关闭的极短窗口内，`/clear` 仍可能被确认，但此时终端本身已经在退出。
- 什么时候列出：主机从进程启动起一直在观察、并且没人打过字的终端，满 15 分钟列出；提交完整 `/clear` 后没人再打字的终端，从 `/clear` 起满 15 分钟列出（`/clear` 之后再打任何字都会作废这次清空）。`/clear` 只在终端收下那次回车之后才算数；任何一次写入被拒绝，这一行和已记下的 `/clear` 都作废。以下终端一律按「不确定」处理，`/clear` 后才计时：主机中途才接手的（服务端升级到这一版之前就开着的、账本丢失或被移开的）、冷恢复的、恢复已有对话启动的，以及 Agent 上报载入了已有对话的（`SessionStart` 来源为 resume 或 fork，例如命令行里的 `claude --continue`、`claude --resume`，会话里的 `/resume`；任何装了 hooks 的 Agent 都算，主机接受这条上报后才生效；这是对 Codex 评审阻塞项的修正，有用例，未再复评）。**Claude Code 以它自己的清空上报为准**：`/clear` 清空对话后，Claude Code 的 hook 会立即上报一次 `SessionStart`（`source` 为 `clear`），主机接受这条上报后据此确认这次 `/clear`，不管是手打、从斜杠菜单选中还是从历史调出，「不确定」的终端也一样，不用先按回车。条件是这个 pane 的终端最后一次输入正好是提交这一行的回车（Ctrl+C、换行不算）、上报在回车后 5 秒内到达、终端还是同一个进程；子 Agent 的启动和 `/compact` 不算，pane 正在换绑、两处登记的终端不一致时也不算。Codex 不走这条：它要等下一轮开始才上报清空，上报会落在下一次提问的回车之后，无法区分。Codex、普通 shell、agy 等仍按下面的按键规则：对「不确定」的终端，当前行可能还没输完，也可能处在续行中，先按两次回车，再输 `/clear`。服务端回滚到官方版本（没有这几个字段）时，终端一律不列出。按键规则只认手打或粘贴的完整 `/clear`：用上箭头从历史调出、从 Agent 斜杠菜单选中的看不到命令内容（Claude Code 由上报兜住）；Shift+Enter、Alt+Enter 或行尾反斜杠之后的回车是换行不是提交，单独的 Ctrl+J（LF）也不算提交；Ctrl+U 只删光标左边，不能证明这一行已空；这些情况下的 `/clear` 都不计时。远程终端关闭绑定到当时的终端句柄，拒绝和超时均不强制重试。远端检查和关闭分两次请求完成，无法排除检查后其他设备立即开始使用的情况。已知限制：非 Codex 智能体的聊天发送在正文已送达、回车被拒时仍报告已提交，带图片的 `/clear` 也按清空处理；轻量模式下不加载 Bot 目录，认不出 Bot 主页标签；聊天的输入标记按会话存在 localStorage，关闭后不清理（每条几十字节）。
- 入口：客户端在 `src/renderer/src/custom/{SessionList,IdleSessions}.tsx`、`idle-*.ts` 和 `desk-requests.ts`，其中 `idle-host-facts.ts` 读取主机字段并判断。每个窗口负责复核自己的会话。独立聊天不经过 PTY，仍由客户端根据聊天草稿、聊天清空结果记标记，存在 `orca.custom.idleInput.v1`。主机在 `src/main/custom/idle-input-ledger.ts`、`src/main/custom/idle-agent-clear.ts`（Agent 清空与载入对话上报）、`src/shared/custom/{clear-input,idle-input-attention}.ts`，上游接入点：`terminal-run-facts.ts` 在进程启动或接手、打字、启动输入、删除时调用账本；`runtime-pty-write.ts` 和 `ipc/write-input.ts` 在写入被收下后确认 `/clear`、被拒绝时作废；`spawn-commit-assembly.ts`、`spawn-commit-publication.ts` 标记恢复对话的启动；`runtime-identity-state.ts` 登记「PTY 当前是哪个 incarnation」；`terminal-view-presence.ts` 把 `typedInputAt`、`clearedAt`、`inputHistoryComplete` 三个字段并入 `getTerminalAttention`，官方客户端会忽略它们；`agent-hooks/server/server-ingest-normalization.ts` 把接受的实时 hook 交给 `idle-agent-clear.ts`，`runtime/orchestration/mailbox/routing/terminal-pane-mail-routing.ts` 登记「pane 当前是哪个 PTY」。「未列出」的原因码在 `idle-skip.ts`，由 `idle-candidates.ts`、`idle-sessions.ts` 逐条记录（对话判断在 `idle-conversation.ts`），面板在 `IdleSkipped.tsx`。客户端在关闭前后比较本窗口看到的本机输入时间，期间有任何输入（含鼠标）就取消这次关闭。原先在客户端按键路径上的钩子（`pty-input-forward.ts`、`interrupt-input-intent.ts`，这两个文件已恢复官方版本）、拖入和右栏插入路径的打断调用、`orca.custom.idleLine.v1` 和 `desk_untyped_input` 日志都已删除。闲置筛选只排除真正休眠的会话（`isPaneSleepRecord`），运行中 Agent 为崩溃恢复保存的 `live` 记录不挡住它。客户端重启后从会话恢复、还没在界面上显示过的后台终端，只要已有终端进程，就和其他终端一样以主机记录为准（此前一律按「等待挂载」或「恢复的会话可能有对话」排除，新开或 `/clear` 后放在后台的 Claude Code 因此进不了列表）；只有带启动命令打开、又没有任何 Agent 状态上报的恢复标签仍按可能有对话处理，因为写在命令行里的提示词主机看不到。这一项同时改服务端和客户端：先部署服务端，再更新两台 Windows。

**验证范围** 使用模拟数据检查 Windows 轻量模式、完整模式、主副窗口启动参数、按需加载、闲置筛选与关闭时的输入竞态。已做定向测试和浅色、深色组件校验。进程证明、草稿保护、聊天 `/clear` 提交时机和启动命令排除有单元测试（`idle-state.test.ts`、`idle-input.test.ts`），主机账本（`idle-input-ledger.test.ts`，含 Agent 清空上报的时间窗、回车后再输入、Ctrl+C、拒收写入、换进程）、Agent 清空与载入对话上报的解析、只在主机接受后记账、Codex 的清空不参与（载入对话上报任何 Agent 都算）、两处登记不一致时放弃（`idle-agent-clear.test.ts`）、`/clear` 识别（`clear-input.test.ts`）和主机字段判断（`idle-host-facts.test.ts`）也有单元测试，轻量模式下的 PR 与 Issue 按需读取只做了类型检查和完整模式回归。尚未在真实 Windows 双机、手机与 WSL 联机场景下关闭会话或测量性能。部署前先合入同版本的其他定制，统一构建 Windows 补丁。需要停止清理时单独关闭自动关闭开关。 2026-12-18 公司 Windows（`200a430004`）连 WSL 服务端（`dc59433a41`）现场确认：新开的 Claude Code 和 `/clear` 后的 Claude Code 满 15 分钟后出现在闲置列表。

### 「+」菜单账号启动项（B 类 UX-31）

- 打开 设置 → 智能体 →「「+」菜单账号启动项」，添加名称和命令（例如名称 `Claude C`、命令 `claude-c-skip`）。图标只用于显示，不改变启动方式。显示范围可选全部、仅类 Unix shell（WSL、Linux、Git Bash、macOS）或仅 Windows PowerShell、cmd，按新终端实际使用的 shell 判断。
- 标签栏「+」里的智能体列表上方会出现这些条目，搜索框也能搜到。点击后像「+ 新建终端」一样开一个终端标签，并由终端所在主机在 shell 就绪后输入命令并回车，在 Orca 新建终端里能手动运行的 alias 或脚本都能用。搜索框输入 `claude` 回车仍然打开默认 Claude；主机未连上或智能体列表还在加载时，搜索结果里的启动项暂不可选，菜单里的条目照常可点。打开失败会弹出提示。
- 配置存在本机 localStorage（`orca.custom.launchCommands.v1`），两台电脑各配一次，同一客户端的窗口自动同步。命令只能一行，不含控制字符，最多 512 字节，不要写入密钥。
- 启动的是普通终端，不走 Orca 的智能体启动链路：不注入启动参数，不做休眠和 resume。命令请写 alias 或脚本名，直接写 `claude`、`codex` 这类智能体命令时 Orca 可能按智能体启动处理。另一个 `CLAUDE_CONFIG_DIR` 默认没有 Orca 的 hooks，这时工作中、等待、完成状态依靠标题和前台进程识别，拿不到提问内容和会话 ID。要和默认 Claude 一样完整，在该账号目录 `settings.json` 的 `env.CLAUDE_CODE_PLUGIN_DIRS` 末尾追加 Orca 维护的 hook 插件目录（终端里 `echo $ORCA_CLAUDE_HOOK_PLUGIN_DIR` 可查，WSL 上一般是 `~/.orca/claude-hook-plugin/orca-status-hooks`，用 `:` 分隔，先备份），用 `CLAUDE_CONFIG_DIR=<目录> claude plugin list` 确认 `orca-status-hooks` 显示已加载。插件随 Orca 升级原地更新，在 Orca 之外不做任何事。不要再把默认目录里的 Orca hook 条目复制进去，否则每个事件会上报两次。hook 文本不含账号目录，账号由会话记录路径区分；装上后休眠和重启 resume 会加上该目录的 `CLAUDE_CONFIG_DIR=` 前缀，bash 会照常展开 `claude` alias；会先跑其它初始化脚本的 wrapper 在 resume 时会被绕过，这类账号不要装。闲置会话：从未输入或在终端里提交 `/clear` 后满 15 分钟会列出，可手动批量关闭，不会被自动关闭。Windows 本机工作区需要在 PowerShell `$PROFILE` 里定义同名函数才能用同一条命令。
- 入口位于 `src/renderer/src/custom/launch-command*.ts`、`LaunchCommandMenuItems.tsx` 和 `LaunchCommandSettings.tsx`，上游只改「+」菜单、搜索选项、智能体设置页及其搜索项的挂载点。启动路由照抄 `openNewTerminalTabInWorkspace`，升级上游后要对照该函数复核。

### 把工作区拖到副屏（B 类 UX-32）

- 在主窗口左栏按住工作区卡片（合并成一行的单工作区项目也算，可多选），拖到另一块屏上的副窗口里松手。工作区移进那个窗口，副窗口获得焦点并切到它（多选时切到第一张），主窗口不再显示它。松手在所有窗口之外的空白处，仍是上游的「在新窗口中打开」。
- 副窗口左栏会列出拖进来的全部工作区，点哪个就在副窗口切到哪个，主窗口不受影响。「屏 N」标记和折叠后的迷你栏跟着副窗口当前的工作区与归属走。
- 送回主窗口：右键卡片 →「移至窗口」→「主窗口」，或把卡片从副窗口拖回主窗口。两个副窗口之间也能互相拖，源窗口拖空后自动关闭；这时目标窗口可能停在原来的工作区，在它左栏点一下即可。属于某个项目窗口的工作区，送回时回到那个项目窗口，从副窗口拖到该项目窗口上也一样。
- 只有单独弹出的工作区窗口能接收新工作区（右键工作区「在新窗口中打开」、主副屏互换生成的窗口都是这种）。项目窗口（右键项目头打开的）、拖出终端标签形成的标签窗口和 Bot 窗口不接收，松手后会提示原因。
- **拖项目头或项目组头**：按住项目头（如 gateway-platform）或项目组头（如 personal）拖到副屏的工作区窗口上松手，等于把它下面的工作区卡片一起拖过去。只算左栏在这台主机上列出的：已归档的工作区和文件夹、隐藏的项目、Bot 的家不动；项目带上它在这台主机上的全部 checkout，项目组带上它和子组里的文件夹工作区与项目。从主窗口拖时，目标窗口还没有的都会过去，包括在别的副屏里的，于是这个项目的工作区汇集到同一个副屏，左栏照常归在同一个项目头下；已经全部在那里时提示「都已在这个窗口」。从副屏拖时只搬这个副屏持有的，拖回主窗口就是送回，拖到另一个副屏就是转移。只搬现有工作区，不认领项目本身：以后在这个项目里新建的工作区仍出现在主窗口（在已搬走的工作区下面新建的子工作区按上游规则跟着父工作区）。窗口里只有一个项目组时组头也能拖。已知限制：涉及上游项目窗口（右键项目头打开的窗口）的拖放仍按上游规则；同一个项目或项目组 id 在另一台主机上也有时，拖头不会搬动；左栏按主机分区显示时，只有从项目组自己主机的分区拖根层组头才会搬动，嵌套的组头和别的分区里的同一组头不搬；项目组按各仓库自己的分组归属收集，同一项目的其他 checkout 没归到这个组时不跟着走；只含项目、没有文件夹工作区的项目组搬到副屏后，副屏左栏不显示这个组的层级；Bot 列表里隐藏的工作区不会被排除（轻量模式不加载 Bot，不受影响）；按最近使用排序时项目头不能拖（上游原样）。
- **在副屏折叠项目树**：拖到副屏的项目头、项目组头可以像主窗口一样点击折叠。上游在项目窗口、副屏这类窗口里一律忽略项目级折叠（免得主窗口折叠过的项目把项目窗口里唯一的项目藏起来）；副屏的工作区窗口现在保留项目和项目组的折叠，仍忽略主窗口的主机分区和「全部」折叠，项目窗口和标签窗口维持上游行为。折叠状态每个窗口各自保存（新开的副窗口全部展开），在副屏折叠不影响主窗口。副屏左栏收起成迷你栏时，迷你栏和数字快捷键仍按未折叠处理，会包含折叠起来的工作区（上游 `rendered-sidebar-worktree-order.ts` 未改）。经一轮 Codex 评审无阻塞，未做实机验证。
- **拖动时的提示**：卡片拖出窗口后，指针下方的 Orca 窗口会出现一圈边框和一句说明：蓝色是「松开：放到这个窗口」或「放回这个窗口」，红色是这个窗口不接收及原因。原窗口底部同时显示一条同样的提示，指针在桌面空白处时显示「松开：在新窗口中打开」。离窗口边缘不到约 36 像素（松开会取消）、两个窗口重叠或卡片不归当前窗口时会直接说明，松手后什么都没动的情况也会弹出原因。拖项目头、项目组头时同样有提示（「松开：把这个项目的工作区都放到这个窗口」等）。
- **放回主窗口**：副窗口左栏里，这个窗口自己持有的工作区卡片在「屏 N」旁多一个弯箭头按钮，点一下把这一张放回主窗口，其他工作区留在副窗口；只剩这一张时会连副窗口一起关掉。属于项目窗口的工作区回到那个项目窗口，按钮提示会写明。右键「移至窗口」仍然可用。按钮挂在新版卡片「屏 N」的位置，经典卡片样式下没有，用右键菜单。
- **恢复手动关掉的副屏**：点副窗口自己的 × 等于把它的工作区还回主窗口，Orca 不会在下次启动时恢复它。现在主窗口会记住最近一次这样关掉的副窗口（工作区和所在屏幕、位置、是否最大化），立刻弹出「副屏窗口已关闭」并带「恢复副屏」按钮，20 秒内可点。如果关掉副屏后两分钟内退出了 Orca（例如主窗口最小化在任务栏，先关了副屏再从任务栏退出），下次启动约 8 秒后提示「上次退出前关闭了一个副屏窗口」，点「恢复副屏」在原位置重开。标签窗口不在恢复范围内；用「放回主窗口」按钮或拖动卡片把副窗口清空（拖回主窗口或拖到另一个副窗口）不会提示，用右键「移至窗口」送走最后一张时会提示，可以忽略。想一起退出又保留副屏，直接关主窗口即可（UX-3）。记录存在本机 localStorage（`orca.custom.closedScreen.v1`、`orca.custom.mainAlive.v1`）。
- 「主副屏互换」只处理只有一个工作区的副窗口，放入多个工作区后会提示无法收回，先把多余的工作区送回主窗口再换。
- 入口位于 `src/renderer/src/custom/desk-drop.ts`，项目头与项目组头在 `desk-drop-headers.ts` 和 `desk-drop-projects.ts`（上游 `sidebar-window-drop.ts` 的 `dropProjectOutsideWindow` 改调 `moveProjectHeader`，`use-header-drag.ts` 给项目组拖动传 `onWindowDrop`，`SectionHeader.tsx` 加一行 `groupDragFloor` 让单个项目组可拖，`project-header-drag.ts`、`project-group-header-drag.ts` 各加拖动提示的更新与结束），拖动提示在 `desk-drop-hint.ts`（上游 `use-pointer-window-events.ts` 只在移动、松开、取消时各调一次），跨窗口提示与窗口定位走 `desk-requests.ts` 新增的 `dropHint`、`bounds` 消息，放回按钮在 `return-home.tsx`，恢复副屏在 `closed-screens.ts`（由主窗口的 `ScreenPresencePublisher` 启动），文案在 `desk-drop-copy.ts`。上游只在 `components/sidebar/worktree-list/drag/sidebar-window-drop.ts` 的 `moveClaims` 把「落在别的窗口但不是回去的路」从忽略改为交给它。接收与迁移沿用上游 `window.claim` 的窗口归属规则（`window-claim-mutations.ts` 的 `admitsClaim`）；主进程只给新开窗口设定初始视图，所以迁入成功后再用 `ownership.select` 让目标窗口切过去，升级上游后对照复核。屏幕标记与迷你栏的跟随在 `custom/screen-presence.tsx`、`custom/MiniRail.tsx`。副屏折叠项目树在 `custom/scoped-window-collapse.ts`（上游 `use-window-list-model.ts` 把 `filterCollapsedGroupsForProjectWindow` 换成它，一行接入）。

### 左栏子节点缩进（B 类 UX-33）

- 项目和项目组下面的工作区（含文件夹工作区和 lineage 子级）比上游多缩进 20px：上游让子节点标题与项目名对齐，看起来像一层平铺的列表，现在子节点明显缩在项目名之下。合并成一行的单工作区项目位置不变，当前行和悬停的高亮仍然铺满整行。按分组显示时，固定区和按状态分组的卡片也一起缩进；左栏很窄、层级又深时，标题会比以前少约 20px 宽度。
- 入口：缩进值在 `src/renderer/src/custom/sidebar-tree-indent.ts`，上游 `components/sidebar/worktree-list/rows/indentation.ts` 在组内卡片和文件夹工作区的缩进里各加一项；合并单行项目的回缩 `MERGED_PROJECT_INDENT_PULLBACK`（`merged-project-rows.tsx`）同步加回。
- 验证：`custom/SidebarAdapt:list` 组件 fixture 浅色、深色截图对比；Codex 评审对比了修改前后各类行的几何计算，无阻塞问题。

### 原生配置偏好（无需改代码，在设置 UI 配置即可）

- **终端分隔线显眼配色**：`设置 → 终端` 中直接配置 `分隔线颜色（浅色/深色）`、`分隔线粗细`、`非活动窗格不透明度`。建议选用与 Shell 输出不易撞色的琥珀橙（`#F59E0B` / `#FF9F1C`）、品红紫（`#D946EF` / `#EC4899`）或珊瑚红（`#F43F5E`）。

---

## 已归档定制（上游已合入或不再需要）

- **UX-7 跨终端引用** 已于 1.4.312-Desk2 移除。右键引用、专用快捷键、拖选文字暂存和跨终端发送通道均已删除。正常终端复制粘贴与 UX-13 多行输入保留。
