---
trigger: always_on
description: "Orca 本地定制 Fork（~/code/custom_tool/orca）维护、rebase 同步、A/B 类定制管理与方案 B 编译部署规则"
---

# Orca 本地定制 Fork 规则（~/code/custom_tool/orca）

在本仓库进行任何开发、合并上游、编译或排障时，**必须先遵守本规则**，完整手册见 [CUSTOMIZATION.md](../../CUSTOMIZATION.md)。

## 1. 分支与远程约定
- `upstream` = 官方 `stablyai/orca`，`origin` = 个人 Fork `liaochujing/orca`。
- 所有本地定制统一维护在 **`custom`** 分支，永远保持基于官方 release tag（`vX.Y.Z`）的**线性 commit 栈**，严禁反向 `merge` 上游制造合并提交。
- **不要直接修改上游 `AGENTS.md` 或 `.claude/settings.json`**，以免每次 rebase 产生无意义冲突；本仓库定制规则与脚本只放在 `CUSTOMIZATION.md`、`AGENTS.override.md`、`.agents/rules/custom-orca.md`、`.claude/rules/custom-orca.md` 和 `scripts/custom/`。

## 2. 定制必须分类管理（1 项 1 独立 commit）
- **A 类（上游 Bug 临时修复）**：使用 `fix(scope): ...`，关联上游 Issue/PR（当前：`BUG-1` 对应 `stablyai/orca#70999`；`BUG-2` 修复纯远程 WSL 副屏 `tab` 窗口重启恢复丢失）。一旦上游合入，在 rebase 时 `git rebase --skip` 丢弃并移出 A 类清单。
- **B 类（长期个人交互偏好）**：使用 `feat(scope): ...`（当前：`UX-1` 终端拆分创建带顶部标签栏的独立 Tab Group 并继承 `cwd`；`UX-2` WSL 链接支持 Windows 资源管理器显示/直开 + WSL 会话内 Windows 盘符路径左键菜单；`UX-3` Windows 关闭主窗口时统一 `app.quit()` 保存副屏布局，详见 `CUSTOMIZATION.md`）。每次同步新版本需保留。
- 新增或移除任何定制项后，必须同步更新 `CUSTOMIZATION.md` 的登记表（单独 `chore(custom): ...` commit，不与源码 patch 混在同一提交）。

## 3. 同步上游与校验要求
- 始终用浅拉取 + rebase 同步新版本，禁止无参全量拉取 5GB 历史：
  `./scripts/custom/sync-upstream.sh vX.Y.Z`（或 `--latest`）。
- 遵循上游 `AGENTS.md` 检查规范：**禁止直接运行裸 `tsc`**，改用 `pnpm tc:node` / `pnpm tc:web`、`pnpm exec oxlint`、`pnpm exec oxfmt`。
- 若需要测试未在稀疏检出范围内的目录，使用 `git sparse-checkout add <dir>`。

## 4. 编译部署（默认方案 B）与安全红线
- 优先使用 **方案 B**：Windows 侧先安装对应版本官方 Orca（同时升级 WSL `orca-server`），然后在本仓库执行 `./scripts/custom/build-win-patch.sh`，最后在 Windows 双击 `D:\Orca\App\resources\_patch-<ver>\apply-patch.bat`（回滚用同目录 `rollback-patch.bat`）。
- **严禁**在未退出 Windows `Orca.exe` 时部分覆盖 `app.asar.unpacked`（会导致 chunk hash 失配）。
- **严禁**直接写入运行中的 `D:\Orca\Data\profiles\local-default\profile-state.db`。
- **严禁**将 `authToken`、密码或隐私信息提交到本仓库或公开 Issue。
