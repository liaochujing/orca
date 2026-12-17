#!/usr/bin/env bash
# Full cross-version Windows Orca Desktop build & packaging pipeline.
# Downloads and caches official signed Windows binaries from GitHub Releases (`stablyai/orca`)
# ONCE per upstream version (`~/.cache/orca-custom-win-base/<ver>/`), rebuilds only the JS
# bundles from this custom fork, overlays them onto the official binary tree, and outputs a
# self-contained full Windows update package (`Orca-Windows-<ver>-custom-<hash>.zip`) that can
# upgrade any installed Windows Orca version directly without pre-updating the local client.
#
# On WSL, automatically offloads heavy JS compilation & ZIP compression to `5090` when the SSH
# alias resolves (pass `--local` or `ORCA_BUILD_LOCAL=1` to force a local WSL build).
#
# Usage:
#   ./scripts/custom/build-win-patch.sh [options]
#     --remote [HOST]              Offload build & packaging to SSH host (default: 5090)
#     --local                      Force local build (disable automatic WSL -> 5090 offload)
#     --skip-build                 Reuse existing out/ build artifacts
#     --full-js                    Run full JS release build (includes mobile-web)
#     --portable-dir DIR           Output directory for full ZIP + .sha256 (default: /mnt/d/Orca/Updates)
#     --no-portable                Skip generating portable ZIP (use with --stage-dir)
#     --stage-dir DIR              Also write unpacked ready-to-run installer folder
#     --base-cache-dir DIR         Override official binary base cache root
#     --official-installer FILE    Use explicit local orca-windows-setup*.exe on cache miss
#     --refresh-base               Force re-extracting official Windows binary base cache
#     --keep-installer             Keep downloaded setup .exe in <cache>/downloads
#     --keep-base-versions N       Official base versions to keep in cache (default: 2; 0=all)
#     --keep-old-packages          Keep superseded uninstalled draft ZIPs in Updates dir
#     --win-resources DIR          Legacy mode: stage partial same-version patch into resources/ dir

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

FORCE_LOCAL="${ORCA_BUILD_LOCAL:-0}"
FORCE_REMOTE=0
REMOTE_HOST="${ORCA_REMOTE_HOST:-5090}"
SKIP_BUILD=0
FULL_JS=0
WIN_RESOURCES=""
STAGE_ARGS=()
REMOTE_PKG_ARGS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --local)
      FORCE_LOCAL=1
      shift
      ;;
    --remote)
      FORCE_REMOTE=1
      if [[ $# -ge 2 && "$2" != -* ]]; then
        REMOTE_HOST="$2"
        shift 2
      else
        shift
      fi
      ;;
    --remote=*)
      FORCE_REMOTE=1
      REMOTE_HOST="${1#--remote=}"
      shift
      ;;
    --skip-build)
      SKIP_BUILD=1
      REMOTE_PKG_ARGS+=("--skip-build")
      shift
      ;;
    --full-js)
      FULL_JS=1
      REMOTE_PKG_ARGS+=("--full-js")
      shift
      ;;
    --portable-dir)
      STAGE_ARGS+=("--portable-dir" "$2")
      REMOTE_PKG_ARGS+=("--portable-dir" "$2")
      shift 2
      ;;
    --no-portable)
      STAGE_ARGS+=("--no-portable")
      REMOTE_PKG_ARGS+=("--no-portable")
      shift
      ;;
    --stage-dir)
      STAGE_ARGS+=("--stage-dir" "$2")
      REMOTE_PKG_ARGS+=("--stage-dir" "$2")
      shift 2
      ;;
    --base-cache-dir)
      STAGE_ARGS+=("--base-cache-dir" "$2")
      REMOTE_PKG_ARGS+=("--base-cache-dir" "$2")
      shift 2
      ;;
    --official-installer)
      STAGE_ARGS+=("--official-installer" "$2")
      REMOTE_PKG_ARGS+=("--official-installer" "$2")
      shift 2
      ;;
    --refresh-base)
      STAGE_ARGS+=("--refresh-base")
      REMOTE_PKG_ARGS+=("--refresh-base")
      shift
      ;;
    --keep-installer)
      STAGE_ARGS+=("--keep-installer")
      REMOTE_PKG_ARGS+=("--keep-installer")
      shift
      ;;
    --keep-base-versions)
      STAGE_ARGS+=("--keep-base-versions" "$2")
      REMOTE_PKG_ARGS+=("--keep-base-versions" "$2")
      shift 2
      ;;
    --keep-old-packages)
      STAGE_ARGS+=("--keep-old-packages")
      REMOTE_PKG_ARGS+=("--keep-old-packages")
      shift
      ;;
    --win-resources)
      WIN_RESOURCES="$2"
      STAGE_ARGS+=("--win-resources" "$2")
      shift 2
      ;;
    --allow-version-mismatch)
      STAGE_ARGS+=("--allow-version-mismatch")
      shift
      ;;
    -h|--help)
      sed -n '2,27p' "$0"
      exit 0
      ;;
    *)
      echo "[ERROR] Unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

ssh_host_configured() {
  local host="$1"
  local resolved
  resolved="$(ssh -G "$host" 2>/dev/null | awk '/^hostname / {print $2; exit}' || true)"
  [[ -n "$resolved" ]] && { [[ "$resolved" != "$host" ]] || [[ "$resolved" == *.* ]] || [[ "$resolved" == *:* ]]; }
}

if [[ "$FORCE_REMOTE" -eq 1 ]]; then
  if [[ -n "$WIN_RESOURCES" ]]; then
    echo "[ERROR] --remote cannot be combined with legacy --win-resources." >&2
    exit 1
  fi
  echo "[INFO] Offloading build to ${REMOTE_HOST}"
  exec "$REPO_ROOT/scripts/custom/remote-5090.sh" --host "$REMOTE_HOST" package "${REMOTE_PKG_ARGS[@]}"
fi

if [[ "$FORCE_LOCAL" != "1" && -z "$WIN_RESOURCES" ]] \
  && grep -qi microsoft /proc/version 2>/dev/null \
  && ssh_host_configured "$REMOTE_HOST"; then
  echo "[INFO] Offloading build to ${REMOTE_HOST} (pass --local to force local WSL build)"
  exec "$REPO_ROOT/scripts/custom/remote-5090.sh" --host "$REMOTE_HOST" package "${REMOTE_PKG_ARGS[@]}"
fi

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
