# Orca Local Custom Fork Instructions (Codex Override)

> **Important**: Because Codex loads `AGENTS.override.md` instead of `AGENTS.md` in the same directory, you **MUST** also read and obey upstream [`AGENTS.md`](./AGENTS.md) before modifying code or running tests (key upstream rules: always use `ORCA_BACKGROUND_LAUNCH=1`, never steal window focus, never run raw `tsc` — use `pnpm tc:node|tc:web|tc:cli`, `pnpm exec oxlint`, and `pnpm exec oxfmt`).

Read [`CUSTOMIZATION.md`](./CUSTOMIZATION.md) for the full customization manual.

## 1. Branch & Rebase Discipline
- `upstream` is `stablyai/orca`; `origin` is personal fork `liaochujing/orca`.
- Keep all customizations on branch `custom` as a clean linear commit stack on top of an official `vX.Y.Z` release tag.
- Always sync upstream via `./scripts/custom/sync-upstream.sh <vX.Y.Z|--latest>` (shallow blobless fetch + `git rebase --onto`). Never merge upstream history into `custom`.
- Never edit upstream `AGENTS.md` or `.claude/settings.json`; keep custom rules/docs/scripts in `CUSTOMIZATION.md`, `AGENTS.override.md`, `.agents/rules/custom-orca.md`, `.claude/rules/custom-orca.md`, and `scripts/custom/`.

## 2. Two-Tier Customization Tracking (1 change = 1 atomic commit)
- **Class A (Upstream Bug Fixes)**: `fix(scope): ...`, linked to upstream issue/PR (currently `BUG-1`: `stablyai/orca#70999`, `OrcaRuntimeWithWindowOwnership.resolveWorkspaceIdentity` for pure-client remote workspaces; `BUG-2`: preserve pure-client remote tab windows across startup restore). Drop via `git rebase --skip` once fixed upstream and move to archive in `CUSTOMIZATION.md`.
- **Class B (Personal UX Preferences)**: `feat(scope): ...` (currently `UX-1`: split terminal right/down opens a dedicated split Tab Group with full top tab bar + inherited `cwd` + `waitForEmptyGroupCreated`; `UX-2`: WSL link reveal-in-Explorer & direct open + clickable Windows drive paths in WSL sessions; `UX-3`: Windows main-window close escalates to `app.quit()` when secondary windows are open to preserve multi-monitor layout; see `CUSTOMIZATION.md`). Carry forward across rebases.
- Keep docs/rules/script changes in separate `chore(custom): ...` commits.

## 3. Build & Deploy (Plan B Default)
- Upgrade official Windows Orca + WSL `orca-server` to `vX.Y.Z` first.
- Run `./scripts/custom/build-win-patch.sh` to build JS (`build:cli` + `build:electron-vite`) and stage verified `app.asar` + `unpacked` + one-click `apply-patch.bat` / `rollback-patch.bat` under `D:\Orca\App\resources\_patch-<ver>\`.

## 4. Safety Boundaries
- Never partially overwrite `app.asar.unpacked` while Windows `Orca.exe` is running and locks `app.asar`.
- Never write directly to `D:\Orca\Data\profiles\local-default\profile-state.db`.
- Never commit tokens, credentials, or private local paths to the fork or public issues.
