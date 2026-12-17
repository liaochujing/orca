#!/usr/bin/env bash
# Install, roll back or inspect the custom WSL Orca server run by the systemd user unit
# `orca-serve.service` (ExecStart runs current/orcad/orcad-server.js directly).
#
# Usage:
#   ./scripts/custom/deploy-server.sh status
#   ./scripts/custom/deploy-server.sh install [--force] [--allow-downgrade] [PACKAGE.tar.gz]
#       default PACKAGE: newest custom package; --force reinstalls identical server code
#   ./scripts/custom/deploy-server.sh rollback [--allow-downgrade] [DIR]
#       undoes the last switch (install or rollback); DIR picks another kept prev-*/failed-* tree
#
# Terminals live in the PTY daemon and orca-terminal-host, which a service restart leaves running
# (KillMode=process). A switch asks the running server for its terminal census (refusing when it
# holds terminals itself, and closing terminal admission until the restart), moves current aside as
# prev-<label>, moves the new tree in, restarts the unit, waits until the unit's own process reports
# ready with the expected version, and counts the terminals again. Any failure or interrupt after
# the move puts the previous tree (and unit file) back and restarts it.
#
# Environment overrides:
#   ORCA_SERVER_ROOT       (default ~/.local/share/orca-server)
#   ORCA_SERVER_UNIT       (default orca-serve.service)
#   ORCA_SERVER_PACKAGES   (default ~/.cache/orca-custom-server/packages)
#   ORCA_SERVER_USER_DATA  (default: where the unit's orcad keeps its data, see server_user_data)
#   ORCA_SERVER_KEEP_PREV  previous trees to keep (default 3)
#   ORCA_SERVER_READY_TIMEOUT  seconds to wait for ready (default 120)

set -euo pipefail

SERVER_ROOT="${ORCA_SERVER_ROOT:-$HOME/.local/share/orca-server}"
UNIT="${ORCA_SERVER_UNIT:-orca-serve.service}"
PACKAGES="${ORCA_SERVER_PACKAGES:-$HOME/.cache/orca-custom-server/packages}"
KEEP_PREV="${ORCA_SERVER_KEEP_PREV:-3}"
CURRENT="$SERVER_ROOT/current"
HISTORY="$SERVER_ROOT/deploy-history.log"
ROLLBACK_TARGET_FILE="$SERVER_ROOT/rollback-target"
READY_TIMEOUT="${ORCA_SERVER_READY_TIMEOUT:-120}"

die() {
  echo "[ERROR] $*" >&2
  exit 1
}

# orcad's own rule (src/main/orcad/host-runtime/orcad-app-paths.ts): ORCA_USER_DATA, else
# $XDG_DATA_HOME/Orca, else ~/.orca, read from the unit's environment. ORCA_USER_DATA_PATH is the
# CLI's variable and orcad ignores it.
server_user_data() {
  systemctl --user show -p Environment --value "$UNIT" 2>/dev/null | python3 -I -c '
import os, shlex, sys
env = dict(item.split("=", 1) for item in shlex.split(sys.stdin.read()) if "=" in item)
if env.get("ORCA_USER_DATA"):
    print(env["ORCA_USER_DATA"])
elif env.get("XDG_DATA_HOME"):
    print(os.path.join(env["XDG_DATA_HOME"], "Orca"))
else:
    print(os.path.expanduser("~/.orca"))
'
}
USER_DATA="${ORCA_SERVER_USER_DATA:-$(server_user_data)}"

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

# -1, 0 or 1 comparing two x.y.z versions.
version_cmp() {
  python3 -I -c '
import sys
key = lambda v: tuple(int(p) if p.isdigit() else 0 for p in v.split("."))
a, b = key(sys.argv[1]), key(sys.argv[2])
print((a > b) - (a < b))
' "$1" "$2"
}

# Same server code: identical replaced-file digests on the same official base.
same_server_code() {
  python3 -I - "$1/CUSTOM-BUILD" "$2/CUSTOM-BUILD" <<'PY'
import json, sys
from pathlib import Path
try:
    a, b = (json.loads(Path(p).read_text()) for p in sys.argv[1:3])
except Exception:
    sys.exit(1)
same = a.get("base", {}).get("sha256") == b.get("base", {}).get("sha256") and a.get("replaced") == b.get("replaced")
sys.exit(0 if same else 1)
PY
}

# A path no file or link occupies yet: $1, or $1-<time>-<pid> when $1 is taken.
fresh_path() {
  if [[ -e "$1" || -L "$1" ]]; then
    printf '%s-%s-%s\n' "$1" "$(date +%Y%m%d%H%M%S)" "$$"
  else
    printf '%s\n' "$1"
  fi
}

move_dir() {
  if [[ -e "$2" || -L "$2" ]]; then
    echo "[ERROR] $2 already exists" >&2
    return 1
  fi
  mv -T -- "$1" "$2"
}

# The unit must run orcad-server.js under current/ directly: launched through `orca serve` the
# server turns on its own updater, which would replace this build with the official one.
NODE_REL=""
UNIT_FILE=""
check_unit() {
  UNIT_FILE="$(systemctl --user show -p FragmentPath --value "$UNIT")"
  [[ -f "$UNIT_FILE" ]] || die "Cannot find the unit file of $UNIT"
  local dropin
  for dropin in $(systemctl --user show -p DropInPaths --value "$UNIT"); do
    ! grep -Eq '^[[:space:]]*ExecStart[[:space:]]*=' "$dropin" \
      || die "$dropin overrides ExecStart; keep ExecStart in $UNIT_FILE only"
  done
  local exec_lines
  exec_lines="$(grep -E '^[[:space:]]*ExecStart[[:space:]]*=' "$UNIT_FILE" || true)"
  [[ -n "$exec_lines" && "$(printf '%s\n' "$exec_lines" | wc -l)" -eq 1 && "$exec_lines" == ExecStart=* ]] \
    || die "$UNIT_FILE should have exactly one plain ExecStart= line"
  local node_path server_path
  read -r node_path server_path _ <<<"${exec_lines#ExecStart=}"
  [[ "$server_path" == "$CURRENT/orcad/orcad-server.js" ]] \
    || die "$UNIT must run $CURRENT/orcad/orcad-server.js directly, found: $exec_lines"
  [[ "$node_path" == "$CURRENT/runtimes/"* ]] || die "$UNIT must start the Node bundled under $CURRENT, found $node_path"
  NODE_REL="${node_path#"$CURRENT/"}"
}

# The tree's own pinned Node, relative to the tree (runtimes/node-<sha256>/bin/node).
tree_node() {
  local found
  found="$(cd "$1" && find runtimes -mindepth 3 -maxdepth 3 -path 'runtimes/node-*/bin/node' -type f -perm -u+x 2>/dev/null || true)"
  [[ -n "$found" && "$(printf '%s\n' "$found" | wc -l)" -eq 1 ]] && printf '%s\n' "$found"
}

# Upstream bumps the pinned Node now and then, which renames runtimes/node-<sha256>; point the
# unit at the runtime of the tree now in current/. Sets UNIT_BACKUP when it edits the unit.
UNIT_BACKUP=""
align_unit_runtime() {
  local wanted
  if ! wanted="$(tree_node "$CURRENT")"; then
    echo "[ERROR] $CURRENT has no single runtimes/node-*/bin/node" >&2
    return 1
  fi
  [[ "$wanted" == "$NODE_REL" ]] && return 0
  UNIT_BACKUP="$(fresh_path "$UNIT_FILE.bak-$(date +%Y%m%d%H%M%S)")"
  cp -p -- "$UNIT_FILE" "$UNIT_BACKUP" || return 1
  python3 -I - "$UNIT_FILE" "$CURRENT/$NODE_REL" "$CURRENT/$wanted" <<'PY' || return 1
import os, sys
path, old, new = sys.argv[1:4]
lines = open(path).read().split("\n")
hits = [i for i, line in enumerate(lines) if line.startswith("ExecStart=" + old + " ")]
if len(hits) != 1:
    sys.exit(f"expected one ExecStart starting with {old}, found {len(hits)}")
lines[hits[0]] = "ExecStart=" + new + lines[hits[0]][len("ExecStart=" + old):]
tmp = path + ".tmp"
with open(tmp, "w") as handle:
    handle.write("\n".join(lines))
os.chmod(tmp, os.stat(path).st_mode)
os.replace(tmp, path)
PY
  systemctl --user daemon-reload || return 1
  echo "[INFO] $UNIT now starts $CURRENT/$wanted (was $NODE_REL; old unit kept at $UNIT_BACKUP)"
  NODE_REL="$wanted"
}

restore_unit() {
  [[ -n "$UNIT_BACKUP" ]] || return 0
  cp -p -- "$UNIT_BACKUP" "$UNIT_FILE" && systemctl --user daemon-reload && check_unit
}

main_pid() {
  systemctl --user show -p MainPID --value "$UNIT" 2>/dev/null || true
}

# "state appVersion installMode automatic pid" from the CLI of current/, asked in a clean
# environment so it reaches this machine's server under USER_DATA and nothing else.
server_status() {
  local cli="$CURRENT/bin/orca-ide"
  [[ -x "$cli" ]] || return 0
  (cd "$HOME" && env -i HOME="$HOME" PATH=/usr/local/bin:/usr/bin:/bin ORCA_USER_DATA_PATH="$USER_DATA" \
    timeout 20 "$cli" status --json --environment local 2>/dev/null || true) | python3 -I -c '
import json, sys
try:
    result = json.load(sys.stdin)["result"]
except Exception:
    sys.exit(0)
runtime = result.get("runtime") or {}
support = runtime.get("remoteUpdateSupport") or {}
print(runtime.get("state") or "-", runtime.get("appVersion") or "-", support.get("installMode") or "-",
      str(support.get("automatic", "-")).lower(), (result.get("app") or {}).get("pid") or "-")
'
}

# Ready means: the unit's own main process answers, as the expected version.
wait_ready() {
  local expected="$1"
  local deadline=$((SECONDS + READY_TIMEOUT))
  local state version pid
  while ((SECONDS < deadline)); do
    read -r state version _ _ pid <<<"$(server_status)" || true
    if [[ "${state:-}" == "ready" && "${version:-}" == "$expected" && "${pid:-}" == "$(main_pid)" && "${pid:-0}" != "0" ]]; then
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

# The running server's own terminal census (orcad.terminalCensus over its local socket):
# "<live> <inProcess> <chats> <protocols>", or "unanswered". With $1 > 0 it also closes terminal
# admission for that many ms, so no terminal can start between the count and the restart.
census() {
  python3 -I - "$USER_DATA/orca-runtime.json" "${1:-0}" <<'PY' 2>/dev/null || echo unanswered
import json, socket, sys, time, uuid
meta = json.load(open(sys.argv[1]))
endpoint = next(t["endpoint"] for t in meta["transports"] if t["kind"] == "unix")
params = {"activatedAt": int(time.time() * 1000)}
if int(sys.argv[2]) > 0:
    params.update(closeAdmissionForMs=int(sys.argv[2]), admissionFenceId=str(uuid.uuid4()))
conn = socket.socket(socket.AF_UNIX)
conn.settimeout(20)
conn.connect(endpoint)
request = {"id": "deploy-census", "authToken": meta["authToken"], "method": "orcad.terminalCensus", "params": params}
conn.sendall((json.dumps(request) + "\n").encode())
buf = b""
while True:
    chunk = conn.recv(1 << 16)
    if not chunk:
        raise SystemExit(1)
    buf += chunk
    for line in buf.split(b"\n"):
        try:
            reply = json.loads(line)
        except ValueError:
            continue
        if reply.get("id") != "deploy-census":
            continue
        result = reply.get("result") or {}
        live, inproc = result.get("liveSessions"), result.get("inProcessSessions")
        if not reply.get("ok") or live is None or inproc is None:
            print("unanswered")
        else:
            protocols = ",".join(str(v) for v in result.get("daemonProtocolVersions") or []) or "-"
            print(live, inproc, result.get("chatSessions") or 0, protocols)
        raise SystemExit(0)
PY
}

# The idle ledger (UX-30) is only true while a server that keeps it saw every keystroke. After a
# server without it (an official build) ran, what it says about quiet terminals may be stale.
set_aside_stale_idle_ledger() {
  local tree="$1" ledger="$USER_DATA/custom/idle-input-ledger.json"
  [[ -f "$ledger" ]] || return 0
  if grep -q 'idle-input-ledger.json' "$tree/orcad/orcad-server.js" 2>/dev/null; then
    return 0
  fi
  if mv -f -- "$ledger" "$ledger.stale"; then
    echo "[INFO] $(basename "$tree") does not keep the idle ledger; set it aside, so terminals start unknown."
    return 0
  fi
  echo "[ERROR] Could not set the stale idle ledger aside ($ledger)." >&2
  return 1
}

record() {
  printf '%s %s\n' "$(date -Is)" "$*" >>"$HISTORY"
}

set_rollback_target() {
  printf '%s\n' "$1" >"$ROLLBACK_TARGET_FILE.tmp"
  mv -f -- "$ROLLBACK_TARGET_FILE.tmp" "$ROLLBACK_TARGET_FILE"
}

# Kept trees: real prev-* directories directly under SERVER_ROOT that hold a server tree, newest
# retired first.
kept_trees() {
  local dir
  for dir in "$SERVER_ROOT"/prev-*; do
    [[ -d "$dir" && ! -L "$dir" && -f "$dir/VERSION" && -f "$dir/orcad/orcad-server.js" ]] || continue
    printf '%s %s\n' "$(cat "$dir/.retired-at" 2>/dev/null || stat -c %Z "$dir")" "$dir"
  done | sort -rn | cut -d' ' -f2-
}

prune_prev() {
  [[ "$KEEP_PREV" =~ ^[0-9]+$ && "$KEEP_PREV" -gt 0 ]] || return 0
  local protect current_real dir n=0
  protect="$SERVER_ROOT/$(cat "$ROLLBACK_TARGET_FILE" 2>/dev/null || true)"
  current_real="$(realpath "$CURRENT")"
  while IFS= read -r dir; do
    n=$((n + 1))
    ((n > KEEP_PREV)) || continue
    [[ "$dir" == "$protect" || "$(realpath "$dir")" == "$current_real" ]] && continue
    echo "[INFO] Removing old server tree $(basename "$dir")"
    rm -rf -- "$dir"
  done < <(kept_trees)
}

verify_tree() {
  local dir="$1" node
  [[ -d "$dir" && ! -L "$dir" ]] || die "$dir is not a real directory"
  [[ -f "$dir/VERSION" && -f "$dir/orcad/orcad-server.js" && -x "$dir/bin/orca-ide" ]] \
    || die "$dir is not a complete Orca server tree"
  node="$(tree_node "$dir")" || die "$dir should hold exactly one runtimes/node-*/bin/node"
  "$dir/$node" "$dir/orcad/orcad-server.js" --orcad-smoke-load-check >/dev/null 2>&1 \
    || die "$dir/orcad/orcad-server.js fails its load check"
}

# Puts the unit runtime path in line with current/, restarts and waits for ready; then checks it
# is still ready a moment later, so a server that crashes right after coming up is not accepted.
activate() {
  align_unit_runtime || return 1
  echo "[INFO] Restarting $UNIT (clients reconnect by themselves) ..."
  systemctl --user restart "$UNIT" || return 1
  wait_ready "$1" || return 1
  sleep 5
  READY_TIMEOUT=10 wait_ready "$1"
}

# State of a switch in progress; restore_previous and the signal trap use it.
SWAP_ACTIVE=0
SW_PREV=""
SW_PARK=""
SW_ACTION=""
SW_OLD_LABEL=""
SW_NEW_LABEL=""
SW_OLD_EXPECTED=""

# After the swap: moves the new tree to SW_PARK, puts the previous tree and unit back, restarts it.
restore_previous() {
  SWAP_ACTIVE=0
  local parked
  parked="$(fresh_path "$SW_PARK")"
  if move_dir "$CURRENT" "$parked" && move_dir "$SW_PREV" "$CURRENT" \
    && { set_aside_stale_idle_ledger "$parked" || echo "[WARN] The idle ledger may be stale; /clear terminals before trusting the idle list." >&2; } \
    && restore_unit && systemctl --user restart "$UNIT" && wait_ready "$SW_OLD_EXPECTED"; then
    echo "[INFO] Put $SW_OLD_LABEL back and restarted it; the new tree is at $parked" >&2
    record "$SW_ACTION-failed $SW_OLD_LABEL -> $SW_NEW_LABEL (restored $SW_OLD_LABEL; new tree $(basename "$parked"))"
  else
    echo "[ERROR] Could not bring $SW_OLD_LABEL back. current=$CURRENT prev=$SW_PREV new=$parked unit backup=${UNIT_BACKUP:-none}" >&2
    record "$SW_ACTION-failed $SW_OLD_LABEL -> $SW_NEW_LABEL (NOT restored; prev $(basename "$SW_PREV"))"
  fi
}

on_signal() {
  trap - INT TERM HUP
  if [[ "$SWAP_ACTIVE" -eq 1 ]]; then
    echo "[WARN] Interrupted during the switch; restoring $SW_OLD_LABEL ..." >&2
    restore_previous
  fi
  exit 130
}

# Swaps $1 in for current/ and activates it. On any failure or interrupt after the swap, the new
# tree goes to $3 (its own path for a rollback target, failed-<label> for a package) and the
# previous tree, with the previous unit file, is restarted. Kept-tree markers and the rollback
# target change only once the new server is confirmed.
switch_to() {
  local incoming="$1" action="$2" park="$3"
  local expected before live inproc chats protocols prev
  expected="$(app_version_of "$incoming")"
  SW_OLD_EXPECTED="$(app_version_of "$CURRENT")"
  SW_OLD_LABEL="$(label_of "$CURRENT")"
  SW_NEW_LABEL="$(label_of "$incoming")"
  SW_ACTION="$action"
  SW_PARK="$park"

  read -r live inproc chats protocols <<<"$(census)"
  [[ "$live" != "unanswered" ]] || die "The running server did not answer its terminal census; not restarting it blind"
  [[ "$inproc" -eq 0 ]] || die "The server holds $inproc terminal(s) itself (PTY daemon unavailable); a restart would end them"
  [[ "$chats" -eq 0 ]] || echo "[WARN] $chats built-in chat session(s) run inside the server and will be interrupted."
  echo "[INFO] Terminals before restart: $live (daemon protocol $protocols)"
  terminal_holders | sed 's/^/         /'

  prev="$(fresh_path "$SERVER_ROOT/prev-$SW_OLD_LABEL")"
  SW_PREV="$prev"
  trap on_signal INT TERM HUP
  # Final count with admission closed: nothing new may start in-process before the restart.
  read -r live inproc chats protocols <<<"$(census 60000)"
  [[ "$live" != "unanswered" && "$inproc" -eq 0 ]] || die "Terminal census changed before the restart; nothing switched"
  before="$live"
  move_dir "$CURRENT" "$prev" || die "Could not move $CURRENT aside; nothing changed"
  if ! move_dir "$incoming" "$CURRENT"; then
    move_dir "$prev" "$CURRENT" || die "Could not restore $CURRENT from $prev; move it back by hand"
    die "Could not move $incoming into place; nothing changed"
  fi
  SWAP_ACTIVE=1

  # The outgoing server may have run without keeping the idle ledger.
  if ! set_aside_stale_idle_ledger "$prev" || ! activate "$expected"; then
    echo "[ERROR] $SW_NEW_LABEL did not stay ready as $expected." >&2
    journalctl --user -u "$UNIT" -n 30 --no-pager >&2 || true
    restore_previous
    exit 1
  fi
  SWAP_ACTIVE=0
  trap - INT TERM HUP

  local state version mode automatic pid
  read -r state version mode automatic pid <<<"$(server_status)"
  record "$action $SW_OLD_LABEL -> $SW_NEW_LABEL (prev $(basename "$prev"))"
  rm -f -- "$CURRENT/.retired-at"
  date +%s >"$prev/.retired-at" || true
  set_rollback_target "$(basename "$prev")"
  prune_prev || true
  echo "[PASS] $UNIT ready: appVersion=$version pid=$pid installMode=$mode automatic=$automatic"
  [[ "$automatic" != "true" ]] || echo "[WARN] The server reports automatic updates; it may replace this build. Check $UNIT." >&2

  # The new server reattaches to the daemon's sessions as it starts; give the count a moment.
  local tries=0
  while :; do
    read -r live _ <<<"$(census)"
    [[ "$live" != "unanswered" && "$live" -ge "$before" ]] && break
    tries=$((tries + 1))
    ((tries < 15)) || break
    sleep 2
  done
  echo "[INFO] Terminals after restart: $live"
  terminal_holders | sed 's/^/         /'
  local back="'$0 rollback'"
  [[ "$(version_cmp "$SW_OLD_EXPECTED" "$expected")" -ge 0 ]] || back="'$0 rollback --allow-downgrade'"
  echo "[READY] $SW_NEW_LABEL is live; $back returns to $(basename "$prev")"
  if [[ "$live" == "unanswered" || "$live" -lt "$before" ]]; then
    echo "[WARN] $before terminal(s) before the restart, $live after; check that none was lost." >&2
    return 2
  fi
  return 0
}

check_downgrade() {
  local from="$1" to="$2" allowed="$3"
  [[ "$(version_cmp "$to" "$from")" -ge 0 || "$allowed" -eq 1 ]] \
    || die "$to is older than the running $from; an older server may not read data or daemons the newer one left. Pass --allow-downgrade to go ahead."
}

# Checks $1 against the single "<sha256>  <name>" line of $1.sha256.
verify_package() {
  local package="$1" line expected name
  [[ -f "$package" && -f "$package.sha256" ]] || die "$package or its .sha256 is missing"
  [[ "$(grep -c . "$package.sha256")" -eq 1 ]] || die "$package.sha256 should hold one line"
  line="$(grep . "$package.sha256")"
  read -r expected name _ <<<"$line"
  [[ "$expected" =~ ^[0-9a-f]{64}$ && "$name" == "$(basename "$package")" ]] \
    || die "$package.sha256 does not describe $(basename "$package")"
  [[ "$(sha256sum -- "$package" | awk '{print $1}')" == "$expected" ]] || die "$package does not match its .sha256"
}

STAGING=""
cmd_install() {
  local force=0 allow_downgrade=0 package=""
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --force) force=1; shift ;;
      --allow-downgrade) allow_downgrade=1; shift ;;
      -*) die "Unknown install option: $1" ;;
      *) package="$1"; shift ;;
    esac
  done
  if [[ -z "$package" ]]; then
    package="$(ls -1t "$PACKAGES"/orca-server-linux-x64-*-custom-*.tar.gz 2>/dev/null | head -n 1 || true)"
    [[ -n "$package" ]] || die "No custom server package in $PACKAGES; run ./scripts/custom/build-server-patch.sh"
  fi
  package="$(realpath -- "$package")"
  verify_package "$package"
  check_unit

  STAGING="$(mktemp -d "$SERVER_ROOT/.staging-XXXXXX")"
  # Global on purpose: the trap runs after this function returns. Once the tree is swapped in,
  # the path is gone and this removes nothing.
  trap 'rm -rf -- "$STAGING"' EXIT
  tar -xzf "$package" -C "$STAGING" --strip-components=1
  [[ -f "$STAGING/CUSTOM-BUILD" ]] || die "$package is not a custom build (no CUSTOM-BUILD)"
  verify_tree "$STAGING"
  if [[ "$force" -eq 0 && -f "$CURRENT/CUSTOM-BUILD" ]] && same_server_code "$CURRENT" "$STAGING"; then
    if READY_TIMEOUT=5 wait_ready "$(app_version_of "$CURRENT")"; then
      echo "[SKIP] $(basename "$package") carries the server code already live ($(label_of "$CURRENT")); pass --force to reinstall."
      return 0
    fi
    echo "[INFO] $CURRENT has this code but the server is not ready; installing again."
  fi
  check_downgrade "$(app_version_of "$CURRENT")" "$(app_version_of "$STAGING")" "$allow_downgrade"
  echo "[INFO] Installing $(label_of "$STAGING") over $(label_of "$CURRENT") from $(basename "$package")"
  switch_to "$STAGING" install "$SERVER_ROOT/failed-$(label_of "$STAGING")"
}

cmd_rollback() {
  local allow_downgrade=0 target=""
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --allow-downgrade) allow_downgrade=1; shift ;;
      -*) die "Unknown rollback option: $1" ;;
      *) target="$1"; shift ;;
    esac
  done
  if [[ -z "$target" ]]; then
    target="$(cat "$ROLLBACK_TARGET_FILE" 2>/dev/null || true)"
    [[ -n "$target" ]] || die "No switch recorded in $ROLLBACK_TARGET_FILE; pass the tree to roll back to"
  fi
  [[ "$target" == */* ]] || target="$SERVER_ROOT/$target"
  [[ "$(realpath -m -- "$(dirname -- "$target")")" == "$(realpath -- "$SERVER_ROOT")" ]] \
    || die "$target is not directly under $SERVER_ROOT"
  case "$(basename -- "$target")" in
    prev-* | failed-*) ;;
    *) die "Roll back only to a kept prev-* or failed-* tree, not $target" ;;
  esac
  check_unit
  verify_tree "$target"
  check_downgrade "$(app_version_of "$CURRENT")" "$(app_version_of "$target")" "$allow_downgrade"
  echo "[INFO] Rolling back from $(label_of "$CURRENT") to $(label_of "$target")"
  switch_to "$target" rollback "$target"
}

cmd_status() {
  echo "Server tree : $CURRENT ($(label_of "$CURRENT"))"
  sed 's/^/              /' "$CURRENT/VERSION"
  if [[ -f "$CURRENT/CUSTOM-BUILD" ]]; then
    python3 -I - "$CURRENT/CUSTOM-BUILD" <<'PY'
import json, sys
data = json.load(open(sys.argv[1]))
print(f"Custom build: {data['commit'][:12]} {data.get('subject', '')}")
print(f"              built {data.get('builtAt', '?')} on official orcad {data['base']['orcad']}")
print(f"              {len(data.get('customSources') or [])} custom source files in the server bundles")
PY
  fi
  echo "Unit        : $UNIT $(systemctl --user is-active "$UNIT" 2>/dev/null || true) (main pid $(main_pid))"
  local state version mode automatic pid
  read -r state version mode automatic pid <<<"$(server_status)" || true
  echo "Runtime     : state=${state:-?} appVersion=${version:-?} pid=${pid:-?}"
  echo "Updates     : installMode=${mode:-?} automatic=${automatic:-?}"
  echo "Terminals   : $(census | awk '$1 == "unanswered" {print "census unanswered"; next} {print $1 " live, " $2 " in-process, " $3 " chats, daemon protocol " $4}')"
  echo "Holders     :"
  terminal_holders | sed 's/^/              /'
  echo "Rollback to : $(cat "$ROLLBACK_TARGET_FILE" 2>/dev/null || echo '(none recorded)')"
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
  -h|--help) sed -n '2,25p' "$0" ;;
  *) die "Unknown subcommand: $1 (status | install [PACKAGE] | rollback [DIR])" ;;
esac
