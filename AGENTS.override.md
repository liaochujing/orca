# Orca Local Custom Fork Instructions (Codex Override — Thin Entrypoint)

> **Important**: Because Codex loads `AGENTS.override.md` instead of `AGENTS.md` in the same directory, you **MUST** also read and obey upstream [`AGENTS.md`](./AGENTS.md) before modifying code or running tests (key upstream rules: `ORCA_BACKGROUND_LAUNCH=1`, never steal window focus, never run raw `tsc` — use `pnpm tc:node|tc:web|tc:cli`, `pnpm exec oxlint`, `pnpm exec oxfmt`).
>
> **Single Source of Truth (SSOT)**: All active Class A/B customizations, build steps, and troubleshooting notes live exclusively in [`CUSTOMIZATION.md`](./CUSTOMIZATION.md). **Read `CUSTOMIZATION.md` before starting work; update only `CUSTOMIZATION.md` when adding/removing customizations — do not duplicate the registry here.**

1. **Branch & Zero-Conflict Discipline**: `upstream` = `stablyai/orca`; `origin` = `liaochujing/orca`. Maintain all customizations on branch `custom` as a clean linear commit stack (1 change = 1 atomic commit) on top of an official `vX.Y.Z` tag. Sync only via `./scripts/custom/sync-upstream.sh <vX.Y.Z|--latest>` (shallow fetch + `rebase`); never merge upstream history. **Never edit upstream `AGENTS.md` or `.claude/settings.json`.**
2. **A/B Tracking**: Class A (upstream bug fixes) use `fix(scope): ...` and drop via `git rebase --skip` once fixed upstream; Class B (personal UX preferences) use `feat(scope): ...` and carry forward; keep doc/script changes in separate `chore(custom): ...` commits.
3. **Plan B Build**: Default deployment is `./scripts/custom/build-win-patch.sh` (install WSL deps with `pnpm install --frozen-lockfile --ignore-scripts && pnpm run build:packages`), then run `apply-patch.bat` on Windows.
4. **Safety Boundaries**: Never partially overwrite `app.asar.unpacked` while Windows `Orca.exe` is running; never write directly to live `profile-state.db`; never commit tokens, credentials, or private local info to the fork or public issues.
