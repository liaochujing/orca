#!/usr/bin/env bash
# Plan B local build & stage pipeline for Windows Orca Desktop.
# Reuses the officially installed & signed Orca.exe, native addons, and WSL orca-server,
# rebuilding only the JS bundles from this custom fork and staging a verified Windows patch.
#
# Usage:
#   ./scripts/custom/build-win-patch.sh [--skip-build] [--full-js] [--win-resources DIR] [--portable-dir DIR]

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

SKIP_BUILD=0
FULL_JS=0
WIN_RESOURCES="/mnt/d/Orca/App/resources"
EXTRA_STAGE_ARGS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-build) SKIP_BUILD=1; shift ;;
    --full-js) FULL_JS=1; shift ;;
    --win-resources) WIN_RESOURCES="$2"; shift 2 ;;
    --portable-dir) EXTRA_STAGE_ARGS+=("--portable-dir" "$2"); shift 2 ;;
    --allow-version-mismatch) EXTRA_STAGE_ARGS+=("--allow-version-mismatch"); shift ;;
    -h|--help)
      sed -n '2,9p' "$0"
      exit 0
      ;;
    *)
      echo "[ERROR] Unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

if [[ ! -d "$WIN_RESOURCES" || ! -f "$WIN_RESOURCES/app.asar" ]]; then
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

echo "[INFO] Staging verified Plan B patch for $WIN_RESOURCES ..."
python3 -B "$REPO_ROOT/scripts/custom/stage-win-patch.py" \
  --repo-root "$REPO_ROOT" \
  --win-resources "$WIN_RESOURCES" \
  "${EXTRA_STAGE_ARGS[@]}"
