# Orca 本地定制 Fork 维护指南（通用）

> **本地仓库路径**：`~/code/custom_tool/orca`
> **个人 Fork (`origin`)**：`https://github.com/liaochujing/orca.git`
> **官方上游 (`upstream`)**：`https://github.com/stablyai/orca.git`
> **定制分支**：`custom`（永远以线性 commit 栈方式建立在官方发布 tag `vX.Y.Z` 之上）
> **当前基线版本**：`v1.4.312`
> **产物**：Windows 客户端完整更新包（方案 B）与公司 WSL 服务端定制包（方案 S），出自同一个 `custom` 分支

本文件只写两端共用的规则与流程。客户端特有的规则见 [CUSTOMIZATION-CLIENT.md](./CUSTOMIZATION-CLIENT.md)，服务端特有的规则见 [CUSTOMIZATION-SERVER.md](./CUSTOMIZATION-SERVER.md)，本文件对它们只留指针。

| 文件                         | 内容                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------- |
| `CUSTOMIZATION.md`（本文件） | 使用场景、分支与提交、薄接入的通用部分、上游同步、5090 分工、通用红线           |
| `CUSTOMIZATION-CLIENT.md`    | 客户端：界面与样式的写法、方案 B 构建、Windows 更新包、方案 A、客户端红线与排障 |
| `CUSTOMIZATION-SERVER.md`    | 服务端：哪些改动算服务端改动、兼容规则、方案 S 构建部署与发布、服务端红线与排障 |
| `CUSTOM-CHANGELOG.md`        | 每项定制改了什么、怎么用、验证范围与限制、发布记录                              |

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
- 验证切换项目、副屏退出和恢复、另一客户端仍在线、断线重连等与改动相关的场景。只更新 Windows 客户端时，让共享 WSL 服务继续运行。改动进了服务端产物时，按 [CUSTOMIZATION-SERVER.md](./CUSTOMIZATION-SERVER.md) 第二节的兼容规则评估三端影响。

---

## 一、核心原则

1. **只用 `rebase`，不要长期 `merge`**：定制改动保持在 `custom` 分支的顶部，每项定制独立成一个语义清晰的 commit；上游发版时将这组 commit 整体 `rebase` 到新 tag。
2. **严格区分“上游 Bug 修复”与“个人交互偏好”**：
   - **A 类（上游 Bug 修复）**：明确提给上游 Issue/PR，一旦上游合入，在后续 `rebase` 时自动丢弃或手动 `--skip`，并在 `CUSTOM-CHANGELOG.md` 里从登记表移至“已归档”，避免长期背维护债。
   - **B 类（个人交互偏好）**：属于个人长期习惯，上游可能不采纳，随每次 `rebase` 长期保留。
3. **零冲突隔离定制资产（单真源 + 三端薄入口）**：
   - **不要直接修改上游 `AGENTS.md` 或 `.claude/settings.json`**；
   - **规则与流程的唯一真源是三份文档**：本文件（通用）、`CUSTOMIZATION-CLIENT.md`（客户端）、`CUSTOMIZATION-SERVER.md`（服务端），只写开发规则、上游同步、构建打包与排障流程；**每项定制改了什么、怎么用、验证范围与限制一律写进 `CUSTOM-CHANGELOG.md`**，不要写回规则文档。增删定制只改 changelog，三端薄入口几乎无需再改动：
     - `.claude/rules/custom-orca.md`：**Claude Code** 自动常驻加载（薄入口，指向本文件）
     - `.agents/rules/custom-orca.md`（`trigger: always_on`）：**Antigravity (`agy`)** 自动常驻加载（薄入口，指向本文件）
     - `AGENTS.override.md`：**Codex CLI** 自动优先加载（薄入口，指向本文件并同时要求遵守上游 `AGENTS.md`）
     - `scripts/custom/`：同步与编译部署脚本
4. **客户端走方案 B**：复用官方签名的 Windows 二进制，只重编 JS 层，出跨版本自包含的完整更新包。详见 [CUSTOMIZATION-CLIENT.md](./CUSTOMIZATION-CLIENT.md)。
5. **服务端走方案 S**：官方服务端包加本分支重编的 `orcad/` JS，只经 `scripts/custom/deploy-server.sh` 整目录切换，可一键回滚。详见 [CUSTOMIZATION-SERVER.md](./CUSTOMIZATION-SERVER.md)。
6. **先分清改动进哪一端的产物**：`src/renderer/`、`src/preload/` 和桌面窗口相关的主进程代码只进客户端；打进服务端 `orcad/*.js` 的目录见 `CUSTOMIZATION-SERVER.md` 第一节。一项定制可能两端都有，两份分册的规则都要遵守，两端都要重新出包。

---

## 二、定制改动记录

每项 A/B 类定制的编号、commit 主题、涉及文件、使用说明、验证范围和已知限制，以及已归档的定制，都记在 [CUSTOM-CHANGELOG.md](./CUSTOM-CHANGELOG.md)。规则文档只写开发规则、同步、构建打包与排障流程。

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
   - **元信息 commit**：更新 `CUSTOM-CHANGELOG.md`（登记表、使用说明、更新记录）、规则文档（`CUSTOMIZATION*.md`）、规则文件或 `scripts/custom/` 时单独提交（`chore(custom): ...`），放在 commit 栈顶部或底部，避免与源码 patch 纠缠。功能说明只进 changelog，规则文档只在规则或流程变化时修改。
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

上游几乎每天发一版，每版几百个 PR，常改 app-shell、设置、状态栏、侧栏这些我们也在改的地方。同步时的冲突多少，主要取决于我们在上游文件里留了多少改动、改在什么位置，跟上游这版改了多少关系不大。新增或调整定制时按下面写，两端通用：

1. **逻辑放自己的文件**：新代码放在 `src/renderer/src/custom/`、`src/main/custom/`、`src/shared/custom/`。上游文件里只加 import 和一两行接入：调用一个 hook、渲染一个组件、加一个属性或一个分支。
2. **不包裹上游原有的代码块**：在上游原有代码外面再套一层（JSX 的 Provider 或组件、函数调用、条件块），里面整段代码都会多缩进一级，上游改其中任何一行都会冲突。界面代码的具体做法（换标签、替身组件）见 `CUSTOMIZATION-CLIENT.md` 第一节。
3. **不整段替换上游代码**：要改上游行为时，在原处加一个分支，先调用 `custom/` 里的函数，它不处理时再走上游原逻辑。不重排、不重新格式化、不顺手改与定制无关的上游代码。
4. **测试写进自己的测试文件**，不往上游测试文件里加用例。只有离不开上游测试文件里的整套模拟环境时（例如 `secondary-window-quit-close.test.ts`），才在它末尾追加，并且集中放在一起。
5. **改上游文件前先看热度**：`./scripts/custom/sync-upstream.sh --preview <tag|--latest>` 会列出预计冲突的文件，以及两边都改了但能自动合并的文件，这些都是上游常改的地方，在这些文件里更要只留接入点。
6. **上游有了同类功能就删自己的**：B 类定制被上游覆盖时改用上游功能，必要时只留少量配置或接入，不维护两套；A 类按登记表里的移除条件丢弃。

样式写在哪里见 `CUSTOMIZATION-CLIENT.md` 第一节；服务端改动的兼容规则见 `CUSTOMIZATION-SERVER.md` 第二节。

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

提交标题不变；整理挪动了文件时，同步更新变更记录里写到的文件路径。提交号会变，这和每次同步一样。

fixup 只适合「原提交之后没有别的提交再改同一处」的情况。一段代码由几个提交接力修改时（例如先加一个函数、后面的修复再改它），把它挪走后，后面的提交在重放时会找不到原位置而冲突。这种情况，以及纯机械的搬迁（例如把追加的样式整体挪到别的文件），改为写脚本对每个提交的代码树做同样的内容变换：每一步都断言代码形态和预期完全一致，改写后逐个提交核对，除目标文件外内容不变、作者和时间不变，被挪空的上游文件与官方版本完全一致。

### Rebase 后必做校验

```bash
# 若 pnpm-lock.yaml 有变化，更新依赖（方案 B 在 WSL 只需 JS 构建，用 --ignore-scripts 跳过无用的 120MB Linux Electron 下载）
pnpm install --frozen-lockfile --ignore-scripts && pnpm run build:packages

# 类型检查（默认卸载到 5090，同步时会自动按 lockfile 增量更新远端依赖）
./scripts/custom/remote-5090.sh check --tc node --tc web

# 推送更新后的 custom 分支到个人 Fork
git push --force-with-lease origin custom
```

升级到新版本后，客户端包（方案 B，见 [CUSTOMIZATION-CLIENT.md](./CUSTOMIZATION-CLIENT.md)）和服务端包（方案 S，见 [CUSTOMIZATION-SERVER.md](./CUSTOMIZATION-SERVER.md)）都要按新版本重新出包。部署时先装服务端，再装两台 Windows。

---

## 六、5090 远程测试与打包分工（默认卸载重型任务）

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

## 七、通用红线与排障

1. **严禁泄露敏感信息**：不要把 `authToken`、SSH 密码、私人本机绝对路径提交到公开 Fork 或上游 Issue。
2. **网络拉代码提速**：Clash Verge Rev 的 `📥 高速下载` 组优先使用 BBR 优化后的 `azure-us` 兜底，拉取大仓库时优先用 `--depth=1 --filter=blob:none`。
3. 客户端红线与排障（`profile-state.db`、`app.asar` 文件锁、剪贴板、副屏窗口所有权）见 `CUSTOMIZATION-CLIENT.md` 第五节；服务端红线与排障（只经 `deploy-server.sh` 切换、服务状态与日志）见 `CUSTOMIZATION-SERVER.md` 第四节。
