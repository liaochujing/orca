# Orca 本地定制 · 服务端（公司 WSL）

> 通用规则（使用场景、分支与提交、薄接入、上游同步、5090 分工）见 [CUSTOMIZATION.md](./CUSTOMIZATION.md)；本文件只写公司 WSL 服务端特有的规则与流程。客户端见 [CUSTOMIZATION-CLIENT.md](./CUSTOMIZATION-CLIENT.md)。

## 一、哪些改动算服务端改动

`src/main/orcad/`、`src/main/runtime/`、`src/main/daemon/`、`src/shared/`、`src/cli/` 以及被它们引用的 `src/main/**` 模块都会打进服务端的 `orcad/*.js`。改了这些目录，就要按服务端改动对待；方案 S 构建时会把「本分支改过且进了服务端产物」的源文件列进包内 `CUSTOM-BUILD` 的 `customSources`。

---

## 二、服务端开发规则

1. **向后兼容**：手机用官方 App，家里电脑可能暂时还是旧包，服务端也可能回滚到官方版本。所以服务端只做加法，可以新增 RPC 方法、返回字段、事件或 capability 标记，不改已有字段的含义，也不删方法。客户端使用新字段前先判断它存不存在（或检查 capability），没有就退回原来的逻辑。
2. **逻辑放在哪**：优先放在 `orcad-server.js`（`src/main/runtime/` 等），重启服务即生效，终端不受影响。PTY 守护进程 `daemon-entry.js`（`src/main/daemon/`）持有旧终端，改动要等它重启（全部终端关掉或重启 WSL）才生效；不要改 `PROTOCOL_VERSION`。`orca-terminal-host`（`native/`，Rust）、Node 运行时、node-pty、文件监听等原生部分方案 S 不覆盖，改它们要另走全量构建。
3. **状态与重启**：服务端内存里的状态在重启服务后清空。需要跨重启保留的，写进已有的持久化存储，或者设计成清空后能自然恢复。
4. **检查**：服务端逻辑在 `node` 侧补单测，运行 `./scripts/custom/remote-5090.sh check --tc node` 与相关 `test`；出包前的冒烟由 `build-server-patch.sh` 自动执行（见第三节）。
5. **登记**：在 `CUSTOM-CHANGELOG.md` 的条目里注明「含服务端改动」和需要的最低服务端版本；更新记录分别写客户端包号和服务端包号。

---

## 三、方案 S：WSL 服务端定制包（官方服务端包 + 本分支服务端 JS）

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

---

## 四、服务端红线与排障

1. **服务端只经 `deploy-server.sh` 切换**：不要把 `orca-serve.service` 改成 `orca serve` 托管启动，不要在设置里点「更新远程服务器」，也不要手工覆盖 `~/.local/share/orca-server/current` 里的文件。
2. **常用排障入口**：服务端状态、定制版本与终端持有进程用 `./scripts/custom/deploy-server.sh status`；服务日志用 `journalctl --user -u orca-serve.service -n 100`。
