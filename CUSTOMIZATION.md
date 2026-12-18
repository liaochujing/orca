# Orca 本地定制 Fork 维护与编译指南

> **本地仓库路径**：`~/code/custom_tool/orca`
> **个人 Fork (`origin`)**：`https://github.com/liaochujing/orca.git`
> **官方上游 (`upstream`)**：`https://github.com/stablyai/orca.git`
> **定制分支**：`custom`（永远以线性 commit 栈方式建立在官方发布 tag `vX.Y.Z` 之上）
> **当前基线版本**：`v1.4.312`
> **产物**：Windows 客户端完整更新包（方案 B）与公司 WSL 服务端定制包（方案 S），出自同一个 `custom` 分支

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
- 验证切换项目、副屏退出和恢复、另一客户端仍在线、断线重连等与改动相关的场景。只更新 Windows 客户端时，让共享 WSL 服务继续运行。改动进了服务端产物时，按第四节「服务端改动」的兼容规则评估三端影响。

---

## 一、核心原则

1. **只用 `rebase`，不要长期 `merge`**：定制改动保持在 `custom` 分支的顶部，每项定制独立成一个语义清晰的 commit；上游发版时将这组 commit 整体 `rebase` 到新 tag。
2. **严格区分“上游 Bug 修复”与“个人交互偏好”**：
   - **A 类（上游 Bug 修复）**：明确提给上游 Issue/PR，一旦上游合入，在后续 `rebase` 时自动丢弃或手动 `--skip`，并在 `CUSTOM-CHANGELOG.md` 里从登记表移至“已归档”，避免长期背维护债。
   - **B 类（个人交互偏好）**：属于个人长期习惯，上游可能不采纳，随每次 `rebase` 长期保留。
3. **零冲突隔离定制资产（单真源 + 三端薄入口）**：
   - **不要直接修改上游 `AGENTS.md` 或 `.claude/settings.json`**；
   - **`CUSTOMIZATION.md` 是规则与流程的唯一真源（SSOT）**：只写定制开发规则、上游同步、构建打包与排障流程；**每项定制改了什么、怎么用、验证范围与限制一律写进 `CUSTOM-CHANGELOG.md`**，不要写回本文件。增删定制只改 changelog，三端薄入口几乎无需再改动：
     - `.claude/rules/custom-orca.md`：**Claude Code** 自动常驻加载（薄入口，指向本文件）
     - `.agents/rules/custom-orca.md`（`trigger: always_on`）：**Antigravity (`agy`)** 自动常驻加载（薄入口，指向本文件）
     - `AGENTS.override.md`：**Codex CLI** 自动优先加载（薄入口，指向本文件并同时要求遵守上游 `AGENTS.md`）
     - `scripts/custom/`：同步与编译部署脚本
4. **客户端默认走轻量“方案 B”完整包构建部署**：
   - 每个上游版本首次自动从 GitHub Release 拉取并校验官方签名 Windows 二进制缓存至本机 `~/.cache/orca-custom-win-base/<ver>/`（复用官方 `Orca.exe`、DLL 与原生 C++/Rust 模块），后续本地定制仅编译 JS 层（`build:cli` + `build:electron-vite`）并叠加重打包 `app.asar` 与 `app.asar.unpacked/out/**`，输出跨版本自包含完整更新包（支持任意旧版直升、全量 SHA-256 校验、同级目录快照备份与一键跨版本回滚）。

5. **服务端走“方案 S”：官方服务端包 + 本分支服务端 JS**：同版本官方 `orca-server-linux-x64.tar.gz` 只下载一次并校验，本分支重新构建 `orcad/` 下的全部 JS 覆盖进去，Node 运行时、`orca-terminal-host` 等原生程序保持官方原样；部署只经 `scripts/custom/deploy-server.sh` 整目录切换，可一键回滚（见第六节）。

---

## 二、定制改动记录

每项 A/B 类定制的编号、commit 主题、涉及文件、使用说明、验证范围和已知限制，以及已归档的定制，都记在 [CUSTOM-CHANGELOG.md](./CUSTOM-CHANGELOG.md)。本文件只写开发规则、同步、构建打包与排障流程。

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
   - **元信息 commit**：更新 `CUSTOM-CHANGELOG.md`（登记表、使用说明、更新记录）、`CUSTOMIZATION.md`（规则与流程）、规则文件或 `scripts/custom/` 时单独提交（`chore(custom): ...`），放在 commit 栈顶部或底部，避免与源码 patch 纠缠。功能说明只进 changelog，本文件只在规则或流程变化时修改。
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

### 薄接入：让以后的同步少冲突

上游几乎每天发一版，每版几百个 PR，常改 app-shell、设置、状态栏、侧栏这些我们也在改的地方。同步时的冲突多少，主要取决于我们在上游文件里留了多少改动、改在什么位置，跟上游这版改了多少关系不大。新增或调整定制时按下面写：

1. **逻辑放自己的文件**：新代码放在 `src/renderer/src/custom/`、`src/main/custom/`、`src/shared/custom/`。上游文件里只加 import 和一两行接入：调用一个 hook、渲染一个组件、加一个属性或一个分支。
2. **不包裹上游原有的 JSX 或代码块**：在上游原有 JSX 外面再套一层 Provider 或组件，里面整段代码都会多缩进一级，上游改其中任何一行都会冲突。需要往下传值时用 store、hook 或按 id 查询；新加的界面放成兄弟节点。
3. **不整段替换上游代码**：要改上游行为时，在原处加一个分支，先调用 `custom/` 里的函数，它不处理时再走上游原逻辑。不重排、不重新格式化、不顺手改与定制无关的上游代码。
4. **样式写进 `src/renderer/src/custom/custom-desktop.css`**：`main.css` 末尾用 `@import` 引入它，Tailwind 会把它原地展开，所以它照样最后加载、覆盖上游规则，`@apply` 等指令也照常可用。不往 `main.css` 里加规则；只有必须改上游原有选择器时才在原处小改。
5. **测试写进自己的测试文件**，不往上游测试文件里加用例。
6. **改上游文件前先看热度**：`./scripts/custom/sync-upstream.sh --preview <tag|--latest>` 会列出预计冲突的文件，以及两边都改了但能自动合并的文件，这些都是上游常改的地方，在这些文件里更要只留接入点。
7. **上游有了同类功能就删自己的**：B 类定制被上游覆盖时改用上游功能，必要时只留少量配置或接入，不维护两套；A 类按登记表里的移除条件丢弃。

### 服务端改动

`src/main/orcad/`、`src/main/runtime/`、`src/main/daemon/`、`src/shared/`、`src/cli/` 以及被它们引用的 `src/main/**` 模块都会打进服务端的 `orcad/*.js`。改了这些目录，就要按服务端改动对待；方案 S 构建时会把「本分支改过且进了服务端产物」的源文件列进包内 `CUSTOM-BUILD` 的 `customSources`。

1. **向后兼容**：手机用官方 App，家里电脑可能暂时还是旧包，服务端也可能回滚到官方版本。所以服务端只做加法，可以新增 RPC 方法、返回字段、事件或 capability 标记，不改已有字段的含义，也不删方法。客户端使用新字段前先判断它存不存在（或检查 capability），没有就退回原来的逻辑。
2. **逻辑放在哪**：优先放在 `orcad-server.js`（`src/main/runtime/` 等），重启服务即生效，终端不受影响。PTY 守护进程 `daemon-entry.js`（`src/main/daemon/`）持有旧终端，改动要等它重启（全部终端关掉或重启 WSL）才生效；不要改 `PROTOCOL_VERSION`。`orca-terminal-host`（`native/`，Rust）、Node 运行时、node-pty、文件监听等原生部分方案 S 不覆盖，改它们要另走全量构建。
3. **状态与重启**：服务端内存里的状态在重启服务后清空。需要跨重启保留的，写进已有的持久化存储，或者设计成清空后能自然恢复。
4. **检查**：服务端逻辑在 `node` 侧补单测，运行 `./scripts/custom/remote-5090.sh check --tc node` 与相关 `test`；出包前的冒烟由 `build-server-patch.sh` 自动执行（见第六节方案 S）。
5. **登记**：在 `CUSTOM-CHANGELOG.md` 的条目里注明「含服务端改动」和需要的最低服务端版本；更新记录分别写客户端包号和服务端包号。

---

## 五、上游更新合并（Rebase）标准流程

上游几乎每天发一版，每版 200–800 个 PR。**不追每一版**：每 1–2 周同步一次，或者有想要的功能、修复、安全问题时再同步。跳版同步比逐版同步省事，中间几版反复改的地方只处理一次。以 309→313 为例，按当前定制改过的文件统计「两边都改过」的路径：逐版同步累计 175 个，一次跳过去只有 95 个（这是路径交集，不等于实际要手工解决的冲突数）。

### 同步前先预览

```bash
./scripts/custom/sync-upstream.sh --preview v1.4.325   # 或 --preview --latest
```

预览只拉取目标 tag（会写入 tag 和对应的 git 对象），不改工作区、索引、分支和 git 设置。它把整个定制栈和新版本试合并一次，报告以下内容：

- 上游这次改了多少文件，其中多少个我们也改过；
- 预计冲突的文件，每个文件后面列出涉及的定制提交；
- 哪些 A 类修复的文件被上游改过（同步时核对上游是否已修复，已修复就 `--skip`）；
- 守护进程协议版本有没有变。换服务端时现有终端能否保留，最终以 `deploy-server.sh` 的终端清点为准。

预览的冲突数是估计值：rebase 是逐个提交重放的，实际停下的文件可能略多或略少。根据预览决定这次是否同步，以及要不要先在单独的 worktree 里演练。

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

git config rerere.enabled true   # 记住解过的冲突，见下方「冲突处理决策」第 3 条
GIT_LFS_SKIP_SMUDGE=1 git fetch upstream --depth=1 --filter=blob:none tag "$NEW_TAG"
git rebase --onto "${NEW_TAG}^{commit}" "${OLD_BASE}^{commit}" custom
```

### 冲突处理决策

1. **A 类（上游 Bug 修复）发生冲突或变成空 commit**：
   - 先检查上游新版本对应文件是否已经官方修复该 Bug；
   - 若已修复：直接 `git rebase --skip` 丢弃该 commit，rebase 完成后在 `CUSTOM-CHANGELOG.md` 把该条 A 类登记移到「已归档」；
   - 若未修复只是周边代码重构：按新代码结构适配并 `git add` → `git rebase --continue`。
2. **B 类（个人交互偏好）发生冲突**：
   - 保留上游周边重构，将个人偏好逻辑重新接入对应入口；
   - 顺手收窄：按第四节「薄接入」把这个提交改成接入点的写法，不要把原来的大段改动再贴一遍；
   - `git add <file>` → `git rebase --continue`。
3. **随时可安全取消**：`git rebase --abort`。
4. **`git rerere` 记住解过的冲突**：同步脚本在正式 rebase 前会为本仓库打开它；手动同步或在演练 worktree 里 rebase 之前，先执行 `git config rerere.enabled true`。解法在 `git rebase --continue`（或显式执行 `git rerere`）时记下，之后遇到完全相同的冲突会自动套用；套用后仍要检查，再 `git add`。解完冲突准备直接 `git rebase --abort` 时，先执行一次 `git rerere`，否则这次的解法不会保留。

### 把已有定制改成薄接入

整理已有定制（挪文件、改成接入点写法）时，整理要并进原来的功能提交，否则原提交在重放时的冲突风险仍然存在：rebase 会先重放原提交里的大段改动，再重放栈顶的整理提交，前者照样可能冲突。做法：

1. 先留备份分支：`git branch backup/custom-before-<主题> custom`。
2. 对每个原提交单独做整理，`git add` 后用 `git commit --fixup=<原提交>` 提交。
3. 用 `GIT_SEQUENCE_EDITOR=: git rebase -i --autosquash <基线 tag>` 把整理并进各自的原提交。后面改到同一处的提交如果冲突，按整理后的写法解决。
4. 并入后对比整理前后的最终代码，跑相关测试；界面改动还要在 5090 上做 fixture 截图对比。

提交标题不变；整理挪动了文件时，同步更新变更记录里写到的文件路径。提交号会变，这和每次同步一样。纯机械的搬迁（例如把追加的样式整体挪到别的文件）可以写脚本逐个改写提交，再逐个核对改写前后内容等价。

### Rebase 后必做校验

```bash
# 若 pnpm-lock.yaml 有变化，更新依赖（方案 B 在 WSL 只需 JS 构建，用 --ignore-scripts 跳过无用的 120MB Linux Electron 下载）
pnpm install --frozen-lockfile --ignore-scripts && pnpm run build:packages

# 类型检查（默认卸载到 5090，同步时会自动按 lockfile 增量更新远端依赖）
./scripts/custom/remote-5090.sh check --tc node --tc web

# 推送更新后的 custom 分支到个人 Fork
git push --force-with-lease origin custom
```

升级到新版本后，客户端包（方案 B）和服务端包（方案 S）都要按新版本重新出包。部署时先装服务端，再装两台 Windows。

---

## 六、编译与部署方案

### 5090 远程测试与打包规则（默认卸载重型任务）

本机 WSL 内存仅约 23 GiB 且常驻承载公司/家里/手机三端共享的生产 `orca-server` 与活跃终端会话；`ssh 5090` 拥有独立的 32 核 CPU、125 GiB 内存、756 GiB 可用 NVMe 以及无头 Chromium/Playwright 环境。**AGY、Claude Code、Codex 三端代理在 WSL 开发时默认遵循以下分工**：

| 执行位置        | 负责任务                                                                                                                                                                              | 说明                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **本机 WSL**    | 代码阅读与编辑、`git` 操作（`status` / `diff` / `commit` / `push` / `sync-upstream.sh`）、针对单文件的轻量 `pnpm exec oxlint` / `pnpm exec oxfmt`                                     | 保持低内存占用与源码真源在本地，零延迟编辑与提交                                                               |
| **远端 `5090`** | `pnpm tc:node` / `tc:web` / `tc:cli`、`vitest`（`pnpm test`）、`pnpm check:changed`、Playwright / Chromium UI 与 fixture 校验、Windows 完整更新包编译打包、WSL 服务端定制包构建与冒烟 | 通过 `scripts/custom/remote-5090.sh` 自动同步并执行（全程自带 `ORCA_BACKGROUND_LAUNCH=1`），不挤占本机生产服务 |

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

# 9. 远端构建、冒烟并回传 WSL 服务端定制包（build-server-patch.sh 在 WSL 上默认自动调用此入口）
./scripts/custom/remote-5090.sh server-package --base-dir ~/.cache/orca-custom-server-base/1.4.312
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
   - 跨版本升级到 `vX.Y.Z` 时，同时按「方案 S」构建并部署同版本定制服务端（`build-server-patch.sh` → `deploy-server.sh install`），先装服务端再装 Windows 客户端。不要手工替换 `~/.local/share/orca-server/current`。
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
4. 跨版本服务端提醒：若从旧版本跨版本升级到 `<ver>`，请先在公司 WSL 部署同版本定制服务端（`scripts/custom/deploy-server.sh install`），并用 `deploy-server.sh status` 确认就绪，以免桌面端与服务端版本不一致。在家通过 Tailscale 连接的工作区，底部应显示「远程」，点击 `D:\项目\a.txt` 按远端 `/mnt/d/项目/a.txt` 解析，找不到时不会误开家里本机同名文件。
5. 一键跨版本回滚：双击同一份解压目录中的 `rollback-patch.bat`。脚本会校验备份完整性、优雅关闭 Orca、完整恢复更新前版本的程序文件并脱离重启（支持多步链式回滚）。回滚前请保留安装目录同级以 `_before-app-` 开头的备份文件夹。
6. 命令行参数：
   - 仅校验更新包与当前客户端状态（不退出 Orca、不改文件、不暂停）：`.\apply-patch.bat --check`（命令行静默运行可加 `--no-pause`）；
   - 指定安装目录（回滚将 `Apply` 改为 `Rollback`）：

   powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File ".\update.ps1" -Action Apply -InstallDir "D:\Orca\App"

两个批处理入口仅在本次更新进程使用 `RemoteSigned`，无需修改电脑的长期执行策略。如果 Orca 提示保存文件，请在窗口内处理；若缩到托盘或无法确认主窗口，请从托盘退出。脚本最多等 60 秒，超时即停止，绝不强制结束进程。

若将 ZIP 和解压目录放在 Orca 安装根目录下的 `Updates` 中，安装成功后将自动清理可核对的更早定制 ZIP、对应 `.sha256`、干净解压目录、已失效的旧 `_before-app-*` 备份及遗留局部补丁目录，保留当前更新包与对应回滚备份、官方安装程序以及含有自定义文件的目录。本包只更新 Windows 应用程序文件，保留现有 WSL 服务、Tailscale 和配对信息。

<!-- portable-guide -->

---

### 方案 S：WSL 服务端定制包（官方服务端包 + 本分支服务端 JS）

公司 WSL 的 `orca-serve.service`（systemd 用户服务）直接运行 `~/.local/share/orca-server/current/orcad/orcad-server.js`，三端都连它。终端由独立的 PTY 守护进程（`daemon-entry.js`）和 `orca-terminal-host` 持有，unit 设了 `KillMode=process`，重启服务不会关掉终端。服务端数据在 `~/.orca`：orcad 只认 `ORCA_USER_DATA`（其次 `$XDG_DATA_HOME/Orca`），unit 里的 `ORCA_USER_DATA_PATH` 是 CLI 用的变量，对 orcad 不起作用；`deploy-server.sh` 按 orcad 的规则从 unit 环境推出数据目录，再用它查询状态和终端持有进程。

**组成**

- **官方基线**：每个版本首次从 `stablyai/orca` Release 下载 `orca-server-linux-x64.tar.gz`，按 GitHub 给出的 SHA-256 摘要校验，缓存到 `~/.cache/orca-custom-server-base/<ver>/`。WSL 走代理下载，再经局域网送到 5090。
- **叠加 JS**：`scripts/custom/stage-server-patch.mjs` 用上游的 esbuild 配置（`config/scripts/orcad-distribution/server-bundle/orcad-entry-build.mjs`）重新构建 `orcad/` 下的全部 JS，包括 `orcad-server.js`、`orcad.js`、`daemon-entry.js`、各 worker 和 `out/cli/index.js`，逐个替换官方文件。官方包里有、本分支却构建不出来的 JS 会直接报错，说明上游改了构建，脚本要跟着改。其余文件（`runtimes/` 的 Node、`orcad/bin/orca-terminal-host`、`orca-provider-exec`、node-pty、文件监听、ripgrep、手机网页 `orcad/out/mobile-web`）保持官方原样。
- **自检**：先用本分支的产物清单重算官方包的 `orcad/.version`，对不上就停止。叠加后重算 `.version`，在包根写入 `CUSTOM-BUILD`（commit、构建时间、官方基线摘要、`customSources`、替换文件的 SHA-256）。
- **冒烟**（`build-server-patch.sh` 默认执行）：在固定的 Node 下做加载检查，并跑 3 个 worker 冒烟；上游 `smoke-orcad-server-artifact.mjs` 走 `orca serve` 启动并配对；上游 `runtime-serve-terminal-smoke.mjs --target orcad` 像 `orca-serve.service` 一样直接启动 `orcad-server.js`，再建仓库、工作区和终端，并验证输出往返。
- **产物**：先在临时目录出包并冒烟，全部通过后才放进 `~/.cache/orca-custom-server/packages/`（`orca-server-linux-x64-<ver>-custom-<hash10>.tar.gz` 与 `.sha256`，只保留最近 3 个），结尾打印带完整路径的安装命令。

**构建**（WSL 上默认卸载到 5090，回传后校验）：

```bash
./scripts/custom/build-server-patch.sh                 # 出包并冒烟
./scripts/custom/build-server-patch.sh --refresh-base  # 重新下载官方基线
```

**部署、查看与回滚**（在 WSL 本机执行）：

```bash
./scripts/custom/deploy-server.sh status      # 当前版本、定制 commit、更新方式、终端持有进程、保留的旧目录、最近记录
./scripts/custom/deploy-server.sh install     # 安装最新定制包（也可传包路径；代码与现役相同时跳过，--force 强制）
./scripts/custom/deploy-server.sh rollback    # 撤销最近一次切换（也可传 ~/.local/share/orca-server/prev-<标签>）
```

- `install` 的步骤：
  1. 核对 `.sha256` 只有一行、文件名就是这个包，并且摘要与包本身一致。
  2. 检查 unit 直接运行 `current/orcad/orcad-server.js`，drop-in 没有改 ExecStart。
  3. 解包到 `.staging-*`，确认包内 Node 能加载 `orcad-server.js`。
  4. 新包与现役的 `CUSTOM-BUILD.replaced` 摘要、官方基线都相同，并且服务正常就绪时，直接跳过。
  5. 新包比现役版本旧时，要求加 `--allow-downgrade`。
  6. 通过本机运行时 socket 调用上游的 `orcad.terminalCensus` 清点终端：服务主进程自己持有终端（守护进程不可用的降级状态）时拒绝重启；内置聊天会话会被中断，先提示；最后一次清点时暂停新建终端 60 秒，避免清点后又冒出进程内终端。
  7. 把 `current` 改名为 `prev-<旧标签>`，把新目录换成 `current`。官方升级了 Node 运行时时，精确改写 unit 里的 Node 路径，旧 unit 留作 `.bak-*`。
  8. 重启服务。在干净环境里用 `orca-ide status --environment local` 等到 `ready`，核对版本一致、应答进程就是 unit 的 MainPID；5 秒后再确认一次。
  9. 再清点一次终端，数量少于重启前时告警，并返回 2。
  10. 切换后任何一步失败（改 unit、重启、未就绪，或者被 Ctrl+C / TERM 中断），都会把新目录移开，换回旧目录和旧 unit，再重启；恢复成功与否都写进记录。退役标记和回滚目标只在新版本确认就绪后才更新。
- 重启时三端会断线几秒，之后自动重连，终端不受影响。服务端内存里的状态会重新累计，比如终端最近一次输入的时间。
- `rollback` 撤销最近一次切换（install 或 rollback），目标记在 `~/.local/share/orca-server/rollback-target`；连续两次 `rollback` 会在两个版本之间来回切，要回到更早的版本就传 `prev-<标签>`。只接受该目录下真实存在的 `prev-*` / `failed-*` 目录，不接受符号链接。`prev-*` 按退役时间只保留最近 3 个，`rollback-target` 指向的目录和当前目录不会被清理。`deploy-history.log` 记录每次安装和回滚。

**发布与更新规则**

1. **服务端不会自己更新**：unit 直接运行 `orcad-server.js`，服务端因此报告 `installMode=unsupported-headless-serve`、`automatic=false`，客户端设置里的「更新远程服务器」也装不上。**不要把 unit 改成 `orca-ide serve` / `orca serve` 托管启动**，托管模式会启用远程更新器，用官方版本覆盖定制版。ExecStart 不是直接运行 `orcad-server.js` 时，`deploy-server.sh` 会拒绝安装；装完后服务端如果报告 `automatic=true`，会给出告警。
2. **只整目录切换**：不要手工往 `current/` 里拷单个文件，也不要在 Orca 运行时改动 `current/` 里的内容。一律经 `deploy-server.sh` 切换，保证随时能回滚。
3. **同版本迭代**：改代码、提交，然后 `build-server-patch.sh`，再 `deploy-server.sh install`。服务端代码没变时（替换文件的摘要都相同），`install` 会直接跳过，不重启服务。
4. **跨版本**：先 `sync-upstream.sh vX.Y.Z`，再分别出服务端包和客户端包；先装服务端，确认 `status` 正常，再装两台 Windows。新版服务端启动时可能升级持久化数据；回滚到更旧的版本（`--allow-downgrade`）前，先确认这两版之间上游没有改存储格式，也没有改守护进程协议（`PROTOCOL_VERSION`）。
5. **发布记录**：服务端包号（`custom-<hash10>`）和客户端包号一起写进 `CUSTOM-CHANGELOG.md` 的更新记录。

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
3. **服务端只经 `deploy-server.sh` 切换**：不要把 `orca-serve.service` 改成 `orca serve` 托管启动，不要在设置里点「更新远程服务器」，也不要手工覆盖 `~/.local/share/orca-server/current` 里的文件。
4. **文件锁提醒**：Windows `Orca.exe` 运行时会锁定 `app.asar`，不要在未退出 `Orca.exe` 时手动只覆盖 `app.asar.unpacked`（会导致主进程与渲染进程 chunk hash 不一致）。
5. **常用排障入口**：
   - 剪贴板异常时，先在每台电脑各自的记事本内用鼠标菜单复制并粘贴测试文字。若使用 ToDesk，可先关闭「控制 → 共享剪切板」。若仍失败，在对应桌面会话用 `GetOpenClipboardWindow` 检查持续占用剪贴板的程序。`GetClipboardOwner` 只表示内容归属。不要读取剪贴板正文，也不要在没有备用连接时结束被控端的远控进程。
   - 副屏分屏/窗口所有权问题：查 `/mnt/d/Orca/Data/logs/main.trace.ndjson` 中是否出现 `topology.refusal` / `window_not_owned`；
   - WSL 服务端状态、定制版本与终端持有进程：运行 `./scripts/custom/deploy-server.sh status`；服务日志用 `journalctl --user -u orca-serve.service -n 100`；
   - 网络拉代码提速：Clash Verge Rev 的 `📥 高速下载` 组优先使用 BBR 优化后的 `azure-us` 兜底，拉取大仓库时优先用 `--depth=1 --filter=blob:none`。
