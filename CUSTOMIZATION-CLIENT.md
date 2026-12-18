# Orca 本地定制 · 客户端（Windows 桌面）

> 通用规则（使用场景、分支与提交、薄接入的通用部分、上游同步、5090 分工）见 [CUSTOMIZATION.md](./CUSTOMIZATION.md)；本文件只写 Windows 客户端特有的规则与流程。服务端见 [CUSTOMIZATION-SERVER.md](./CUSTOMIZATION-SERVER.md)。

## 一、客户端开发规则

1. **换标签，不包裹**：要给上游的一段 JSX 加 Provider 或外框时，不在它外面再套一层，而是把它的开头标签换成 `src/renderer/src/custom/` 里的替身组件，由替身在内部渲染外框、Provider 和原来的元素。上游 JSX 的缩进不变，diff 只有开闭标签两行和新增的属性。现有例子：
   - `<div data-workspace-shell-content>` → `<WorkspaceShellContent>`（顶栏与两个 Provider）；
   - `<WorktreeCard` → `<MergedWorktreeCard merged={merged}`；
   - `<TooltipTrigger asChild>` → `<RightPanelModeTrigger>`（右键菜单）；
   - 上游组件不方便被 `custom/` 反向 import（会形成循环依赖）时，用 `as` 把组件传给替身：`<RightSidebarLoadingFallback` → `<RightPanelDocked as={RightSidebarLoadingFallback}`，`<Suspense` → `<RightPanelDocked as={Suspense}`。
   - 同一位置的几个分支（例如右栏的「加载中」和「加载完成」）要用同一个替身组件，否则切换分支时 React 会把外框整个重建。
2. **替身自己取数据**：替身需要的状态由它自己读 store 或调用 hook，不让上游父组件代算再传下来。例如 `useWorkspaceTopChromeBar()` 自己读窗口按钮的状态，`App.tsx` 因此完全不用改。只读状态、只挂监听的 hook 可以在替身里再调用一次。
3. **有时序要求的 effect 留在原组件这一层**：子组件的 layout effect 先于父组件执行。原来写在上游组件里、要等兄弟组件先写好尺寸的 effect（例如顶栏显隐后让终端重算尺寸），写成 hook 在原组件里调用，不要挪进替身，否则会先按中间尺寸重排一次终端。
4. **样式写进 `src/renderer/src/custom/custom-desktop.css`**：`main.css` 末尾用 `@import` 引入它，Tailwind 会把它原地展开，所以它照样最后加载、覆盖上游规则，`@apply` 等指令也照常可用。不往 `main.css` 里加规则；只有必须改上游原有选择器时才在原处小改。
5. **Windows 专用功能只在桌面端生效**：用 `isWindowsDesktopClient()` 等现有判断，不影响手机网页端和 macOS / Linux。设置存本机 `localStorage` 的，两台电脑各自保留，同一客户端的多个窗口要自动同步。
6. **检查**：`./scripts/custom/remote-5090.sh check --tc web` 加相关测试；改了界面结构的，在 5090 上做 fixture 截图对比（`./scripts/custom/remote-5090.sh exec pnpm fixtures:shot <fixture>`）。

---

## 二、方案 B（主力推荐）：官方二进制基线缓存 + 本地纯 JS 构建完整更新包

**核心优势**：

- **每版仅下载一次官方二进制基线**：首次针对目标上游版本 `vX.Y.Z` 构建时，`scripts/custom/official_win_base.py` 自动从 `stablyai/orca` GitHub Release 拉取并校验官方 `orca-windows-setup.exe`（校验 `latest.yml` SHA-512 与 Release SHA-256，校验内嵌 `app.asar` 版本），原子解包缓存到 `~/.cache/orca-custom-win-base/<ver>/`（可通过 `--base-cache-dir` 或 `ORCA_WIN_BASE_CACHE` 覆写）。同一版本后续本地优化全部命中本地缓存（`<0.3s` 校验、零网络下载、零重复解包）。
- **WSL 内零原生编译链**：只需 Node/pnpm 编 JS 层（`build:cli` + `build:electron-vite`），自动按上游 `config/electron-builder.config.cjs` 的 `asarUnpack` 规则重打包 `app.asar` 与 `app.asar.unpacked/out/**`，再叠加至官方签名 `Orca.exe` / DLL / `locales/` / 原生模块树。
- **自包含跨版本完整更新包**：默认输出完整 ZIP（含 `_orca-manifest.txt` 全量 SHA-256 清单、事务换装脚本与一键跨版本回滚），**不再要求公司/家里 Windows 电脑先装官方版升级**，任意旧版（如 `1.4.300 → 1.4.312`）及同版本修订均可双击直接更新。

### 完整升级与本地迭代步骤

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
   - 跨版本升级到 `vX.Y.Z` 时，同时按 [CUSTOMIZATION-SERVER.md](./CUSTOMIZATION-SERVER.md) 的方案 S 构建并部署同版本定制服务端（`build-server-patch.sh` → `deploy-server.sh install`），先装服务端再装 Windows 客户端。不要手工替换 `~/.local/share/orca-server/current`。
5. **一键跨版本回滚**：
   - 若新版本出现任何异常，直接双击同一解压目录中的 `rollback-patch.bat` 即可从 `App` 同级 `_before-app-<hash>` 快照完整恢复更新前的程序文件（支持多步链式跨版本回滚），随后脱离重启 Orca。

---

## 三、Windows 通用更新包（家里和办公室）

两台电脑共用同一份 `Orca-Windows-<ver>-custom-<hash>.zip` 与 `.zip.sha256`。包内自带官方签名二进制与全部桌面定制，**支持跨版本直接升级与同版本修订覆盖**，无需提前运行官方安装程序；安装器不会修改 WSL 服务端（跨版本时脚本会提醒同步升级 WSL `orca-server`）。

Windows 脚本由 `scripts/custom/portable-update.ps1` 与 `scripts/custom/portable-cleanup.ps1` 经 `scripts/custom/portable_win_patch.py` 组装，自动保留安装目录内的 `Uninstall Orca.exe`（`unins*`）、`resources\windows-update-origin.txt` 与 `_backup*`/`_before*`/`_patch*`/`_orca-*`；备份目录位于 `App` 同级（`D:\Orca\_before-app-<hash>`），避免递归嵌套。

**发布与清理** · 两台电脑都使用 Orca 安装根目录下的 `Updates` 存放通用 ZIP、同名 `.sha256` 和解压目录。解压目录命名为 `<版本>`、`<版本>-<修订名>`（如 `1.4.312-CaptionFix`）或与 ZIP 主文件名相同。每次发布新修订时使用独立目录，旧包留到安装成功后再清理，不要手工覆盖还在使用的回滚入口。

- 打包器将构建时间和 `scripts/custom/portable-cleanup.ps1` 嵌入 `update.ps1`。优先按版本号比较，相同版本按构建时间比较，同时兼容旧版局部包与新版完整包格式。
- 安装成功后只检查当前更新目录里的定制 ZIP。校验文件存在时需与 ZIP 匹配，解压目录里的所有文件都与该旧包一致才清理；同时清扫 `Updates` 中超过 1 小时的中断 `.part`/`.tmp` 文件、`App` 同级超时残留的 `_orca-tmp-*`、已无对应更新包入口的失效旧 `_before-app-*` 完整备份（始终保留当前更新包的回滚备份），以及旧版局部补丁遗留在 `App\resources\` 内的 `_before-*` / `_backup-*` / `_patch-*` 目录。保留无法核对的目录、链接、混有其他文件的目录，以及当前包、更新的包和官方 `orca-windows-setup*.exe`。检查、回滚和安装失败均不触发清理。
- 当前更新包已安装时，可在对应目录用 `powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File ".\update.ps1" -Action Clean` 单独清理（不关闭或重启客户端）。

下面是包内说明的副本，实际内容由 `scripts/custom/portable_win_patch.py` 的 `build_full_guide_text()` 生成，两者不一致时以脚本为准：

Orca Windows 完整定制更新包 · `<ver>`

1. 适用范围：内含官方签名的 Orca `<ver>` 完整 Windows 运行时二进制与当前全部桌面定制，支持从任意已安装旧版本直接跨版本升级，也支持同版本定制修订直接覆盖更新。保留这台电脑的账号、布局方案、配对信息和本地设置。
2. 解压准备：把整个 ZIP 复制到本机，解压到一个新目录（如 `D:\Orca\Updates\<ver>-Custom`）。若 Windows 标记了下载文件，请核对来源和 SHA-256 后，在 ZIP 属性中解除锁定再解压。保留内层 `payload.zip` 原样，不要解压内层压缩包。
3. 一键安装：保存编辑中的文件，双击 `apply-patch.bat`。脚本会先在临时目录完整校验全部应用文件（不打断运行中的 Orca），通过后优先识别运行中的客户端（或拖入 `Orca.exe`），仅请求主窗口优雅退出以保留副屏与分屏布局，自动在安装目录同级建立 `_before-app-` 更新前快照，换装完成后通过系统桌面脱离重启 Orca（关闭命令窗口不会关闭 Orca；双击结束会自动暂停便于查看结果）。
4. 跨版本服务端提醒：若从旧版本跨版本升级到 `<ver>`，请先在公司 WSL 部署同版本定制服务端（`scripts/custom/deploy-server.sh install`），并用 `deploy-server.sh status` 确认就绪，以免桌面端与服务端版本不一致。在家通过 Tailscale 连接的工作区，底部应显示「远程」，点击 `D:\项目\a.txt` 按远端 `/mnt/d/项目/a.txt` 解析，找不到时不会误开家里本机同名文件。
5. 一键跨版本回滚：双击同一份解压目录中的 `rollback-patch.bat`。脚本会校验备份完整性、优雅关闭 Orca、完整恢复更新前版本的程序文件并脱离重启（支持多步链式回滚）。回滚前请保留安装目录同级以 `_before-app-` 开头的备份文件夹。
6. 命令行参数：
   - 仅校验更新包与当前客户端状态（不退出 Orca、不改文件、不暂停）：`.\apply-patch.bat --check`（命令行静默运行可加 `--no-pause`）；
   - 指定安装目录（回滚将 `Apply` 改为 `Rollback`）：

   powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File ".\update.ps1" -Action Apply -InstallDir "D:\Orca\App"

两个批处理入口仅在本次更新进程使用 `RemoteSigned`，无需修改电脑的长期执行策略。如果 Orca 提示保存文件，请在窗口内处理；若缩到托盘或无法确认主窗口，请从托盘退出。脚本最多等 60 秒，超时即停止，绝不强制结束进程。

若将 ZIP 和解压目录放在 Orca 安装根目录下的 `Updates` 中，安装成功后将自动清理可核对的更早定制 ZIP、对应 `.sha256`、干净解压目录、已失效的旧 `_before-app-*` 备份及遗留局部补丁目录，保留当前更新包与对应回滚备份、官方安装程序以及含有自定义文件的目录。本包只更新 Windows 应用程序文件，保留现有 WSL 服务、Tailscale 和配对信息。

---

## 四、方案 A（备选）：GitHub Actions (`windows-latest`) 全量编译完整安装包

**适用场景**：修改了 `native/`（Rust/C++）、Electron 启动壳配置，或想离线分发独立 `.exe` 安装包。

- 在自己的 Fork 仓库新增 `.github/workflows/custom-windows-build.yml`（不改上游自带 workflow，避免 rebase 冲突），监听 `custom` 分支或手动 `workflow_dispatch`，在 `windows-latest` runner 上执行 `pnpm install --frozen-lockfile && pnpm run build:win`，把 `dist/*.exe` 上传为 Artifact 或发布到个人 Fork 的 Release。
- **注意点**：
  - 自编译安装包没有官方数字签名，Windows SmartScreen 首次运行需手动点“仍要运行”；
  - 无法直接吃官方增量自动更新，升级需手动覆盖安装。

---

## 五、客户端红线与排障

1. **严禁直接改写运行中的 `profile-state.db`**：`D:\Orca\Data\profiles\local-default\profile-state.db` 处于 WAL 活跃同步状态，需要查数据时应先复制到 `/tmp` 只读查询。
2. **文件锁提醒**：Windows `Orca.exe` 运行时会锁定 `app.asar`，不要在未退出 `Orca.exe` 时手动只覆盖 `app.asar.unpacked`（会导致主进程与渲染进程 chunk hash 不一致）。
3. **常用排障入口**：
   - 剪贴板异常时，先在每台电脑各自的记事本内用鼠标菜单复制并粘贴测试文字。若使用 ToDesk，可先关闭「控制 → 共享剪切板」。若仍失败，在对应桌面会话用 `GetOpenClipboardWindow` 检查持续占用剪贴板的程序。`GetClipboardOwner` 只表示内容归属。不要读取剪贴板正文，也不要在没有备用连接时结束被控端的远控进程。
   - 副屏分屏/窗口所有权问题：查 `/mnt/d/Orca/Data/logs/main.trace.ndjson` 中是否出现 `topology.refusal` / `window_not_owned`。
