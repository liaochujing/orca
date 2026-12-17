#!/usr/bin/env bash
# Install, roll back or inspect the custom WSL Orca server run by the systemd user unit
# `orca-serve.service` (ExecStart runs current/orcad/orcad-server.js directly).
#
# Usage:
#   ./scripts/custom/deploy-server.sh status
#   ./scripts/custom/deploy-server.sh install [PACKAGE.tar.gz]   # default: newest custom package
#   ./scripts/custom/deploy-server.sh rollback [DIR]             # default: what the last install replaced
#
# Terminals live in the PTY daemon and orca-terminal-host, which a service restart leaves running
# (KillMode=process). install/rollback swap whole directories under ~/.local/share/orca-server,
# restart the unit, wait for `orca-ide status` to report the expected version, and check the
# terminal holders are the same processes afterwards. When the new server does not come up,
# install puts the previous directory back by itself.
#
# Environment overrides:
#   ORCA_SERVER_ROOT       (default ~/.local/share/orca-server)
#   ORCA_SERVER_UNIT       (default orca-serve.service)
#   ORCA_SERVER_PACKAGES   (default ~/.cache/orca-custom-server/packages)
#   ORCA_SERVER_USER_DATA  (default ~/.orca)
#   ORCA_SERVER_KEEP_PREV  previous directories to keep (default 3)

set -euo pipefail

SERVER_ROOT="${ORCA_SERVER_ROOT:-$HOME/.local/share/orca-server}"
UNIT="${ORCA_SERVER_UNIT:-orca-serve.service}"
PACKAGES="${ORCA_SERVER_PACKAGES:-$HOME/.cache/orca-custom-server/packages}"
USER_DATA="${ORCA_SERVER_USER_DATA:-$HOME/.orca}"
KEEP_PREV="${ORCA_SERVER_KEEP_PREV:-3}"
CURRENT="$SERVER_ROOT/current"
HISTORY="$SERVER_ROOT/deploy-history.log"
READY_TIMEOUT=120

die() {
  echo "[ERROR] $*" >&2
  exit 1
}

# `<orca version>` for an official tree, `<orca version>-custom-<commit12>` for ours.
label_of() {
  python3 -I - "$1" <<'PY'
import json, re, sys
from pathlib import Path
root = Path(sys.argv[1])
match = re.search(r"^orca (\S+)$", (root / "VERSION").read_text(), re.M)
version = match.group(1) if match else "unknown"
custom = root / "CUSTOM-BUILD"
if custom.exists():
    data = json.loads(custom.read_text())
    print(f"{version}-custom-{data['commit'][:12]}{'-dirty' if data.get('dirty') else ''}")
else:
    print(version)
PY
}

app_version_of() {
  sed -n 's/^orca \(.*\)$/\1/p' "$1/VERSION" | head -n 1
}

# The unit must run orcad-server.js under current/ directly: launched through `orca serve` the
# server turns on its own updater, which would replace this build with the official one.
NODE_REL=""
check_unit() {
  local exec_line
  exec_line="$(systemctl --user cat "$UNIT" 2>/dev/null | sed -n 's/^ExecStart=//p' | tail -n 1)"
  [[ -n "$exec_line" ]] || die "Cannot read ExecStart of $UNIT"
  local node_path server_path
  read -r node_path server_path _ <<<"$exec_line"
  [[ "$server_path" == "$CURRENT/orcad/orcad-server.js" ]] \
    || die "$UNIT ExecStart must run $CURRENT/orcad/orcad-server.js directly, found: $exec_line"
  [[ "$node_path" == "$CURRENT/"* ]] || die "$UNIT must start the Node bundled under $CURRENT, found $node_path"
  NODE_REL="${node_path#"$CURRENT/"}"
}

# JSON fields from `orca-ide status --json`; empty when the server does not answer.
server_status() {
  local cli="$CURRENT/bin/orca-ide"
  [[ -x "$cli" ]] || return 0
  (cd "$HOME" && timeout 20 "$cli" status --json 2>/dev/null || true) | python3 -I -c '
import json, sys
try:
    result = json.load(sys.stdin)["result"]
except Exception:
    sys.exit(0)
runtime = result.get("runtime") or {}
support = runtime.get("remoteUpdateSupport") or {}
print(runtime.get("state", ""), runtime.get("appVersion", ""), support.get("installMode", ""),
      str(support.get("automatic", "")).lower(), (result.get("app") or {}).get("pid", ""))
'
}

wait_ready() {
  local expected="$1"
  local deadline=$((SECONDS + READY_TIMEOUT))
  local state version
  while ((SECONDS < deadline)); do
    read -r state version _ <<<"$(server_status)" || true
    if [[ "${state:-}" == "ready" && "${version:-}" == "$expected" ]]; then
      return 0
    fi
    sleep 2
  done
  return 1
}

# One line per live terminal holder (PTY daemon / orca-terminal-host): pid, start time, children.
terminal_holders() {
  local pid_file pid
  for pid_file in "$USER_DATA"/daemon/*.pid; do
    [[ -f "$pid_file" ]] || continue
    # Pid files are JSON records ({"pid": ..., ...}); older ones held the bare number.
    pid="$(python3 -I -c '
import json, sys
raw = open(sys.argv[1]).read().strip()
try:
    value = json.loads(raw)
    print(value["pid"] if isinstance(value, dict) else int(value))
except Exception:
    pass
' "$pid_file" 2>/dev/null)"
    [[ "$pid" =~ ^[0-9]+$ && -r "/proc/$pid/stat" ]] || continue
    printf '%s pid=%s start=%s children=%s\n' "$(basename "$pid_file" .pid)" "$pid" \
      "$(awk '{print $22}' "/proc/$pid/stat")" "$(ps --ppid "$pid" --no-headers | wc -l)"
  done | sort
}

compare_holders() {
  local before="$1" after="$2"
  echo "[INFO] Terminal holders after restart:"
  printf '%s\n' "$after" | sed 's/^/         /'
  if [[ "$(printf '%s\n' "$before" | sed 's/ children=.*//')" != "$(printf '%s\n' "$after" | sed 's/ children=.*//')" ]]; then
    echo "[WARN] The terminal holder processes changed; terminals may have been lost. Before:" >&2
    printf '%s\n' "$before" | sed 's/^/         /' >&2
    return 1
  fi
  [[ "$before" == "$after" ]] || echo "[WARN] Terminal counts changed during the restart (closed or opened meanwhile?)."
  return 0
}

record() {
  printf '%s %s\n' "$(date -Is)" "$*" >>"$HISTORY"
}

# Moves current aside as prev-<label> and puts $1 in its place; prints the prev directory.
swap_in() {
  local incoming="$1"
  local prev
  prev="$SERVER_ROOT/prev-$(label_of "$CURRENT")"
  [[ -e "$prev" ]] && prev="$prev-$(date +%Y%m%d%H%M%S)"
  mv "$CURRENT" "$prev"
  if ! mv "$incoming" "$CURRENT"; then
    mv "$prev" "$CURRENT"
    die "Could not move $incoming into place; restored the previous server directory"
  fi
  printf '%s\n' "$prev"
}

restart_unit() {
  echo "[INFO] Restarting $UNIT (clients reconnect by themselves) ..."
  systemctl --user restart "$UNIT"
}

prune_prev() {
  local keep="$1"
  [[ "$KEEP_PREV" =~ ^[0-9]+$ && "$KEEP_PREV" -gt 0 ]] || return 0
  local dir n=0
  while IFS= read -r dir; do
    n=$((n + 1))
    if ((n > KEEP_PREV)) && [[ "$dir" != "$keep" ]]; then
      echo "[INFO] Removing old server directory $(basename "$dir")"
      rm -rf -- "$dir"
    fi
  done < <(find "$SERVER_ROOT" -mindepth 1 -maxdepth 1 -type d -name 'prev-*' -printf '%C@ %p\n' | sort -rn | cut -d' ' -f2-)
}

# The tree's own pinned Node, relative to the tree (runtimes/node-<sha256>/bin/node).
tree_node() {
  local found
  found="$(cd "$1" && find runtimes -mindepth 3 -maxdepth 3 -path 'runtimes/node-*/bin/node' -type f -perm -u+x 2>/dev/null)"
  [[ -n "$found" && "$(printf '%s\n' "$found" | wc -l)" -eq 1 ]] || die "$1 should hold exactly one runtimes/node-*/bin/node"
  printf '%s\n' "$found"
}

verify_tree() {
  local dir="$1" node
  [[ -f "$dir/VERSION" && -f "$dir/orcad/orcad-server.js" && -x "$dir/bin/orca-ide" ]] \
    || die "$dir is not a complete Orca server tree"
  node="$(tree_node "$dir")"
  [[ -n "$node" ]] || die "$dir has no usable runtimes/node-*/bin/node"
  "$dir/$node" "$dir/orcad/orcad-server.js" --orcad-smoke-load-check >/dev/null 2>&1 \
    || die "$dir/orcad/orcad-server.js fails its load check"
}

# Upstream bumps the pinned Node now and then, which renames runtimes/node-<sha256>; point the
# unit at the runtime of whatever tree is current before restarting.
align_unit_runtime() {
  local wanted unit_file
  wanted="$(tree_node "$CURRENT")"
  [[ -n "$wanted" ]] || die "$CURRENT has no usable runtimes/node-*/bin/node"
  [[ "$wanted" == "$NODE_REL" ]] && return 0
  unit_file="$(systemctl --user show -p FragmentPath --value "$UNIT")"
  [[ -f "$unit_file" ]] || die "Cannot find the file of $UNIT to update its Node path"
  cp -p "$unit_file" "$unit_file.bak-$(date +%Y%m%d%H%M%S)"
  sed -i "s#$CURRENT/$NODE_REL #$CURRENT/$wanted #" "$unit_file"
  systemctl --user daemon-reload
  echo "[INFO] $UNIT now starts $CURRENT/$wanted (was $NODE_REL; old unit kept beside it)"
  NODE_REL="$wanted"
}

# Swaps $1 in, restarts and checks; on failure puts the previous directory back when $2 is "auto".
switch_to() {
  local incoming="$1" rollback_on_failure="$2" action="$3"
  local expected old_label new_label before after prev
  expected="$(app_version_of "$incoming")"
  old_label="$(label_of "$CURRENT")"
  new_label="$(label_of "$incoming")"
  before="$(terminal_holders)"
  echo "[INFO] Terminal holders before restart:"
  printf '%s\n' "$before" | sed 's/^/         /'

  prev="$(swap_in "$incoming")"
  align_unit_runtime
  restart_unit
  if ! wait_ready "$expected"; then
    echo "[ERROR] $new_label did not report ready as $expected within ${READY_TIMEOUT}s." >&2
    journalctl --user -u "$UNIT" -n 30 --no-pager >&2 || true
    if [[ "$rollback_on_failure" == "auto" ]]; then
      local failed="$SERVER_ROOT/failed-$new_label-$(date +%Y%m%d%H%M%S)"
      mv "$CURRENT" "$failed"
      mv "$prev" "$CURRENT"
      align_unit_runtime
      restart_unit
      if wait_ready "$(app_version_of "$CURRENT")"; then
        echo "[INFO] Put $old_label back; the failed tree is kept at $failed" >&2
      else
        echo "[ERROR] $old_label did not come back either; check 'journalctl --user -u $UNIT'" >&2
      fi
      record "$action-failed $old_label -> $new_label (restored $old_label, failed tree $(basename "$failed"))"
    fi
    exit 1
  fi
  after="$(terminal_holders)"
  local holders_ok=0
  compare_holders "$before" "$after" || holders_ok=1

  local state version mode automatic
  read -r state version mode automatic _ <<<"$(server_status)"
  echo "[PASS] $UNIT ready: appVersion=$version installMode=$mode automatic=$automatic"
  if [[ "$automatic" == "true" ]]; then
    echo "[WARN] The server reports automatic updates; it may replace this build. Check $UNIT." >&2
  fi
  record "$action $old_label -> $new_label (prev $(basename "$prev"))"
  prune_prev "$prev"
  echo "[READY] $new_label is live; previous tree kept at $prev"
  return "$holders_ok"
}

cmd_install() {
  local package="${1:-}"
  if [[ -z "$package" ]]; then
    package="$(ls -1t "$PACKAGES"/orca-server-linux-x64-*-custom-*.tar.gz 2>/dev/null | head -n 1 || true)"
    [[ -n "$package" ]] || die "No custom server package in $PACKAGES; run ./scripts/custom/build-server-patch.sh"
  fi
  [[ -f "$package" && -f "$package.sha256" ]] || die "$package or its .sha256 is missing"
  (cd "$(dirname "$package")" && sha256sum -c --quiet "$(basename "$package").sha256") \
    || die "$package does not match its .sha256"
  check_unit

  local staging="$SERVER_ROOT/.staging-$$"
  rm -rf -- "$staging"
  mkdir -p "$staging"
  trap 'rm -rf -- "$staging"' EXIT
  tar -xzf "$package" -C "$staging" --strip-components=1
  [[ -f "$staging/CUSTOM-BUILD" ]] || die "$package is not a custom build (no CUSTOM-BUILD)"
  verify_tree "$staging"
  echo "[INFO] Installing $(label_of "$staging") over $(label_of "$CURRENT") from $(basename "$package")"
  switch_to "$staging" auto install
}

cmd_rollback() {
  local target="${1:-}"
  if [[ -z "$target" ]]; then
    target="$(sed -n 's/.*(prev \(prev-[^)]*\)).*/\1/p' "$HISTORY" 2>/dev/null | tail -n 1)"
    [[ -n "$target" ]] || die "No install recorded in $HISTORY; pass the directory to roll back to"
    target="$SERVER_ROOT/$target"
  fi
  [[ -d "$target" ]] || die "$target does not exist"
  check_unit
  verify_tree "$target"
  echo "[INFO] Rolling back from $(label_of "$CURRENT") to $(label_of "$target")"
  switch_to "$target" manual rollback
}

cmd_status() {
  echo "Server tree : $CURRENT ($(label_of "$CURRENT"))"
  sed 's/^/              /' "$CURRENT/VERSION"
  if [[ -f "$CURRENT/CUSTOM-BUILD" ]]; then
    python3 -I -c '
import json, sys
data = json.load(open(sys.argv[1]))
print(f"Custom build: {data[\"commit\"][:12]} {data.get(\"subject\", \"\")}")
print(f"              built {data.get(\"builtAt\", \"?\")} on official {data[\"base\"][\"orcad\"]}")
' "$CURRENT/CUSTOM-BUILD"
  fi
  echo "Unit        : $UNIT $(systemctl --user is-active "$UNIT" 2>/dev/null || true)"
  local state version mode automatic pid
  read -r state version mode automatic pid <<<"$(server_status)" || true
  echo "Runtime     : state=${state:-?} appVersion=${version:-?} pid=${pid:-?}"
  echo "Updates     : installMode=${mode:-?} automatic=${automatic:-?}"
  echo "Holders     :"
  terminal_holders | sed 's/^/              /'
  echo "Kept trees  :"
  find "$SERVER_ROOT" -mindepth 1 -maxdepth 1 -type d \( -name 'prev-*' -o -name 'failed-*' \) -printf '              %f\n' | sort
  if [[ -f "$HISTORY" ]]; then
    echo "History     :"
    tail -n 5 "$HISTORY" | sed 's/^/              /'
  fi
}

case "${1:-status}" in
  status) cmd_status ;;
  install) shift; cmd_install "$@" ;;
  rollback) shift; cmd_rollback "$@" ;;
  -h|--help) sed -n '2,22p' "$0" ;;
  *) die "Unknown subcommand: $1 (status | install [PACKAGE] | rollback [DIR])" ;;
esac
