#!/usr/bin/env bash
# Sync ~/code/custom_tool/orca `custom` branch onto a newer upstream Orca release tag.
# Usage:
#   ./scripts/custom/sync-upstream.sh v1.4.325
#   ./scripts/custom/sync-upstream.sh --latest

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <vX.Y.Z | --latest>" >&2
  exit 1
fi

TARGET_TAG="$1"
CURRENT_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
if [[ "$CURRENT_BRANCH" != "custom" ]]; then
  echo "[ERROR] Expected branch 'custom', currently on '$CURRENT_BRANCH'." >&2
  echo "        Run: git checkout custom" >&2
  exit 1
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "[ERROR] Working tree is not clean. Commit or stash changes before syncing." >&2
  exit 1
fi

if [[ "$TARGET_TAG" == "--latest" ]]; then
  echo "[INFO] Discovering latest release tag from upstream..."
  TARGET_TAG="$(git ls-remote --tags --refs upstream 'refs/tags/v*' \
    | awk '{print $2}' \
    | sed 's|refs/tags/||' \
    | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' \
    | sort -V \
    | tail -n 1)"
  if [[ -z "$TARGET_TAG" ]]; then
    echo "[ERROR] Failed to resolve latest vX.Y.Z tag from upstream." >&2
    exit 1
  fi
  echo "[INFO] Latest upstream tag: $TARGET_TAG"
fi

OLD_BASE_TAG="$(git describe --tags --abbrev=0 custom)"
OLD_BASE_COMMIT="$(git rev-parse "${OLD_BASE_TAG}^{commit}")"
CUSTOM_COMMITS_BEFORE="$(git log --oneline "${OLD_BASE_COMMIT}..custom")"

echo "=== Current customization stack (base: ${OLD_BASE_TAG}) ==="
echo "$CUSTOM_COMMITS_BEFORE"
echo ""

if [[ "$OLD_BASE_TAG" == "$TARGET_TAG" ]]; then
  echo "[INFO] Branch 'custom' is already based on ${TARGET_TAG}. Nothing to do."
  exit 0
fi

echo "[INFO] Shallow-fetching upstream tag ${TARGET_TAG} (blobless, LFS smudge skipped)..."
GIT_LFS_SKIP_SMUDGE=1 git fetch upstream --depth=1 --filter=blob:none tag "$TARGET_TAG"

TARGET_COMMIT="$(git rev-parse "${TARGET_TAG}^{commit}")"
echo "[INFO] Rebasing custom commits (${OLD_BASE_TAG}..custom) onto ${TARGET_TAG} (${TARGET_COMMIT:0:8})..."
echo ""

if git rebase --onto "$TARGET_COMMIT" "$OLD_BASE_COMMIT" custom; then
  echo ""
  echo "=== Rebase succeeded! New stack on ${TARGET_TAG} ==="
  git log --oneline "${TARGET_COMMIT}..custom"
  echo ""
  echo "Next steps:"
  echo "  1. Check if any upstream-bugfix commit was dropped (fixed upstream) and archive it in CUSTOM-CHANGELOG.md if so."
  echo "  2. Install updated deps (if lockfile changed): pnpm install --frozen-lockfile"
  echo "  3. Typecheck touched areas: pnpm tc:node && pnpm tc:web"
  echo "  4. Push updated fork branch: git push --force-with-lease origin custom"
  echo "  5. Build and install the custom WSL server first (official ${TARGET_TAG} server tarball + fork JS):"
  echo "       ./scripts/custom/build-server-patch.sh && ./scripts/custom/deploy-server.sh install"
  echo "  6. Build full cross-version Windows package (auto-downloads & caches official ${TARGET_TAG} binaries once):"
  echo "       ./scripts/custom/build-win-patch.sh --portable-dir /mnt/d/Orca/Updates"
else
  echo ""
  echo "[WARN] Rebase stopped due to conflicts."
  echo "  - If an upstream-bugfix commit (e.g. #70999) is now already fixed in ${TARGET_TAG}:"
  echo "      verify upstream's fix, then run: git rebase --skip"
  echo "  - Otherwise resolve conflicts, stage files, and run: git rebase --continue"
  echo "  - To abort completely and return to ${OLD_BASE_TAG}: git rebase --abort"
  exit 2
fi
