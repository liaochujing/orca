#!/usr/bin/env bash
# Offload Orca typechecks, tests, verification commands, and full Windows packaging to a
# high-capacity remote Linux host over SSH (default SSH alias: `5090`).
#
# Usage:
#   ./scripts/custom/remote-5090.sh [--host HOST] <subcommand> [args...]
#
# Subcommands:
#   bootstrap                  Zero-sudo setup of 7zz, bun, sparse git checkout, and pnpm deps
#   sync                       Sync local HEAD + base refs + uncommitted working-tree overlay
#   check [options]            Sync then run typechecks (--tc node|web|cli|all) and/or --changed
#   test <vitest args...>      Sync then run ORCA_BACKGROUND_LAUNCH=1 pnpm test (--maxWorkers=4)
#   package [build options]    Sync, build full Windows ZIP on remote NVMe, verify & pull back
#   server-package [options]   Sync, build & smoke the custom WSL server tarball, verify & pull back
#   clean [options]            Prune stale build temp dirs & old official base caches
#   exec <command...>          Sync then run arbitrary command in remote repo with full PATH
#   status                     Read-only summary of remote CPU/RAM/disk, toolchain, HEAD, & cache
#
# Environment overrides:
#   ORCA_REMOTE_HOST           SSH host alias or user@host (default: 5090)
#   ORCA_REMOTE_REPO           Remote repository path (default: ~/code/custom_tool/orca)

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

REMOTE_HOST="${ORCA_REMOTE_HOST:-5090}"
REMOTE_REPO_RAW="${ORCA_REMOTE_REPO:-~/code/custom_tool/orca}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --host)
      REMOTE_HOST="$2"
      shift 2
      ;;
    --host=*)
      REMOTE_HOST="${1#--host=}"
      shift
      ;;
    --remote-repo)
      REMOTE_REPO_RAW="$2"
      shift 2
      ;;
    -h|--help)
      sed -n '2,22p' "$0"
      exit 0
      ;;
    *)
      break
      ;;
  esac
done

SUBCOMMAND="${1:-status}"
if [[ $# -gt 0 ]]; then
  shift
fi

# Normalize remote repo path for SCP/rsync/git (`~/foo` -> `foo` relative to remote $HOME).
if [[ "$REMOTE_REPO_RAW" == "~/"* ]]; then
  REMOTE_SCP_PATH="${REMOTE_REPO_RAW#\~/}"
  REMOTE_REPO_IS_HOME_REL=1
elif [[ "$REMOTE_REPO_RAW" == /* ]]; then
  REMOTE_SCP_PATH="$REMOTE_REPO_RAW"
  REMOTE_REPO_IS_HOME_REL=0
else
  REMOTE_SCP_PATH="$REMOTE_REPO_RAW"
  REMOTE_REPO_IS_HOME_REL=1
fi

SSH_OPTS=(-o BatchMode=yes -o ConnectTimeout=10)

LOCAL_CLEANUP_PATHS=()
REMOTE_CLEANUP_RELS=()
REMOTE_CLEANUP_INSTALLERS=()

cleanup_on_exit() {
  local p
  for p in "${LOCAL_CLEANUP_PATHS[@]}"; do
    [[ -n "$p" && -e "$p" ]] && rm -rf "$p" || true
  done
  if [[ ${#REMOTE_CLEANUP_RELS[@]} -gt 0 ]]; then
    local rel
    for rel in "${REMOTE_CLEANUP_RELS[@]}"; do
      [[ -n "$rel" ]] && run_remote_script "rm -rf \"\$REMOTE_REPO/$rel\"" >/dev/null 2>&1 || true
    done
  fi
  if [[ ${#REMOTE_CLEANUP_INSTALLERS[@]} -gt 0 ]]; then
    local inst
    for inst in "${REMOTE_CLEANUP_INSTALLERS[@]}"; do
      [[ -n "$inst" ]] && run_remote_script "rm -f \"\$HOME/.cache/orca-custom-win-base/downloads/$inst\"" >/dev/null 2>&1 || true
    done
  fi
}
trap cleanup_on_exit EXIT

# Preamble injected into every remote bash session so non-interactive SSH has nvm/bun/local tools.
remote_preamble() {
  cat <<'EOF'
set -euo pipefail
export ORCA_BACKGROUND_LAUNCH=1
export ORCA_BUILD_LOCAL=1
export GIT_TERMINAL_PROMPT=0
if [[ -d "$HOME/.nvm/versions/node" ]]; then
  _latest_nvm=""
  while IFS= read -r _cand; do
    [[ -n "$_cand" ]] && _latest_nvm="$_cand"
  done < <(ls -1d "$HOME"/.nvm/versions/node/v*/bin 2>/dev/null | sort -V || true)
  if [[ -n "$_latest_nvm" ]]; then
    export PATH="$_latest_nvm:$PATH"
  fi
  if [[ -d "$HOME/.nvm/versions/node/v22.22.0/bin" && ":$PATH:" != *":$HOME/.nvm/versions/node/v22.22.0/bin:"* ]]; then
    export PATH="$HOME/.nvm/versions/node/v22.22.0/bin:$PATH"
  fi
fi
export PATH="$HOME/.local/bin:$HOME/.bun/bin:$HOME/.cargo/bin:$PATH"
EOF
  if [[ "$REMOTE_REPO_IS_HOME_REL" -eq 1 ]]; then
    printf 'REMOTE_REPO="$HOME/%s"\n' "$REMOTE_SCP_PATH"
  else
    printf 'REMOTE_REPO=%q\n' "$REMOTE_SCP_PATH"
  fi
}

run_remote_script() {
  local script_body="$1"
  shift
  local remote_cmd="bash -s --"
  if [[ $# -gt 0 ]]; then
    local arg
    for arg in "$@"; do
      remote_cmd+=" $(printf '%q' "$arg")"
    done
  fi
  {
    remote_preamble
    printf '%s\n' "$script_body"
  } | ssh "${SSH_OPTS[@]}" "$REMOTE_HOST" "$remote_cmd"
}

compute_deps_fingerprint() {
  python3 -B - "$REPO_ROOT" <<'PY'
import hashlib
import sys
from pathlib import Path

root = Path(sys.argv[1])
h = hashlib.sha256()
candidates = [
    root / "package.json",
    root / "pnpm-lock.yaml",
    root / "pnpm-workspace.yaml",
    root / "config" / "pnpmfile.cjs",
]
for pattern in ("config/patches/*", "native/*/package.json", "src/packages/*/package.json"):
    candidates.extend(sorted(root.glob(pattern)))

for fp in candidates:
    if fp.is_file():
        rel = fp.relative_to(root).as_posix()
        h.update(f"{rel}\0".encode("utf-8"))
        h.update(fp.read_bytes())
        h.update(b"\0")
print(h.hexdigest())
PY
}

read_local_pkg_version() {
  python3 -B -c 'import json, sys; print(json.load(open(sys.argv[1], encoding="utf-8"))["version"])' \
    "$REPO_ROOT/package.json"
}

sync_git_via_bundle() {
  local tmp_dir="$1"
  local pkg_ver
  pkg_ver="$(read_local_pkg_version)"

  local bundle_refs=("HEAD")
  local update_cmds=()
  local head_sha
  head_sha="$(git rev-parse HEAD)"
  update_cmds+=("git update-ref refs/remotes/wsl/head $head_sha")

  for ref in \
    "refs/remotes/origin/custom" \
    "refs/remotes/origin/main" \
    "refs/remotes/upstream/main" \
    "refs/heads/main" \
    "refs/tags/v${pkg_ver}"; do
    if git show-ref --verify --quiet "$ref"; then
      local sha
      sha="$(git rev-parse "$ref")"
      bundle_refs+=("$ref")
      update_cmds+=("git update-ref $ref $sha")
    fi
  done

  echo "[INFO] Streaming git object bundle to ${REMOTE_HOST}:${REMOTE_REPO_RAW} ..."
  GIT_NO_LAZY_FETCH=1 git bundle create -q "$tmp_dir/sync.bundle" "${bundle_refs[@]}" \
    || git bundle create -q "$tmp_dir/sync.bundle" "${bundle_refs[@]}"

  run_remote_script 'mkdir -p "$REMOTE_REPO/.git" "$REMOTE_REPO/.tmp"'
  if [[ -f "$REPO_ROOT/.git/shallow" ]]; then
    rsync -az -e "ssh ${SSH_OPTS[*]}" "$REPO_ROOT/.git/shallow" "${REMOTE_HOST}:${REMOTE_SCP_PATH}/.git/shallow"
  fi
  rsync -az -e "ssh ${SSH_OPTS[*]}" "$tmp_dir/sync.bundle" "${REMOTE_HOST}:${REMOTE_SCP_PATH}/.tmp/sync.bundle"

  local joined_updates
  joined_updates="$(printf '%s\n' "${update_cmds[@]}")"
  run_remote_script "
    cd \"\$REMOTE_REPO\"
    git bundle unbundle .tmp/sync.bundle >/dev/null
    rm -f .tmp/sync.bundle
    $joined_updates
  "
}

read_local_pnpm_version() {
  python3 -B - "$REPO_ROOT/package.json" <<'PY'
import json, re, sys
pkg = json.load(open(sys.argv[1], encoding="utf-8"))
pm = str(pkg.get("packageManager", ""))
m = re.match(r"^pnpm@([^+\s]+)", pm)
print(m.group(1) if m else "")
PY
}

ensure_remote_tools() {
  local req_pnpm_ver
  req_pnpm_ver="$(read_local_pnpm_version)"

  local probe
  probe="$(run_remote_script '
    req_pnpm="$1"
    arch="$(uname -m)"
    has_7z="no"
    if command -v 7z >/dev/null 2>&1 || command -v 7zz >/dev/null 2>&1; then
      has_7z="yes"
    fi
    has_bun="no"
    if command -v bun >/dev/null 2>&1; then
      has_bun="yes"
    fi
    if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
      echo "MISSING_NODE"
      exit 1
    fi
    has_pnpm="no"
    cur_pnpm="$(COREPACK_ENABLE_STRICT=0 pnpm -v 2>/dev/null | tail -n 1 || true)"
    if [[ -n "$req_pnpm" ]]; then
      [[ "$cur_pnpm" == "$req_pnpm" ]] && has_pnpm="yes"
    elif [[ -n "$cur_pnpm" ]]; then
      has_pnpm="yes"
    fi
    printf "%s|%s|%s|%s\n" "$arch" "$has_7z" "$has_bun" "$has_pnpm"
  ' "$req_pnpm_ver")"

  local arch has_7z has_bun has_pnpm
  IFS='|' read -r arch has_7z has_bun has_pnpm <<<"$probe"

  if [[ "$has_pnpm" != "yes" ]]; then
    local target_pkg="pnpm"
    [[ -n "$req_pnpm_ver" ]] && target_pkg="pnpm@${req_pnpm_ver}"
    echo "[INFO] Installing user-space ${target_pkg} on ${REMOTE_HOST} (~/.local/bin) ..."
    run_remote_script '
      mkdir -p "$HOME/.local/bin" "$HOME/.local/lib"
      npm install -g --prefix "$HOME/.local" --no-fund --no-audit "$1"
    ' "$target_pkg"
  fi

  local tmp_dl
  tmp_dl="$(mktemp -d)"
  LOCAL_CLEANUP_PATHS+=("$tmp_dl")

  if [[ "$has_7z" != "yes" ]]; then
    local arch_7z="x64"
    [[ "$arch" == "aarch64" || "$arch" == "arm64" ]] && arch_7z="arm64"
    local url_7z="https://github.com/ip7z/7zip/releases/download/24.09/7z2409-linux-${arch_7z}.tar.xz"
    echo "[INFO] Installing user-space 7zz + 7z symlink on ${REMOTE_HOST} (~/.local/bin) ..."
    if curl -fsSL --retry 3 --connect-timeout 10 -o "$tmp_dl/7z.tar.xz" "$url_7z"; then
      run_remote_script 'mkdir -p "$HOME/.local/bin" "$HOME/.cache/orca-bootstrap"'
      rsync -az -e "ssh ${SSH_OPTS[*]}" "$tmp_dl/7z.tar.xz" "${REMOTE_HOST}:.cache/orca-bootstrap/7z.tar.xz"
      run_remote_script '
        tar -xJf "$HOME/.cache/orca-bootstrap/7z.tar.xz" -C "$HOME/.local/bin" 7zz
        chmod +x "$HOME/.local/bin/7zz"
        ln -sf 7zz "$HOME/.local/bin/7z"
        rm -f "$HOME/.cache/orca-bootstrap/7z.tar.xz"
      '
    else
      run_remote_script "
        mkdir -p \"\$HOME/.local/bin\" \"\$HOME/.cache/orca-bootstrap\"
        curl -fsSL --retry 3 -o \"\$HOME/.cache/orca-bootstrap/7z.tar.xz\" \"$url_7z\"
        tar -xJf \"\$HOME/.cache/orca-bootstrap/7z.tar.xz\" -C \"\$HOME/.local/bin\" 7zz
        chmod +x \"\$HOME/.local/bin/7zz\"
        ln -sf 7zz \"\$HOME/.local/bin/7z\"
        rm -f \"\$HOME/.cache/orca-bootstrap/7z.tar.xz\"
      "
    fi
  fi

  if [[ "$has_bun" != "yes" ]]; then
    local arch_bun="x64"
    [[ "$arch" == "aarch64" || "$arch" == "arm64" ]] && arch_bun="aarch64"
    local url_bun="https://github.com/oven-sh/bun/releases/latest/download/bun-linux-${arch_bun}.zip"
    echo "[INFO] Installing user-space bun on ${REMOTE_HOST} (~/.bun/bin) ..."
    if curl -fsSL --retry 3 --connect-timeout 10 -o "$tmp_dl/bun.zip" "$url_bun"; then
      run_remote_script 'mkdir -p "$HOME/.bun/bin" "$HOME/.cache/orca-bootstrap"'
      rsync -az -e "ssh ${SSH_OPTS[*]}" "$tmp_dl/bun.zip" "${REMOTE_HOST}:.cache/orca-bootstrap/bun.zip"
      run_remote_script '
        rm -rf "$HOME/.cache/orca-bootstrap/bun-unpack"
        mkdir -p "$HOME/.cache/orca-bootstrap/bun-unpack"
        unzip -q "$HOME/.cache/orca-bootstrap/bun.zip" -d "$HOME/.cache/orca-bootstrap/bun-unpack"
        mv -f "$HOME/.cache/orca-bootstrap/bun-unpack"/bun-linux-*/bun "$HOME/.bun/bin/bun"
        chmod +x "$HOME/.bun/bin/bun"
        rm -rf "$HOME/.cache/orca-bootstrap/bun.zip" "$HOME/.cache/orca-bootstrap/bun-unpack"
      '
    else
      run_remote_script "
        mkdir -p \"\$HOME/.bun/bin\" \"\$HOME/.cache/orca-bootstrap/bun-unpack\"
        curl -fsSL --retry 3 -o \"\$HOME/.cache/orca-bootstrap/bun.zip\" \"$url_bun\"
        unzip -q \"\$HOME/.cache/orca-bootstrap/bun.zip\" -d \"\$HOME/.cache/orca-bootstrap/bun-unpack\"
        mv -f \"\$HOME/.cache/orca-bootstrap/bun-unpack\"/bun-linux-*/bun \"\$HOME/.bun/bin/bun\"
        chmod +x \"\$HOME/.bun/bin/bun\"
        rm -rf \"\$HOME/.cache/orca-bootstrap/bun.zip\" \"\$HOME/.cache/orca-bootstrap/bun-unpack\"
      "
    fi
  fi
}

cmd_bootstrap() {
  echo "[INFO] Bootstrapping remote Orca environment on ${REMOTE_HOST} (${REMOTE_REPO_RAW}) ..."
  ensure_remote_tools

  local origin_url upstream_url
  origin_url="$(git remote get-url origin 2>/dev/null || echo 'https://github.com/liaochujing/orca.git')"
  upstream_url="$(git remote get-url upstream 2>/dev/null || echo 'https://github.com/stablyai/orca.git')"

  run_remote_script '
    origin_url="$1"
    upstream_url="$2"
    mkdir -p "$REMOTE_REPO"
    cd "$REMOTE_REPO"
    if [[ ! -d .git ]]; then
      git init -q
    fi
    if git remote get-url origin >/dev/null 2>&1; then
      git remote set-url origin "$origin_url"
    else
      git remote add origin "$origin_url"
    fi
    if git remote get-url upstream >/dev/null 2>&1; then
      git remote set-url upstream "$upstream_url"
    else
      git remote add upstream "$upstream_url"
    fi
    git sparse-checkout init --cone
    git sparse-checkout set .agents .claude .github cloud config docs native resources scripts skills src tests
  ' "$origin_url" "$upstream_url"

  local tmp_boot
  tmp_boot="$(mktemp -d)"
  sync_git_via_bundle "$tmp_boot"
  rm -rf "$tmp_boot"

  cmd_sync --force-install
  echo "[PASS] Remote bootstrap complete on ${REMOTE_HOST}:${REMOTE_REPO_RAW}"
}

cmd_sync() {
  local force_install=0
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --force-install) force_install=1; shift ;;
      *) echo "[ERROR] Unknown sync flag: $1" >&2; exit 1 ;;
    esac
  done

  if ! run_remote_script '[[ -d "$REMOTE_REPO/.git" ]]'; then
    echo "[ERROR] Remote repository not initialized at ${REMOTE_HOST}:${REMOTE_REPO_RAW}." >&2
    echo "        Run './scripts/custom/remote-5090.sh bootstrap' first." >&2
    exit 1
  fi

  local tmp_sync
  tmp_sync="$(mktemp -d)"
  LOCAL_CLEANUP_PATHS+=("$tmp_sync")

  local pkg_ver
  pkg_ver="$(read_local_pkg_version)"
  local push_specs=("HEAD:refs/remotes/wsl/head")
  for ref in \
    "refs/remotes/origin/custom" \
    "refs/remotes/origin/main" \
    "refs/remotes/upstream/main" \
    "refs/heads/main" \
    "refs/tags/v${pkg_ver}"; do
    if git show-ref --verify --quiet "$ref"; then
      push_specs+=("${ref}:${ref}")
    fi
  done

  if ! GIT_SSH_COMMAND="ssh ${SSH_OPTS[*]}" git push --force -q "${REMOTE_HOST}:${REMOTE_SCP_PATH}" "${push_specs[@]}" 2>/dev/null; then
    sync_git_via_bundle "$tmp_sync"
  fi

  run_remote_script '
    cd "$REMOTE_REPO"
    git checkout -f -q -B _wsl_sync refs/remotes/wsl/head
    git reset --hard -q refs/remotes/wsl/head
    git clean -fd -q
  '

  # Overlay uncommitted tracked edits/deletions and untracked non-ignored source files.
  python3 -B - "$REPO_ROOT" "$tmp_sync/copy.list0" "$tmp_sync/del.list0" <<'PY'
import subprocess
import sys
from pathlib import Path

root = Path(sys.argv[1])
copy_out = Path(sys.argv[2])
del_out = Path(sys.argv[3])

SKIP_PREFIXES = (".git/", "node_modules/", "out/", ".tmp/", ".cache/")

raw = subprocess.check_output(
    ["git", "status", "--porcelain", "-z", "-uall", "--no-renames"],
    cwd=root,
)

to_copy: list[bytes] = []
to_del: list[bytes] = []
seen: set[str] = set()

for entry in raw.split(b"\0"):
    if len(entry) < 4:
        continue
    rel = entry[3:].decode("utf-8", errors="surrogateescape")
    if rel in seen or any(rel == p.rstrip("/") or rel.startswith(p) for p in SKIP_PREFIXES):
        continue
    seen.add(rel)
    full = root / rel
    if full.exists() or full.is_symlink():
        to_copy.append(rel.encode("utf-8", errors="surrogateescape"))
    else:
        to_del.append(rel.encode("utf-8", errors="surrogateescape"))

copy_out.write_bytes(b"\0".join(to_copy) + (b"\0" if to_copy else b""))
del_out.write_bytes(b"\0".join(to_del) + (b"\0" if to_del else b""))
PY

  if [[ -s "$tmp_sync/copy.list0" ]]; then
    rsync -az -e "ssh ${SSH_OPTS[*]}" \
      --files-from="$tmp_sync/copy.list0" --from0 \
      "$REPO_ROOT/" "${REMOTE_HOST}:${REMOTE_SCP_PATH}/"
  fi

  if [[ -s "$tmp_sync/del.list0" ]]; then
    rsync -az -e "ssh ${SSH_OPTS[*]}" \
      "$tmp_sync/del.list0" "${REMOTE_HOST}:${REMOTE_SCP_PATH}/.tmp/.wsl-del.list0"
    run_remote_script '
      cd "$REMOTE_REPO"
      xargs -0 rm -rf -- < .tmp/.wsl-del.list0
      rm -f .tmp/.wsl-del.list0
    '
  fi

  local deps_fp
  deps_fp="$(compute_deps_fingerprint)"
  run_remote_script '
    deps_fp="$1"
    force_install="$2"
    cd "$REMOTE_REPO"
    mkdir -p .tmp
    stamp_file=".tmp/.deps-fingerprint.sha256"
    prev_fp=""
    [[ -f "$stamp_file" ]] && prev_fp="$(cat "$stamp_file")"
    ensure_local_tool_links() {
      if [[ -f node_modules/bun/install.js ]] && ! ./node_modules/.bin/bun --version >/dev/null 2>&1; then
        (cd node_modules/bun && node install.js)
      fi
      if [[ -f node_modules/esbuild/install.js ]] && ! ./node_modules/.bin/esbuild --version >/dev/null 2>&1; then
        (cd node_modules/esbuild && node install.js)
      fi
      if [[ -f node_modules/@ast-grep/cli/postinstall.js ]] && ! ./node_modules/.bin/ast-grep --version >/dev/null 2>&1; then
        (cd node_modules/@ast-grep/cli && node postinstall.js)
      fi
    }
    if [[ "$force_install" == "1" || "$prev_fp" != "$deps_fp" || ! -d node_modules || ! -d src/packages/process-host/dist ]]; then
      echo "[INFO] Installing/updating pnpm workspace dependencies on remote host ..."
      pnpm install --frozen-lockfile --ignore-scripts
      ensure_local_tool_links
      pnpm run build:packages
      printf "%s\n" "$deps_fp" > "$stamp_file"
    else
      ensure_local_tool_links
      node config/scripts/workspace-package-build/build-workspace-packages.mjs
    fi
  ' "$deps_fp" "$force_install"
}

cmd_check() {
  local raw_tc=()
  local tc_targets=()
  local run_changed=0
  local changed_args=()

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --tc)
        raw_tc+=("$2")
        shift 2
        ;;
      --tc=*)
        raw_tc+=("${1#--tc=}")
        shift
        ;;
      --changed)
        run_changed=1
        shift
        ;;
      --base)
        run_changed=1
        changed_args+=("--base=$2")
        shift 2
        ;;
      --base=*|--force|--related|--maxWorkers=*|--max-workers=*|--timeout=*)
        run_changed=1
        changed_args+=("$1")
        shift
        ;;
      --)
        shift
        while [[ $# -gt 0 ]]; do
          changed_args+=("$1")
          shift
        done
        ;;
      *)
        echo "[ERROR] Unknown check argument: $1 (use --tc node|web|cli|all and/or --changed)" >&2
        exit 1
        ;;
    esac
  done

  add_tc_target() {
    local item="$1"
    local existing
    for existing in "${tc_targets[@]}"; do
      [[ "$existing" == "$item" ]] && return 0
    done
    tc_targets+=("$item")
  }

  local spec part
  for spec in "${raw_tc[@]}"; do
    local parts=()
    IFS=',' read -r -a parts <<<"$spec"
    for part in "${parts[@]}"; do
      [[ -z "$part" ]] && continue
      case "$part" in
        node|web|cli)
          add_tc_target "$part"
          ;;
        all)
          add_tc_target "node"
          add_tc_target "web"
          add_tc_target "cli"
          ;;
        *)
          echo "[ERROR] Invalid --tc target '$part' (expected node, web, cli, or all)" >&2
          exit 1
          ;;
      esac
    done
  done

  if [[ ${#tc_targets[@]} -eq 0 && "$run_changed" -eq 0 ]]; then
    run_changed=1
  fi

  cmd_sync

  local tc_cmds=""
  local tc_label=""
  if [[ ${#tc_targets[@]} -gt 0 ]]; then
    local t
    for t in "${tc_targets[@]}"; do
      if [[ -n "$tc_cmds" ]]; then
        tc_cmds+=" && pnpm tc:${t}"
        tc_label+=",${t}"
      else
        tc_cmds="pnpm tc:${t}"
        tc_label="${t}"
      fi
    done
  fi

  local changed_quoted=""
  if [[ ${#changed_args[@]} -gt 0 ]]; then
    changed_quoted="-- $(printf '%q ' "${changed_args[@]}")"
  fi

  run_remote_script "
    cd \"\$REMOTE_REPO\"
    if [[ -n $(printf '%q' "$tc_cmds") ]]; then
      echo \"[INFO] Running remote typecheck (${tc_label}) on ${REMOTE_HOST} ...\"
      $tc_cmds
    fi
    if [[ \"$run_changed\" -eq 1 ]]; then
      if [[ -z \"\${ORCA_CODE_QUALITY_BASE:-}\" ]] && ! git show-ref --verify --quiet refs/remotes/origin/main && git show-ref --verify --quiet refs/remotes/origin/custom; then
        export ORCA_CODE_QUALITY_BASE=origin/custom
      fi
      echo \"[INFO] Running remote pnpm check:changed on ${REMOTE_HOST} ...\"
      pnpm check:changed $changed_quoted
    fi
  "
}

cmd_test() {
  if [[ $# -eq 0 ]]; then
    echo "[ERROR] Specify one or more targeted test files/args (e.g. ./scripts/custom/remote-5090.sh test src/foo.test.ts)" >&2
    exit 1
  fi

  local test_args=("$@")
  local has_workers=0
  for arg in "${test_args[@]}"; do
    if [[ "$arg" == --maxWorkers* || "$arg" == --max-workers* ]]; then
      has_workers=1
      break
    fi
  done
  if [[ "$has_workers" -eq 0 ]]; then
    test_args+=("--maxWorkers=4")
  fi

  cmd_sync

  local quoted_args
  quoted_args="$(printf '%q ' "${test_args[@]}")"
  echo "[INFO] Running vitest on ${REMOTE_HOST}: pnpm test ${test_args[*]}"
  run_remote_script "
    cd \"\$REMOTE_REPO\"
    pnpm test $quoted_args
  "
}

cmd_package() {
  local skip_build=0
  local full_js=0
  local no_portable=0
  local portable_dir=""
  local stage_dir=""
  local base_cache_dir=""
  local official_installer=""
  local refresh_base=0
  local keep_installer=0
  local keep_base_versions=""
  local keep_old_packages=0

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --skip-build) skip_build=1; shift ;;
      --full-js) full_js=1; shift ;;
      --no-portable) no_portable=1; shift ;;
      --portable-dir) portable_dir="$2"; shift 2 ;;
      --stage-dir) stage_dir="$2"; shift 2 ;;
      --base-cache-dir) base_cache_dir="$2"; shift 2 ;;
      --official-installer) official_installer="$2"; shift 2 ;;
      --refresh-base) refresh_base=1; shift ;;
      --keep-installer) keep_installer=1; shift ;;
      --keep-base-versions) keep_base_versions="$2"; shift 2 ;;
      --keep-old-packages) keep_old_packages=1; shift ;;
      *)
        echo "[ERROR] Unsupported remote package option: $1" >&2
        exit 1
        ;;
    esac
  done

  if [[ "$no_portable" -eq 1 && -z "$stage_dir" ]]; then
    echo "[ERROR] --no-portable requires --stage-dir DIR." >&2
    exit 1
  fi

  local dest_dir=""
  if [[ "$no_portable" -eq 0 ]]; then
    if [[ -n "$portable_dir" ]]; then
      dest_dir="$portable_dir"
    elif [[ -d "/mnt/d/Orca/Updates" ]]; then
      dest_dir="/mnt/d/Orca/Updates"
    else
      dest_dir="$REPO_ROOT/.tmp/updates"
    fi
  fi

  cmd_sync

  local pkg_ver
  pkg_ver="$(read_local_pkg_version)"

  # Seed local official installer over LAN when remote cache misses, avoiding slow WAN downloads.
  local remote_installer_arg=""
  if [[ -n "$official_installer" ]]; then
    if [[ ! -f "$official_installer" ]]; then
      echo "[ERROR] --official-installer file not found: $official_installer" >&2
      exit 1
    fi
    echo "[INFO] Uploading explicit official installer to ${REMOTE_HOST} cache ..."
    run_remote_script 'mkdir -p "$HOME/.cache/orca-custom-win-base/downloads"'
    rsync -az -e "ssh ${SSH_OPTS[*]}" "$official_installer" \
      "${REMOTE_HOST}:.cache/orca-custom-win-base/downloads/orca-windows-setup-${pkg_ver}-explicit.exe"
    remote_installer_arg="\$HOME/.cache/orca-custom-win-base/downloads/orca-windows-setup-${pkg_ver}-explicit.exe"
    if [[ "$keep_installer" -eq 0 ]]; then
      REMOTE_CLEANUP_INSTALLERS+=("orca-windows-setup-${pkg_ver}-explicit.exe")
    fi
  elif [[ -z "$base_cache_dir" ]]; then
    local remote_has_base
    remote_has_base="$(run_remote_script '
      ver="$1"
      refresh="$2"
      if [[ "$refresh" != "1" && -f "$HOME/.cache/orca-custom-win-base/$ver/base-manifest.json" && -d "$HOME/.cache/orca-custom-win-base/$ver/app" ]]; then
        echo "cached"
      elif [[ -f "$HOME/.cache/orca-custom-win-base/downloads/orca-windows-setup-${ver}-x64.exe" ]]; then
        echo "downloaded"
      else
        echo "miss"
      fi
    ' "$pkg_ver" "$refresh_base")"

    if [[ "$remote_has_base" == "miss" ]]; then
      local local_cand=""
      local cand_dirs=("$HOME/.cache/orca-custom-win-base/downloads")
      [[ -n "$dest_dir" ]] && cand_dirs+=("$dest_dir")
      [[ -d "/mnt/d/Orca/Updates" ]] && cand_dirs+=("/mnt/d/Orca/Updates")
      for d in "${cand_dirs[@]}"; do
        for nm in "orca-windows-setup-${pkg_ver}-x64.exe" "orca-windows-setup-${pkg_ver}.exe"; do
          if [[ -f "$d/$nm" ]]; then
            local_cand="$d/$nm"
            break 2
          fi
        done
      done
      if [[ -n "$local_cand" ]]; then
        echo "[INFO] Seeding local official installer (${local_cand}) to ${REMOTE_HOST} over LAN ..."
        run_remote_script 'mkdir -p "$HOME/.cache/orca-custom-win-base/downloads"'
        rsync -az -e "ssh ${SSH_OPTS[*]}" "$local_cand" \
          "${REMOTE_HOST}:.cache/orca-custom-win-base/downloads/orca-windows-setup-${pkg_ver}-x64.exe"
        if [[ "$keep_installer" -eq 0 ]]; then
          REMOTE_CLEANUP_INSTALLERS+=("orca-windows-setup-${pkg_ver}-x64.exe")
        fi
      fi
    fi
  fi

  local run_id="pkg-$$-$(date +%s)"
  local remote_out_rel=".tmp/remote-win-out/${run_id}"
  REMOTE_CLEANUP_RELS+=("$remote_out_rel")

  local r_flags=("--local" "--portable-dir" "$remote_out_rel")
  [[ "$skip_build" -eq 1 ]] && r_flags+=("--skip-build")
  [[ "$full_js" -eq 1 ]] && r_flags+=("--full-js")
  [[ "$refresh_base" -eq 1 ]] && r_flags+=("--refresh-base")
  [[ "$keep_installer" -eq 1 ]] && r_flags+=("--keep-installer")
  [[ -n "$keep_base_versions" ]] && r_flags+=("--keep-base-versions" "$keep_base_versions")
  [[ -n "$base_cache_dir" ]] && r_flags+=("--base-cache-dir" "$base_cache_dir")

  local r_flags_quoted
  r_flags_quoted="$(printf '%q ' "${r_flags[@]}")"
  if [[ -n "$remote_installer_arg" ]]; then
    r_flags_quoted+="--official-installer \"$remote_installer_arg\" "
  fi

  echo "[INFO] Running Windows custom build & full packager on ${REMOTE_HOST} NVMe ..."
  run_remote_script "
    cd \"\$REMOTE_REPO\"
    if [[ -d .tmp/remote-win-out ]]; then
      find .tmp/remote-win-out -mindepth 1 -maxdepth 1 -type d -name 'pkg-*' -mmin +60 -exec rm -rf -- {} + 2>/dev/null || true
    fi
    rm -rf $(printf '%q' "$remote_out_rel")
    mkdir -p $(printf '%q' "$remote_out_rel")
    ./scripts/custom/build-win-patch.sh $r_flags_quoted
    cd $(printf '%q' "$remote_out_rel")
    sha256sum -c ./*.zip.sha256
  "

  local zip_name
  zip_name="$(run_remote_script '
    cd "$REMOTE_REPO/'"$remote_out_rel"'"
    ls -1 Orca-Windows-*.zip | head -n 1
  ')"
  if [[ -z "$zip_name" ]]; then
    echo "[ERROR] Remote build did not emit an Orca-Windows-*.zip artifact." >&2
    exit 1
  fi

  local pull_dir="$dest_dir"
  local temp_pull_dir=""
  if [[ -z "$pull_dir" ]]; then
    temp_pull_dir="$(mktemp -d)"
    LOCAL_CLEANUP_PATHS+=("$temp_pull_dir")
    pull_dir="$temp_pull_dir"
  else
    mkdir -p "$pull_dir"
  fi

  local part_zip="${pull_dir}/.${zip_name}.part-$$"
  local part_sha="${pull_dir}/.${zip_name}.sha256.part-$$"
  LOCAL_CLEANUP_PATHS+=("$part_zip" "$part_sha")
  rm -f "$part_zip" "$part_sha"

  echo "[INFO] Pulling ${zip_name} from ${REMOTE_HOST} -> ${pull_dir} ..."
  rsync -a -e "ssh ${SSH_OPTS[*]}" \
    "${REMOTE_HOST}:${REMOTE_SCP_PATH}/${remote_out_rel}/${zip_name}.sha256" "$part_sha"
  rsync -a -e "ssh ${SSH_OPTS[*]}" \
    "${REMOTE_HOST}:${REMOTE_SCP_PATH}/${remote_out_rel}/${zip_name}" "$part_zip"

  local expected_hash
  expected_hash="$(awk '{print $1; exit}' "$part_sha")"
  if [[ -z "$expected_hash" ]] || ! printf '%s  %s\n' "$expected_hash" "$part_zip" | sha256sum -c - >/dev/null; then
    rm -f "$part_zip" "$part_sha"
    [[ -n "$temp_pull_dir" ]] && rm -rf "$temp_pull_dir"
    echo "[ERROR] Local SHA-256 verification failed for pulled ${zip_name}!" >&2
    exit 1
  fi

  local final_zip="${pull_dir}/${zip_name}"
  local final_sha="${pull_dir}/${zip_name}.sha256"
  mv -f "$part_zip" "$final_zip"
  mv -f "$part_sha" "$final_sha"
  (cd "$pull_dir" && sha256sum -c "${zip_name}.sha256")

  if [[ -n "$stage_dir" ]]; then
    python3 -B - "$final_zip" "$stage_dir" <<'PY'
import shutil
import sys
import zipfile
from pathlib import Path

zip_path = Path(sys.argv[1]).resolve()
stage_dir = Path(sys.argv[2]).expanduser().resolve()
stage_dir.mkdir(parents=True, exist_ok=True)
for child in list(stage_dir.iterdir()):
    if child.is_dir() and not child.is_symlink():
        shutil.rmtree(child)
    else:
        child.unlink()
with zipfile.ZipFile(zip_path) as zf:
    zf.extractall(stage_dir)
print(f"[PASS] Extracted ready-to-run stage directory -> {stage_dir}")
PY
  fi

  if [[ -n "$temp_pull_dir" ]]; then
    rm -rf "$temp_pull_dir"
  else
    if [[ "$keep_old_packages" -eq 0 ]]; then
      local prune_args=(--prune-updates --dest-dir "$pull_dir" --current-zip "$final_zip")
      [[ -n "$stage_dir" ]] && prune_args+=(--stage-dir "$stage_dir")
      python3 -B "$REPO_ROOT/scripts/custom/portable_win_patch.py" "${prune_args[@]}"
    fi
    echo "[READY] Verified full Windows package pulled to: $(cd "$pull_dir" && pwd)/${zip_name}"
  fi
}

cmd_server_package() {
  local base_dir=""
  local out_dir="$HOME/.cache/orca-custom-server/packages"
  local smoke_flag=()
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --base-dir) base_dir="$2"; shift 2 ;;
      --out-dir) out_dir="$2"; shift 2 ;;
      --no-smoke) smoke_flag=(--no-smoke); shift ;;
      *)
        echo "[ERROR] Unsupported server-package option: $1" >&2
        exit 1
        ;;
    esac
  done
  if [[ -z "$base_dir" || ! -f "$base_dir/orca-server-linux-x64.tar.gz.sha256" ]]; then
    echo "[ERROR] server-package needs --base-dir holding the verified official tarball; run build-server-patch.sh." >&2
    exit 1
  fi

  cmd_sync

  local pkg_ver
  pkg_ver="$(read_local_pkg_version)"
  # Seed the verified official tarball over the LAN; the remote build checks it again.
  run_remote_script 'mkdir -p "$HOME/.cache/orca-custom-server-base/$1"' "$pkg_ver"
  rsync -a -e "ssh ${SSH_OPTS[*]}" "$base_dir/orca-server-linux-x64.tar.gz" "$base_dir/orca-server-linux-x64.tar.gz.sha256" \
    "${REMOTE_HOST}:.cache/orca-custom-server-base/${pkg_ver}/"

  local run_id="srv-$$-$(date +%s)"
  local remote_out_rel=".tmp/remote-server-out/${run_id}"
  REMOTE_CLEANUP_RELS+=("$remote_out_rel")

  echo "[INFO] Building and smoking the custom server package on ${REMOTE_HOST} ..."
  run_remote_script "
    cd \"\$REMOTE_REPO\"
    if [[ -d .tmp/remote-server-out ]]; then
      find .tmp/remote-server-out -mindepth 1 -maxdepth 1 -type d -name 'srv-*' -mmin +60 -exec rm -rf -- {} + 2>/dev/null || true
    fi
    rm -rf $(printf '%q' "$remote_out_rel")
    mkdir -p $(printf '%q' "$remote_out_rel")
    ./scripts/custom/build-server-patch.sh --local --out-dir $(printf '%q' "$remote_out_rel") ${smoke_flag[*]:-}
  "

  local name
  name="$(run_remote_script '
    cd "$REMOTE_REPO/'"$remote_out_rel"'"
    ls -1 orca-server-linux-x64-*-custom-*.tar.gz | head -n 1
  ')"
  if [[ -z "$name" ]]; then
    echo "[ERROR] Remote build did not emit an orca-server-linux-x64-*-custom-*.tar.gz package." >&2
    exit 1
  fi

  mkdir -p "$out_dir"
  local part_pkg="${out_dir}/.${name}.part-$$"
  local part_sha="${out_dir}/.${name}.sha256.part-$$"
  LOCAL_CLEANUP_PATHS+=("$part_pkg" "$part_sha")
  echo "[INFO] Pulling ${name} from ${REMOTE_HOST} -> ${out_dir} ..."
  rsync -a -e "ssh ${SSH_OPTS[*]}" "${REMOTE_HOST}:${REMOTE_SCP_PATH}/${remote_out_rel}/${name}.sha256" "$part_sha"
  rsync -a -e "ssh ${SSH_OPTS[*]}" "${REMOTE_HOST}:${REMOTE_SCP_PATH}/${remote_out_rel}/${name}" "$part_pkg"
  local expected_hash
  expected_hash="$(awk '{print $1; exit}' "$part_sha")"
  if [[ -z "$expected_hash" ]] || ! printf '%s  %s\n' "$expected_hash" "$part_pkg" | sha256sum -c - >/dev/null; then
    echo "[ERROR] Local SHA-256 verification failed for pulled ${name}!" >&2
    exit 1
  fi
  mv -f "$part_pkg" "${out_dir}/${name}"
  mv -f "$part_sha" "${out_dir}/${name}.sha256"
  (cd "$out_dir" && sha256sum -c "${name}.sha256")

  # Keep the three newest packages; installed trees live under ~/.local/share/orca-server.
  local old
  while IFS= read -r old; do
    rm -f -- "$old" "$old.sha256"
  done < <(ls -1t "$out_dir"/orca-server-linux-x64-*-custom-*.tar.gz 2>/dev/null | tail -n +4)
  echo "[READY] Verified custom server package pulled to: ${out_dir}/${name}"
  echo "        Install it with: ./scripts/custom/deploy-server.sh install $(printf '%q' "$(cd "$out_dir" && pwd)/${name}")"
}

cmd_clean() {
  local keep_base_versions=""
  local clean_local_cache=0
  local clean_local_tmp=0
  local stale_age=3600

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --keep-base-versions) keep_base_versions="$2"; shift 2 ;;
      --local-cache) clean_local_cache=1; shift ;;
      --local-tmp) clean_local_tmp=1; shift ;;
      --force) stale_age=0; shift ;;
      *)
        echo "[ERROR] Unknown clean option: $1 (use --keep-base-versions N, --local-cache, --local-tmp, --force)" >&2
        exit 1
        ;;
    esac
  done

  local pkg_ver
  pkg_ver="$(read_local_pkg_version)"
  local remote_prune_args=(--prune-only --version "$pkg_ver" --stale-age "$stale_age")
  [[ -n "$keep_base_versions" ]] && remote_prune_args+=(--keep-base-versions "$keep_base_versions")
  local remote_prune_quoted
  remote_prune_quoted="$(printf '%q ' "${remote_prune_args[@]}")"
  local remote_mmin=""
  [[ "$stale_age" -gt 0 ]] && remote_mmin="-mmin +$((stale_age / 60))"

  echo "[INFO] Cleaning stale build artifacts on ${REMOTE_HOST} ..."
  run_remote_script "
    cd \"\$REMOTE_REPO\"
    if [[ -d .tmp/remote-win-out ]]; then
      find .tmp/remote-win-out -mindepth 1 -maxdepth 1 -type d -name 'pkg-*' $remote_mmin -exec rm -rf -- {} + 2>/dev/null || true
    fi
    rm -f .tmp/sync.bundle .tmp/.wsl-del.list0
    rm -rf \"\$HOME/.cache/orca-bootstrap\"
  "
  ssh "${SSH_OPTS[@]}" "$REMOTE_HOST" "python3 -B - $remote_prune_quoted" \
    < "$REPO_ROOT/scripts/custom/official_win_base.py"

  if [[ -d "/mnt/d/Orca/Updates" ]]; then
    python3 -B - "/mnt/d/Orca/Updates" "$stale_age" <<'PY'
import sys
from pathlib import Path
sys.path.insert(0, str(Path("scripts/custom").resolve()))
from portable_win_patch import sweep_stale_partial_files
sweep_stale_partial_files(Path(sys.argv[1]), max_age_seconds=int(sys.argv[2]))
PY
  fi

  if [[ "$clean_local_tmp" -eq 1 && -d "$REPO_ROOT/.tmp" ]]; then
    rm -rf "$REPO_ROOT/.tmp"
    echo "[CLEAN] Removed local $REPO_ROOT/.tmp"
  elif [[ -d "$REPO_ROOT/.tmp/updates" ]]; then
    rm -rf "$REPO_ROOT/.tmp/updates"
    echo "[CLEAN] Removed local $REPO_ROOT/.tmp/updates"
  fi

  if [[ "$clean_local_cache" -eq 1 ]]; then
    if [[ -d "$HOME/.cache/orca-custom-win-base" ]]; then
      rm -rf "$HOME/.cache/orca-custom-win-base"
      echo "[CLEAN] Removed local $HOME/.cache/orca-custom-win-base"
    fi
    if [[ -d "$REPO_ROOT/out" ]]; then
      rm -rf "$REPO_ROOT/out"
      echo "[CLEAN] Removed local $REPO_ROOT/out"
    fi
  elif [[ -d "$HOME/.cache/orca-custom-win-base" ]]; then
    local local_prune_args=(--prune-only --version "$pkg_ver" --stale-age "$stale_age")
    [[ -n "$keep_base_versions" ]] && local_prune_args+=(--keep-base-versions "$keep_base_versions")
    python3 -B "$REPO_ROOT/scripts/custom/official_win_base.py" "${local_prune_args[@]}"
  fi
}

cmd_exec() {
  if [[ $# -eq 0 ]]; then
    echo "[ERROR] Specify a command to run on ${REMOTE_HOST} (e.g. ./scripts/custom/remote-5090.sh exec pnpm tc:web)" >&2
    exit 1
  fi

  cmd_sync

  if [[ $# -eq 1 ]]; then
    run_remote_script '
      cd "$REMOTE_REPO"
      eval "$1"
    ' "$1"
  else
    local quoted_cmd
    quoted_cmd="$(printf '%q ' "$@")"
    run_remote_script "
      cd \"\$REMOTE_REPO\"
      $quoted_cmd
    "
  fi
}

cmd_status() {
  local status_script
  status_script="$(cat <<'EOF'
echo "=== Remote Host Status ==="
echo "Host:      $(hostname) ($(uname -sr))"
echo "CPU:       $(nproc) logical cores"
LC_ALL=C free -h | awk '/^Mem:/ {printf "Memory:    %s total, %s used, %s available\n", $2, $3, $7}'
LC_ALL=C df -h "$HOME" | awk 'NR==2 {printf "Disk (~):  %s total, %s used, %s avail (%s)\n", $2, $3, $4, $5}'
echo "Node/pnpm: $(command -v node >/dev/null 2>&1 && node -v || echo missing) / $(command -v pnpm >/dev/null 2>&1 && pnpm -v 2>/dev/null | tail -n 1 || echo missing)"
echo "Bun/Py3:   $(command -v bun >/dev/null 2>&1 && bun -v || echo missing) / $(python3 --version 2>&1 || echo missing)"
echo "7-Zip:     $(command -v 7z >/dev/null 2>&1 && echo "7z ($(command -v 7z))" || (command -v 7zz >/dev/null 2>&1 && echo "7zz ($(command -v 7zz))" || echo missing))"
if [[ -d "$REMOTE_REPO/.git" ]]; then
  cd "$REMOTE_REPO"
  dirty=""
  [[ -n "$(git status --porcelain 2>/dev/null)" ]] && dirty=" (dirty)"
  echo "Repo HEAD: $(git rev-parse --short=10 HEAD 2>/dev/null || echo none)${dirty}  [$REMOTE_REPO]"
else
  echo "Repo HEAD: not initialized [$REMOTE_REPO]"
fi
cache_root="$HOME/.cache/orca-custom-win-base"
if [[ -d "$cache_root" ]]; then
  echo "Win Cache: $cache_root"
  for mf in "$cache_root"/*/base-manifest.json; do
    [[ -f "$mf" ]] || continue
    vdir="$(dirname "$mf")"
    sz="$(du -sh "$vdir" 2>/dev/null | awk '{print $1}')"
    python3 -B -c 'import json, sys; m=json.load(open(sys.argv[1])); v=m["version"]; fc=m["fileCount"]; ah=m["officialAsarSha256"][:12]; print(f"  - v{v}: {fc:,} files ({sys.argv[2]}), asar={ah}")' "$mf" "$sz"
  done
else
  echo "Win Cache: empty ($cache_root)"
fi
EOF
)"
  run_remote_script "$status_script"
}

case "$SUBCOMMAND" in
  bootstrap) cmd_bootstrap "$@" ;;
  sync) cmd_sync "$@" ;;
  check) cmd_check "$@" ;;
  test) cmd_test "$@" ;;
  package) cmd_package "$@" ;;
  server-package) cmd_server_package "$@" ;;
  clean) cmd_clean "$@" ;;
  exec) cmd_exec "$@" ;;
  status) cmd_status "$@" ;;
  *)
    echo "[ERROR] Unknown subcommand: $SUBCOMMAND" >&2
    sed -n '2,22p' "$0" >&2
    exit 1
    ;;
esac
