#!/usr/bin/env bash
# Full cross-version Windows Orca Desktop build & packaging pipeline.
# Downloads and caches official signed Windows binaries from GitHub Releases (`stablyai/orca`)
# ONCE per upstream version (`~/.cache/orca-custom-win-base/<ver>/`), rebuilds only the JS
# bundles from this custom fork, overlays them onto the official binary tree, and outputs a
# self-contained full Windows update package (`Orca-Windows-<ver>-custom-<hash>.zip`) that can
# upgrade any installed Windows Orca version directly without pre-updating the local client.
#
# Usage:
#   ./scripts/custom/build-win-patch.sh [options]
#     --skip-build                 Reuse existing local out/ build artifacts
#     --full-js                    Run full JS release build (includes mobile-web)
#     --portable-dir DIR           Output directory for full ZIP + .sha256 (default: /mnt/d/Orca/Updates)
#     --no-portable                Skip generating portable ZIP (use with --stage-dir)
#     --stage-dir DIR              Also write unpacked ready-to-run installer folder
#     --base-cache-dir DIR         Override official binary base cache root
#     --official-installer FILE    Use explicit local orca-windows-setup*.exe on cache miss
#     --refresh-base               Force re-extracting official Windows binary base cache
#     --keep-installer             Keep downloaded setup .exe in <cache>/downloads
#     --win-resources DIR          Legacy mode: stage partial same-version patch into resources/ dir

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

SKIP_BUILD=0
FULL_JS=0
WIN_RESOURCES=""
STAGE_ARGS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-build) SKIP_BUILD=1; shift ;;
    --full-js) FULL_JS=1; shift ;;
    --portable-dir) STAGE_ARGS+=("--portable-dir" "$2"); shift 2 ;;
    --no-portable) STAGE_ARGS+=("--no-portable"); shift ;;
    --stage-dir) STAGE_ARGS+=("--stage-dir" "$2"); shift 2 ;;
    --base-cache-dir) STAGE_ARGS+=("--base-cache-dir" "$2"); shift 2 ;;
    --official-installer) STAGE_ARGS+=("--official-installer" "$2"); shift 2 ;;
    --refresh-base) STAGE_ARGS+=("--refresh-base"); shift ;;
    --keep-installer) STAGE_ARGS+=("--keep-installer"); shift ;;
    --win-resources) WIN_RESOURCES="$2"; STAGE_ARGS+=("--win-resources" "$2"); shift 2 ;;
    --allow-version-mismatch) STAGE_ARGS+=("--allow-version-mismatch"); shift ;;
    -h|--help)
      sed -n '2,21p' "$0"
      exit 0
      ;;
    *)
      echo "[ERROR] Unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

if [[ -n "$WIN_RESOURCES" && ( ! -d "$WIN_RESOURCES" || ! -f "$WIN_RESOURCES/app.asar" ) ]]; then
  echo "[ERROR] Windows Orca resources directory not found: $WIN_RESOURCES" >&2
  exit 1
fi

if [[ "$SKIP_BUILD" -eq 0 ]]; then
  if [[ ! -d "$REPO_ROOT/node_modules" ]]; then
    echo "[ERROR] node_modules not found. Install dependencies first:" >&2
    echo "        pnpm install --frozen-lockfile --ignore-scripts && pnpm run build:packages" >&2
    exit 1
  fi

  if [[ "$FULL_JS" -eq 1 ]]; then
    echo "[INFO] Running full JS release build (build:release:javascript)..."
    pnpm run build:release:javascript
  else
    echo "[INFO] Running desktop JS build (build:cli + build:electron-vite)..."
    pnpm run build:cli
    pnpm run build:electron-vite
  fi
fi

echo "[INFO] Packaging Windows custom release ..."
python3 -B "$REPO_ROOT/scripts/custom/stage-win-patch.py" \
  --repo-root "$REPO_ROOT" \
  "${STAGE_ARGS[@]}"
