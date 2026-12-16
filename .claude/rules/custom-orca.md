# Orca Local Custom Fork Rules (~/code/custom_tool/orca)

Read `CUSTOMIZATION.md` before syncing upstream, modifying code, or building Windows patches.

1. **Branch & Rebase Discipline**:
   - `upstream` is `stablyai/orca`; `origin` is personal fork `liaochujing/orca`.
   - Maintain all customizations on branch `custom` as a clean linear commit stack on top of an official `vX.Y.Z` release tag. Always use `./scripts/custom/sync-upstream.sh <vX.Y.Z|--latest>` (shallow fetch + `git rebase --onto`); never merge upstream history into `custom`.
   - Never edit upstream `AGENTS.md` or `.claude/settings.json`; keep local rules/docs/scripts in `CUSTOMIZATION.md`, `AGENTS.override.md`, `.agents/rules/custom-orca.md`, `.claude/rules/custom-orca.md`, and `scripts/custom/`.

2. **Two-Tier Customization Tracking (1 change = 1 atomic commit)**:
   - **Class A (Upstream Bug Fixes)**: `fix(scope): ...`, linked to upstream issue/PR (currently `BUG-1`: `stablyai/orca#70999`, `resolveWorkspaceIdentity` for pure-client remote workspaces; `BUG-2`: preserve pure-client remote tab windows across startup restore). Drop via `git rebase --skip` once fixed upstream and archive in `CUSTOMIZATION.md`.
   - **Class B (Personal UX Preferences)**: `feat(scope): ...` (currently `UX-1`: split terminal right/down opens a split Tab Group with full top tab bar + inherited `cwd` + `waitForEmptyGroupCreated`; `UX-2`: WSL link reveal-in-Explorer & direct open + clickable Windows drive paths in WSL sessions; `UX-3`: Windows main-window close escalates to `app.quit()` when secondary windows are open to preserve multi-monitor layout; see `CUSTOMIZATION.md`). Carry forward across rebases.
   - Keep metadata/doc/script updates in separate `chore(custom): ...` commits.

3. **Typecheck & Build (Plan B Default)**:
   - Follow upstream `AGENTS.md`: never invoke raw `tsc`; use `pnpm tc:node` / `pnpm tc:web`, `pnpm exec oxlint`, and `pnpm exec oxfmt`.
   - Default deployment is **Plan B**: upgrade official Windows Orca + WSL `orca-server` to `vX.Y.Z`, run `./scripts/custom/build-win-patch.sh` to rebuild JS (`build:cli` + `build:electron-vite`) and stage verified `app.asar` + `unpacked` + apply/rollback scripts into `D:\Orca\App\resources\_patch-<ver>\`, then run `apply-patch.bat` on Windows.

4. **Safety Boundaries**:
   - Never overwrite `app.asar.unpacked` while Windows `Orca.exe` holds `app.asar` open.
   - Never write directly to `D:\Orca\Data\profiles\local-default\profile-state.db`.
   - Never commit tokens, credentials, or private local paths to the fork or public issues.
