---
trigger: always_on
description: 'Orca 本地定制 Fork（~/code/custom_tool/orca）单真源入口规则'
---

# Orca 本地定制 Fork 规则（单真源入口）

> **唯一真源（SSOT）**：定制开发规则、上游同步、构建打包与排障流程统一维护在 [CUSTOMIZATION.md](../../CUSTOMIZATION.md)（通用）及它指向的两份分册：[CUSTOMIZATION-CLIENT.md](../../CUSTOMIZATION-CLIENT.md)（Windows 客户端）、[CUSTOMIZATION-SERVER.md](../../CUSTOMIZATION-SERVER.md)（公司 WSL 服务端）；BUG/UX 登记表、每项定制的行为、用法、验证范围、限制与归档统一记在 [CUSTOM-CHANGELOG.md](../../CUSTOM-CHANGELOG.md)。**开始任何同步、修改、编译或排障前先阅读 `CUSTOMIZATION.md`，并按改动所在的一端阅读客户端或服务端分册，改动已有定制前再读 `CUSTOM-CHANGELOG.md`；新增、调整或移除定制时只写 `CUSTOM-CHANGELOG.md`（`CUSTOMIZATION*.md` 规则文档只在规则或流程变化时修改），勿在本文件重复罗列条目。**

1. **分支与零冲突隔离**：`upstream` = `stablyai/orca`，`origin` = `liaochujing/orca`；所有定制保持在 `custom` 分支的线性 commit 栈（1 项 1 独立 commit，仅用 `./scripts/custom/sync-upstream.sh` 浅拉取 + `rebase`，禁止 `merge` 上游）。**严禁修改上游 `AGENTS.md` 或 `.claude/settings.json`**。
2. **A/B 分类提交**：A 类（上游 Bug 修复）用 `fix(scope): ...`，上游合入后 rebase `--skip` 并归档；B 类（个人交互偏好）用 `feat(scope): ...`，跨版本保留；文档/脚本变更单独提交 `chore(custom): ...`。
3. **5090 卸载、校验与方案 B 编译**：遵守上游 `AGENTS.md`，**禁止直接运行裸 `tsc`**；代码编辑、`git` 与单文件 `oxlint`/`oxfmt` 留在本机 WSL，重型校验与构建（`tc:node|web|cli`、`vitest`、`check:changed`、Playwright/fixture 验证与 Windows 打包）**默认卸载到 `ssh 5090`**（用 `./scripts/custom/remote-5090.sh check|test|exec|package`；`./scripts/custom/build-win-patch.sh` 在 WSL 上自动卸载至 `5090`，传 `--local` 才本机编），再在 Windows 运行 `apply-patch.bat`。WSL 服务端（方案 S）同样由 `./scripts/custom/build-server-patch.sh` 出包，只经 `./scripts/custom/deploy-server.sh install|rollback` 切换。
4. **安全红线**：严禁在 Windows `Orca.exe` 运行时部分覆盖 `app.asar.unpacked`；严禁直接写入运行中的 `profile-state.db`；严禁手工改动 `~/.local/share/orca-server/current` 或把 `orca-serve.service` 改成 `orca serve` 托管启动（会启用官方自动更新）；严禁将 `authToken`、密码或隐私信息提交到公开 Fork 或上游 Issue。
5. **薄接入**：新逻辑放进 `src/*/custom/` 下的文件，上游文件只留 import 和一两行接入；不包裹、不重新缩进上游原有的 JSX 或代码块；定制样式写进 `src/renderer/src/custom/custom-desktop.css`，不写进 `main.css`；同步前先跑 `./scripts/custom/sync-upstream.sh --preview <tag>`（详见 `CUSTOMIZATION.md` 第四、五节与 `CUSTOMIZATION-CLIENT.md` 第一节）。
