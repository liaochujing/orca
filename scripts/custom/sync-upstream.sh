#!/usr/bin/env bash
# Sync ~/code/custom_tool/orca `custom` branch onto a newer upstream Orca release tag.
# Usage:
#   ./scripts/custom/sync-upstream.sh --preview v1.4.325   # estimate conflicts, change nothing
#   ./scripts/custom/sync-upstream.sh --preview --latest
#   ./scripts/custom/sync-upstream.sh v1.4.325
#   ./scripts/custom/sync-upstream.sh --latest

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

PREVIEW=0
if [[ "${1:-}" == "--preview" ]]; then
  PREVIEW=1
  shift
fi

if [[ $# -ne 1 ]]; then
  echo "Usage: $0 [--preview] <vX.Y.Z | --latest>" >&2
  exit 1
fi

TARGET_TAG="$1"

if [[ "$PREVIEW" -eq 0 ]]; then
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
fi

if [[ "$TARGET_TAG" == "--latest" ]]; then
  echo "[INFO] Discovering latest release tag from upstream..."
  # Why: filter inside awk, which exits 0 on no match, so the error below still prints under pipefail.
  TARGET_TAG="$(git ls-remote --tags --refs upstream 'refs/tags/v*' \
    | awk '{ sub("^refs/tags/", "", $2); if ($2 ~ /^v[0-9]+\.[0-9]+\.[0-9]+$/) print $2 }' \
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

if [[ "$OLD_BASE_TAG" == "$TARGET_TAG" ]]; then
  echo "[INFO] Branch 'custom' is already based on ${TARGET_TAG}. Nothing to do."
  exit 0
fi

echo "[INFO] Shallow-fetching upstream tag ${TARGET_TAG} (blobless, LFS smudge skipped)..."
GIT_LFS_SKIP_SMUDGE=1 git fetch upstream --depth=1 --filter=blob:none tag "$TARGET_TAG"
TARGET_COMMIT="$(git rev-parse "${TARGET_TAG}^{commit}")"

count_lines() { if [[ -z "$1" ]]; then echo 0; else wc -l <<<"$1" | tr -d ' '; fi; }

# Feature and fix commits of the fork that touch a path (doc/script chores left out).
fork_commits_for() {
  git log --format='%h %s' "${OLD_BASE_COMMIT}..custom" -- "$1" | grep -v ' chore(custom):' || true
}

daemon_protocol() {
  git grep -h -E '^export const PROTOCOL_VERSION = [0-9]+' "$1" -- \
    src/main/daemon/protocol/daemon-protocol-version.ts 2>/dev/null | grep -oE '[0-9]+$' || echo '?'
}

print_list() { sed '/^$/d; s/^/  /' <<<"$1"; }

# Class A rows (BUG-n<TAB>commit subject) from registry text.
class_a_rows() {
  sed -n '/^### A 类/,/^### B 类/p' <<<"$1" \
    | grep -oE '^\| \*\*BUG-[0-9]+\*\* +\| `[^`]+`' \
    | sed -E 's/^\| \*\*(BUG-[0-9]+)\*\* +\| `([^`]+)`/\1\t\2/' || true
}

preview() {
  # Why: --no-renames on both sides, so a file upstream renamed still meets the fork's path.
  local upstream_files fork_changed fork_modified fork_added overlap merge_out merge_rc=0 conflicts
  upstream_files="$(git diff --name-only --no-renames "$OLD_BASE_COMMIT" "$TARGET_COMMIT")"
  fork_changed="$(git diff --name-only --no-renames "$OLD_BASE_COMMIT" custom)"
  fork_modified="$(git diff --name-only --no-renames --diff-filter=M "$OLD_BASE_COMMIT" custom)"
  fork_added="$(git diff --name-only --no-renames --diff-filter=A "$OLD_BASE_COMMIT" custom)"
  overlap="$(comm -12 <(sort <<<"$upstream_files") <(sort <<<"$fork_changed"))"

  echo ""
  echo "=== Sync preview: custom (${OLD_BASE_TAG}) -> ${TARGET_TAG} ==="
  echo "Upstream ${OLD_BASE_TAG}..${TARGET_TAG}: $(count_lines "$upstream_files") files changed"
  echo "Fork: $(count_lines "$fork_modified") upstream files modified, $(count_lines "$fork_added") files added"
  echo "Changed on both sides: $(count_lines "$overlap") files"

  # Output with --no-messages: the merged tree OID, then one conflicted path per line.
  merge_out="$(git merge-tree --write-tree --name-only --no-messages \
    --merge-base="$OLD_BASE_COMMIT" "$TARGET_COMMIT" custom)" || merge_rc=$?
  if [[ "$merge_rc" -gt 1 ]]; then
    echo "[ERROR] git merge-tree failed (exit ${merge_rc})." >&2
    exit 1
  fi
  conflicts="$(tail -n +2 <<<"$merge_out" | sed '/^$/d' | sort -u)"

  echo ""
  if [[ "$merge_rc" -eq 0 ]]; then
    echo "Expected conflicts: none (the whole stack merges cleanly as one diff)."
  elif [[ -z "$conflicts" ]]; then
    echo "Expected conflicts: yes, but git lists no conflicted file (e.g. a directory rename)."
    echo "  Run the rebase in a scratch worktree to see where it stops."
  else
    echo "Expected conflicting files: $(count_lines "$conflicts")"
    local f
    while IFS= read -r f; do
      echo "  ${f}"
      fork_commits_for "$f" | sed 's/^/      /'
    done <<<"$conflicts"
  fi
  echo "  (Estimate from one three-way merge of the whole stack; the rebase replays commits"
  echo "   one by one, so it may stop on a few more or fewer files.)"

  local clean_overlap
  clean_overlap="$(comm -23 <(sort <<<"$overlap") <(sort <<<"$conflicts"))"
  if [[ -n "$clean_overlap" ]]; then
    echo ""
    echo "Also changed on both sides, merging cleanly (upstream hot spots; keep fork edits there thin):"
    print_list "$clean_overlap"
  fi

  echo ""
  echo "Class A fixes (CUSTOM-CHANGELOG.md on custom) whose files upstream also changed — check"
  echo "whether upstream fixed them and skip those commits during the rebase:"
  # Why: the registry as committed on custom, so it matches the stack being analysed.
  local registry id subject sha files hit any=0
  if ! registry="$(git show custom:CUSTOM-CHANGELOG.md)"; then
    echo "[ERROR] Cannot read CUSTOM-CHANGELOG.md from branch custom." >&2
    exit 1
  fi
  if ! grep -q '^### A 类' <<<"$registry"; then
    echo "  [WARN] No '### A 类' section in CUSTOM-CHANGELOG.md on custom; class A check skipped."
  fi
  while IFS=$'\t' read -r id subject; do
    [[ -n "$id" ]] || continue
    # Why: awk reads to the end; exiting early would SIGPIPE git log under pipefail.
    sha="$(git log --format='%h%x09%s' "${OLD_BASE_COMMIT}..custom" | awk -F'\t' -v s="$subject" '$2 == s && !hit { print $1; hit = 1 }')"
    if [[ -z "$sha" ]]; then
      echo "  [WARN] ${id}: no commit on custom has the registered subject: ${subject}"
      continue
    fi
    files="$(git diff-tree --no-commit-id --name-only --no-renames -r "$sha")"
    hit="$(comm -12 <(sort <<<"$files") <(sort <<<"$upstream_files"))"
    if [[ -n "$hit" ]]; then
      any=1
      echo "  ${id} ${sha} ${subject}"
      sed 's/^/      /' <<<"$hit"
    fi
  done <<<"$(class_a_rows "$registry")"
  [[ "$any" -eq 1 ]] || echo "  none"

  local old_proto new_proto
  old_proto="$(daemon_protocol "$OLD_BASE_COMMIT")"
  new_proto="$(daemon_protocol "$TARGET_COMMIT")"
  echo ""
  if [[ "$old_proto" == '?' || "$new_proto" == '?' ]]; then
    echo "Daemon protocol: could not read PROTOCOL_VERSION (${old_proto} -> ${new_proto}); check the"
    echo "daemon sources by hand before switching the WSL server."
  elif [[ "$old_proto" == "$new_proto" ]]; then
    echo "Daemon protocol: ${new_proto}, unchanged. deploy-server.sh's terminal census still decides"
    echo "whether a server switch keeps the current terminals."
  else
    echo "Daemon protocol: ${old_proto} -> ${new_proto}. Read deploy-server.sh's terminal census before"
    echo "switching the WSL server, and plan for terminals held by the old daemon."
  fi
  echo ""
  echo "Working tree, index, branches and git settings were not changed (only the tag was fetched)."
  echo "To sync: $0 ${TARGET_TAG}"
}

if [[ "$PREVIEW" -eq 1 ]]; then
  preview
  exit 0
fi

echo "=== Current customization stack (base: ${OLD_BASE_TAG}) ==="
git log --oneline "${OLD_BASE_COMMIT}..custom"
echo ""

# Why: rerere records each conflict resolution, so a retried or aborted sync reapplies them.
if [[ "$(git config --bool --get rerere.enabled || true)" != "true" ]]; then
  git config rerere.enabled true
  echo "[INFO] Enabled git rerere for this repository (recorded resolutions are reused)."
fi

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
  echo "  - Lines like \"Resolved '<file>' using previous resolution\" came from rerere: review them, then git add."
  echo "  - If an upstream-bugfix commit (e.g. #70999) is now already fixed in ${TARGET_TAG}:"
  echo "      verify upstream's fix, then run: git rebase --skip"
  echo "  - Otherwise resolve conflicts, stage files, and run: git rebase --continue"
  echo "  - To abort completely and return to ${OLD_BASE_TAG}: git rebase --abort"
  exit 2
fi
