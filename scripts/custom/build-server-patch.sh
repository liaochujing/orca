#!/usr/bin/env bash
# Build the custom WSL Orca server package: the official `orca-server-linux-x64.tar.gz` of the
# same version (downloaded once, checked against GitHub's SHA-256 digest, cached under
# ~/.cache/orca-custom-server-base/<ver>/) with this fork's server JavaScript laid over it
# (scripts/custom/stage-server-patch.mjs), then smoke it: pairing through `orca serve` and a
# terminal round trip through orcad-server.js started directly, as orca-serve.service does.
#
# On WSL the build and smoke run on 5090 (remote-5090.sh server-package) and the package is pulled
# back; pass --local to build here. Install it with ./scripts/custom/deploy-server.sh install.
#
# Usage:
#   ./scripts/custom/build-server-patch.sh [options]
#     --remote [HOST]   Build on an SSH host (default: 5090)
#     --local           Build on this machine (no WSL -> 5090 offload)
#     --out-dir DIR     Package directory (default: ~/.cache/orca-custom-server/packages)
#     --no-smoke        Skip the pairing and terminal smokes
#     --refresh-base    Download the official tarball again
# Output: <out-dir>/orca-server-linux-x64-<ver>-custom-<hash10>.tar.gz and .sha256

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

ASSET="orca-server-linux-x64.tar.gz"
UPSTREAM_REPO="stablyai/orca"
FORCE_LOCAL="${ORCA_BUILD_LOCAL:-0}"
FORCE_REMOTE=0
REMOTE_HOST="${ORCA_REMOTE_HOST:-5090}"
OUT_DIR="$HOME/.cache/orca-custom-server/packages"
SMOKE=1
REFRESH_BASE=0
REMOTE_ARGS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --local) FORCE_LOCAL=1; shift ;;
    --remote)
      FORCE_REMOTE=1
      if [[ $# -ge 2 && "$2" != -* ]]; then REMOTE_HOST="$2"; shift 2; else shift; fi
      ;;
    --out-dir) OUT_DIR="$2"; REMOTE_ARGS+=(--out-dir "$2"); shift 2 ;;
    --no-smoke) SMOKE=0; REMOTE_ARGS+=(--no-smoke); shift ;;
    --refresh-base) REFRESH_BASE=1; shift ;;
    -h|--help) sed -n '2,19p' "$0"; exit 0 ;;
    *) echo "[ERROR] Unknown argument: $1" >&2; exit 1 ;;
  esac
done

VERSION="$(node -p "require('./package.json').version")"
BASE_DIR="${ORCA_SERVER_BASE_CACHE:-$HOME/.cache/orca-custom-server-base}/$VERSION"
BASE="$BASE_DIR/$ASSET"
BASE_SHA_FILE="$BASE.sha256"

# GitHub's `sha256:<hex>` digest of the release asset.
official_digest() {
  local json
  if command -v gh >/dev/null 2>&1 && json="$(gh api "repos/$UPSTREAM_REPO/releases/tags/v$VERSION" 2>/dev/null)"; then
    :
  else
    json="$(curl -fsSL "https://api.github.com/repos/$UPSTREAM_REPO/releases/tags/v$VERSION")"
  fi
  printf '%s' "$json" | python3 -I -c '
import json, sys
for asset in json.load(sys.stdin).get("assets", []):
    if asset.get("name") == sys.argv[1] and str(asset.get("digest", "")).startswith("sha256:"):
        print(asset["digest"].split(":", 1)[1].lower())
        break
' "$ASSET"
}

# Leaves $BASE verified against the digest recorded in $BASE_SHA_FILE.
ensure_base() {
  if [[ "$REFRESH_BASE" -eq 0 && -f "$BASE" && -f "$BASE_SHA_FILE" ]] \
    && (cd "$BASE_DIR" && sha256sum -c --quiet "$ASSET.sha256" 2>/dev/null); then
    echo "[INFO] Official $ASSET v$VERSION cached at $BASE"
    return 0
  fi
  local digest
  digest="$(official_digest)"
  [[ "$digest" =~ ^[0-9a-f]{64}$ ]] \
    || { echo "[ERROR] GitHub has no sha256 digest for $ASSET in v$VERSION; refusing an unverified download." >&2; exit 1; }
  mkdir -p "$BASE_DIR"
  local part="$BASE.part-$$"
  trap 'rm -f "$part"' EXIT
  echo "[INFO] Downloading official $ASSET v$VERSION ..."
  curl -fsSL --retry 3 -o "$part" "https://github.com/$UPSTREAM_REPO/releases/download/v$VERSION/$ASSET"
  printf '%s  %s\n' "$digest" "$(basename "$part")" | (cd "$BASE_DIR" && sha256sum -c --quiet -) \
    || { echo "[ERROR] Downloaded $ASSET does not match GitHub's digest $digest" >&2; exit 1; }
  mv -f "$part" "$BASE"
  printf '%s  %s\n' "$digest" "$ASSET" >"$BASE_SHA_FILE"
  trap - EXIT
  echo "[OK] Verified official $ASSET v$VERSION: $digest"
}

ssh_host_configured() {
  local resolved
  resolved="$(ssh -G "$1" 2>/dev/null | awk '/^hostname / {print $2; exit}' || true)"
  [[ -n "$resolved" ]] && { [[ "$resolved" != "$1" ]] || [[ "$resolved" == *.* ]] || [[ "$resolved" == *:* ]]; }
}

if [[ "$FORCE_REMOTE" -eq 1 ]] || { [[ "$FORCE_LOCAL" != "1" ]] \
  && grep -qi microsoft /proc/version 2>/dev/null && ssh_host_configured "$REMOTE_HOST"; }; then
  # Download here (this side has the proxy), then seed the build host over the LAN.
  ensure_base
  echo "[INFO] Offloading server build to ${REMOTE_HOST} (pass --local to build here)"
  exec "$REPO_ROOT/scripts/custom/remote-5090.sh" --host "$REMOTE_HOST" server-package \
    --base-dir "$BASE_DIR" "${REMOTE_ARGS[@]}"
fi

ensure_base
[[ -d node_modules ]] || { echo "[ERROR] Run: pnpm install --frozen-lockfile --ignore-scripts && pnpm run build:packages" >&2; exit 1; }
mkdir -p "$OUT_DIR"
# Stage and smoke in a candidate directory; only a package that passed lands in OUT_DIR, where
# deploy-server.sh picks the newest one.
CANDIDATE="$(mktemp -d "$OUT_DIR/.candidate-XXXXXX")"
trap 'rm -rf -- "$CANDIDATE"' EXIT
# The worker smokes also write to stdout; the result is the last line.
RESULT="$(node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/custom/stage-server-patch.mjs \
  --base "$BASE" --base-sha256 "$(awk '{print $1; exit}' "$BASE_SHA_FILE")" --out-dir "$CANDIDATE" | tail -n 1)"
ARCHIVE="$(printf '%s' "$RESULT" | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["archive"])')"
echo "[INFO] Staged $(basename "$ARCHIVE")"

# A subshell, so its EXIT trap cleans up whatever way the smoke ends.
smoke_terminal() (
  # runtime-serve-terminal-smoke.mjs runs <repo>/out/orcad with <repo>/out/runtimes beside it.
  for link in out/orcad out/runtimes; do
    if [[ -e "$link" || -L "$link" ]]; then
      echo "[ERROR] $link already exists; move it away before the terminal smoke." >&2
      exit 1
    fi
  done
  tree="$(mktemp -d)"
  # The smoke's PTY daemon outlives its server; stop everything started from the tree.
  # shellcheck disable=SC2064
  trap "rm -f out/orcad out/runtimes; pkill -f -- '$tree' 2>/dev/null || true; rm -rf -- '$tree'" EXIT
  tar -xzf "$ARCHIVE" -C "$tree" --strip-components=1
  mkdir -p out
  ln -s "$tree/orcad" out/orcad
  ln -s "$tree/runtimes" out/runtimes
  ORCA_SMOKE_PORT_OFFSET="${ORCA_SMOKE_PORT_OFFSET:-137}" ORCA_BACKGROUND_LAUNCH=1 \
    node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
    config/scripts/runtime-verification/daemon-lifecycle/runtime-serve-terminal-smoke.mjs --target orcad
)

if [[ "$SMOKE" -eq 1 ]]; then
  echo "[INFO] Smoke 1/2: install, orca serve, pair ..."
  node config/scripts/orcad-distribution/server-artifact/smoke-orcad-server-artifact.mjs --archive "$ARCHIVE"
  echo "[INFO] Smoke 2/2: orcad-server.js, repo, worktree, terminal round trip ..."
  smoke_terminal
else
  echo "[WARN] Smokes skipped (--no-smoke)."
fi

NAME="$(basename "$ARCHIVE")"
(cd "$CANDIDATE" && sha256sum -c --quiet "$NAME.sha256")
mv -f -- "$ARCHIVE.sha256" "$OUT_DIR/$NAME.sha256.part-$$"
mv -f -- "$ARCHIVE" "$OUT_DIR/$NAME"
mv -f -- "$OUT_DIR/$NAME.sha256.part-$$" "$OUT_DIR/$NAME.sha256"
# Keep the three newest packages; installed trees live under ~/.local/share/orca-server.
while IFS= read -r old; do
  rm -f -- "$old" "$old.sha256"
done < <(ls -1t "$OUT_DIR"/orca-server-linux-x64-*-custom-*.tar.gz 2>/dev/null | tail -n +4)
echo "[READY] $OUT_DIR/$NAME"
