#!/usr/bin/env python3
"""
Repack and stage a Plan B Windows Orca patch from a freshly built local `out/` tree.

- Preserves all non-`out/` files in the official `app.asar` (package.json, LICENSE, resources, etc.).
- Preserves any `out/` subtrees that were not rebuilt locally (e.g. `out/mobile-web` when skipping mobile web build).
- Mirrors upstream `config/electron-builder.config.cjs` `asarUnpack` rules so plain-Node daemon/CLI chunks
  and `out/renderer/**` remain unpacked on disk while desktop main/preload chunks stay packed in `app.asar`.
- Backs up the original official installation once into `<win-resources>/_backup-<ver>/`.
- Stages the new `app.asar`, `unpacked-out/`, checksums, and one-click Windows apply/rollback scripts into
  `<win-resources>/_patch-<ver>/`.
- Verifies 100% of packed & unpacked SHA-256 + 4MB block integrity hashes before exiting.
"""

from __future__ import annotations

import argparse
import fnmatch
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
from pathlib import Path

BLOCK_SIZE = 4 * 1024 * 1024


def compute_integrity(data: bytes) -> dict:
    full_hash = hashlib.sha256(data).hexdigest()
    if len(data) == 0:
        blocks = [hashlib.sha256(b"").hexdigest()]
    else:
        blocks = [
            hashlib.sha256(data[i : i + BLOCK_SIZE]).hexdigest()
            for i in range(0, len(data), BLOCK_SIZE)
        ]
    return {
        "algorithm": "SHA256",
        "hash": full_hash,
        "blockSize": BLOCK_SIZE,
        "blocks": blocks,
    }


def read_asar_header(asar_path: Path) -> tuple[dict, int]:
    with asar_path.open("rb") as f:
        p1, hp_size, p2, str_len = struct.unpack("<IIII", f.read(16))
        if p1 != 4 or hp_size != 4 + p2:
            raise ValueError(f"Invalid ASAR header in {asar_path}")
        header = json.loads(f.read(str_len).decode("utf-8"))
        base_offset = 8 + hp_size
    return header, base_offset


def read_asar_entry(asar_path: Path, base_offset: int, node: dict) -> bytes:
    with asar_path.open("rb") as f:
        f.seek(base_offset + int(node["offset"]))
        return f.read(int(node["size"]))


def load_asar_unpack_patterns(repo_root: Path) -> list[str]:
    cfg_path = repo_root / "config" / "electron-builder.config.cjs"
    text = cfg_path.read_text(encoding="utf-8")
    m = re.search(r"asarUnpack\s*:\s*\[(.*?)\n\s*\]", text, re.S)
    if not m:
        raise RuntimeError(f"Could not parse asarUnpack from {cfg_path}")
    raw = m.group(1)
    # Extract single- or double-quoted glob strings, ignoring comment lines
    patterns: list[str] = []
    for line in raw.splitlines():
        stripped = line.strip()
        if stripped.startswith("//"):
            continue
        for qm in re.finditer(r"['\"]([^'\"]+)['\"]", stripped):
            patterns.append(qm.group(1))
    return patterns


def expand_braces(pattern: str) -> list[str]:
    m = re.search(r"\{([^{}]+)\}", pattern)
    if not m:
        return [pattern]
    out: list[str] = []
    for option in m.group(1).split(","):
        expanded = pattern[: m.start()] + option + pattern[m.end() :]
        out.extend(expand_braces(expanded))
    return out


def match_glob(rel_path: str, pattern: str) -> bool:
    for pat in expand_braces(pattern):
        # Handle negated extglob like `out/main/chunks/!(*.js)`
        if "!(" in pat:
            prefix, rest = pat.split("!(", 1)
            inner, suffix = rest.split(")", 1)
            if not rel_path.startswith(prefix) or not rel_path.endswith(suffix):
                continue
            mid = rel_path[len(prefix) : len(rel_path) - len(suffix) if suffix else None]
            if "/" not in mid and not fnmatch.fnmatch(mid, inner):
                return True
            continue
        if pat.endswith("/**"):
            dir_prefix = pat[:-3]
            if rel_path == dir_prefix or rel_path.startswith(dir_prefix + "/"):
                return True
            continue
        if fnmatch.fnmatch(rel_path, pat):
            return True
    return False


def is_unpacked_path(rel_path: str, patterns: list[str]) -> bool:
    return any(match_glob(rel_path, p) for p in patterns)


def set_tree_entry(root: dict, rel_path: str, entry: dict) -> None:
    parts = rel_path.split("/")
    cur = root
    for part in parts[:-1]:
        cur = cur.setdefault("files", {}).setdefault(part, {"files": {}})
    cur.setdefault("files", {})[parts[-1]] = entry


def write_utf8_bom_crlf(path: Path, content: str) -> None:
    data = b"\xef\xbb\xbf" + content.replace("\r\n", "\n").replace("\n", "\r\n").encode("utf-8")
    path.write_bytes(data)


def generate_windows_scripts(stage_dir: Path, ver: str, replaced_subtrees: list[str]) -> None:
    subtrees_ps = ", ".join(f"'{s}'" for s in replaced_subtrees)
    stop_helper_ps = """function Stop-OrcaPreservingLayout {
    param([System.Diagnostics.Process[]]$Procs)
    # Only post WM_CLOSE to Orca's main window (never a secondary "Title - Orca" window,
    # whose close returns popped-out tabs to main and erases it from window-list.json).
    Add-Type -ErrorAction SilentlyContinue @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class OrcaWindowCloser {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int maxCount);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
    public static int CloseMainWindowOnly(uint[] pids) {
        var pidSet = new HashSet<uint>(pids);
        var closed = 0;
        EnumWindows((h, _) => {
            uint pid;
            GetWindowThreadProcessId(h, out pid);
            if (!pidSet.Contains(pid) || !IsWindowVisible(h)) return true;
            var sb = new StringBuilder(512);
            GetWindowText(h, sb, sb.Capacity);
            var title = sb.ToString();
            if (title.Length > 0 && title.EndsWith("Orca", StringComparison.Ordinal) && !title.Contains("\\u2014 Orca")) {
                PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero);
                closed++;
            }
            return true;
        }, IntPtr.Zero);
        return closed;
    }
}
'@
    [uint32[]]$pidList = @($Procs | ForEach-Object { [uint32]$_.Id })
    $sent = [OrcaWindowCloser]::CloseMainWindowOnly($pidList)
    if ($sent -gt 0) {
        for ($i = 0; $i -lt 10; $i++) {
            if (-not (Get-Process -Name 'Orca' -ErrorAction SilentlyContinue)) { return }
            Start-Sleep -Milliseconds 300
        }
    }
    if (Get-Process -Name 'Orca' -ErrorAction SilentlyContinue) {
        Stop-Process -Name 'Orca' -Force -ErrorAction SilentlyContinue
    }
}"""
    apply_ps1 = f"""$ErrorActionPreference = 'Stop'

$ResDir    = Split-Path -Parent $PSScriptRoot
$BakDir    = Join-Path $ResDir '_backup-{ver}'
$StageDir  = $PSScriptRoot
$OrcaExe   = Join-Path (Split-Path -Parent $ResDir) 'Orca.exe'
$UnpackDir = Join-Path $ResDir 'app.asar.unpacked'
$Subtrees  = @({subtrees_ps})

{stop_helper_ps}

Write-Host '=== Orca v{ver} Custom Fork Patch Installer (Plan B) ===' -ForegroundColor Cyan

if (-not (Test-Path (Join-Path $BakDir 'app.asar'))) {{
    throw "Missing backup: $(Join-Path $BakDir 'app.asar'). Aborting!"
}}
if (-not (Test-Path (Join-Path $StageDir 'app.asar'))) {{
    throw "Missing staged app.asar in $StageDir. Aborting!"
}}

$procs = Get-Process -Name 'Orca' -ErrorAction SilentlyContinue
if ($procs) {{
    Write-Host "Detected $($procs.Count) running Orca.exe process(es)." -ForegroundColor Yellow
    Write-Host 'Note: WSL orca-server and running WSL terminals stay alive across desktop restart.' -ForegroundColor Gray
    $ans = Read-Host 'Close desktop Orca.exe now and apply custom build? [Y/N]'
    if ($ans -notin @('Y', 'y', 'yes', 'YES')) {{
        Write-Host 'Cancelled.' -ForegroundColor Yellow
        exit 1
    }}
    Stop-OrcaPreservingLayout -Procs $procs
    for ($i = 0; $i -lt 30; $i++) {{
        if (-not (Get-Process -Name 'Orca' -ErrorAction SilentlyContinue)) {{ break }}
        Start-Sleep -Milliseconds 500
    }}
    if (Get-Process -Name 'Orca' -ErrorAction SilentlyContinue) {{
        throw 'Orca.exe is still running. Quit Orca from tray and retry.'
    }}
}}

# 1. Replace app.asar
$srcAsar = Join-Path $StageDir 'app.asar'
$dstAsar = Join-Path $ResDir 'app.asar'
Copy-Item -LiteralPath $srcAsar -Destination $dstAsar -Force
if ((Get-FileHash -LiteralPath $srcAsar -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath $dstAsar -Algorithm SHA256).Hash) {{
    throw 'SHA-256 verification failed for app.asar'
}}
Write-Host "[OK] Deployed app.asar" -ForegroundColor Green

# 2. Replace rebuilt unpacked out/* subtrees
foreach ($sub in $Subtrees) {{
    $srcSub = Join-Path $StageDir (Join-Path 'unpacked' $sub)
    $dstSub = Join-Path $UnpackDir $sub
    if (Test-Path -LiteralPath $dstSub) {{
        Remove-Item -LiteralPath $dstSub -Recurse -Force
    }}
    if (Test-Path -LiteralPath $srcSub) {{
        $parent = Split-Path -Parent $dstSub
        if (-not (Test-Path -LiteralPath $parent)) {{ New-Item -ItemType Directory -Path $parent -Force | Out-Null }}
        Copy-Item -LiteralPath $srcSub -Destination $dstSub -Recurse -Force
        Write-Host "[OK] Deployed unpacked $sub" -ForegroundColor Green
    }}
}}

Write-Host ''
Write-Host 'Custom build applied! Launching Orca...' -ForegroundColor Green
if (Test-Path $OrcaExe) {{ Start-Process -FilePath $OrcaExe }}
"""

    rollback_ps1 = f"""$ErrorActionPreference = 'Stop'

$ResDir    = Split-Path -Parent $PSScriptRoot
$BakDir    = Join-Path $ResDir '_backup-{ver}'
$OrcaExe   = Join-Path (Split-Path -Parent $ResDir) 'Orca.exe'
$UnpackDir = Join-Path $ResDir 'app.asar.unpacked'
$Subtrees  = @({subtrees_ps})

{stop_helper_ps}

Write-Host '=== Orca v{ver} Rollback to Official Build ===' -ForegroundColor Cyan

if (-not (Test-Path (Join-Path $BakDir 'app.asar'))) {{
    throw "Missing backup: $(Join-Path $BakDir 'app.asar'). Cannot rollback!"
}}

$procs = Get-Process -Name 'Orca' -ErrorAction SilentlyContinue
if ($procs) {{
    Write-Host "Detected $($procs.Count) running Orca.exe process(es)." -ForegroundColor Yellow
    $ans = Read-Host 'Close desktop Orca.exe now and restore official v{ver}? [Y/N]'
    if ($ans -notin @('Y', 'y', 'yes', 'YES')) {{
        Write-Host 'Cancelled.' -ForegroundColor Yellow
        exit 1
    }}
    Stop-OrcaPreservingLayout -Procs $procs
    for ($i = 0; $i -lt 30; $i++) {{
        if (-not (Get-Process -Name 'Orca' -ErrorAction SilentlyContinue)) {{ break }}
        Start-Sleep -Milliseconds 500
    }}
    if (Get-Process -Name 'Orca' -ErrorAction SilentlyContinue) {{
        throw 'Orca.exe is still running. Quit Orca from tray and retry.'
    }}
}}

Copy-Item -LiteralPath (Join-Path $BakDir 'app.asar') -Destination (Join-Path $ResDir 'app.asar') -Force
Write-Host "[OK] Restored official app.asar" -ForegroundColor Green

foreach ($sub in $Subtrees) {{
    $srcSub = Join-Path $BakDir (Join-Path 'unpacked' $sub)
    $dstSub = Join-Path $UnpackDir $sub
    if (Test-Path -LiteralPath $dstSub) {{
        Remove-Item -LiteralPath $dstSub -Recurse -Force
    }}
    if (Test-Path -LiteralPath $srcSub) {{
        $parent = Split-Path -Parent $dstSub
        if (-not (Test-Path -LiteralPath $parent)) {{ New-Item -ItemType Directory -Path $parent -Force | Out-Null }}
        Copy-Item -LiteralPath $srcSub -Destination $dstSub -Recurse -Force
        Write-Host "[OK] Restored official unpacked $sub" -ForegroundColor Green
    }}
}}

Write-Host ''
Write-Host 'Rollback completed! Launching official Orca v{ver}...' -ForegroundColor Green
if (Test-Path $OrcaExe) {{ Start-Process -FilePath $OrcaExe }}
"""

    write_utf8_bom_crlf(stage_dir / "apply-patch.ps1", apply_ps1)
    write_utf8_bom_crlf(stage_dir / "rollback-patch.ps1", rollback_ps1)
    (stage_dir / "apply-patch.bat").write_bytes(
        b'@echo off\r\npowershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0apply-patch.ps1"\r\npause\r\n'
    )
    (stage_dir / "rollback-patch.bat").write_bytes(
        b'@echo off\r\npowershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0rollback-patch.ps1"\r\npause\r\n'
    )


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo-root", required=True)
    ap.add_argument("--win-resources", required=True)
    ap.add_argument("--portable-dir", type=Path)
    ap.add_argument("--allow-version-mismatch", action="store_true")
    args = ap.parse_args()

    repo_root = Path(args.repo_root).resolve()
    win_res = Path(args.win_resources).resolve()
    out_dir = repo_root / "out"
    if not (out_dir / "main" / "index.js").is_file() or not (out_dir / "renderer" / "index.html").is_file():
        print("[ERROR] Local build outputs missing under out/main or out/renderer.", file=sys.stderr)
        return 1

    repo_pkg = json.loads((repo_root / "package.json").read_text(encoding="utf-8"))
    repo_ver = repo_pkg["version"]

    # Prefer original clean backup as base if it already exists; otherwise use live app.asar and back it up first.
    bak_dir = win_res / f"_backup-{repo_ver}"
    base_asar = bak_dir / "app.asar" if (bak_dir / "app.asar").is_file() else win_res / "app.asar"
    base_header, base_offset = read_asar_header(base_asar)

    installed_pkg = json.loads(
        read_asar_entry(base_asar, base_offset, base_header["files"]["package.json"]).decode("utf-8")
    )
    installed_ver = installed_pkg["version"]
    if installed_ver != repo_ver and (args.portable_dir or not args.allow_version_mismatch):
        print(
            f"[ERROR] Version mismatch: repo is v{repo_ver}, Windows install is v{installed_ver}.\n"
            f"        Upgrade Windows Orca or rebase custom branch first (or pass --allow-version-mismatch).",
            file=sys.stderr,
        )
        return 1

    # Determine which out/* subtrees were freshly built locally
    rebuilt_subtrees: list[str] = []
    for candidate in ("out/main", "out/preload", "out/renderer", "out/cli", "out/shared", "out/mobile-web", "out/package.json"):
        p = repo_root / candidate
        if p.exists():
            rebuilt_subtrees.append(candidate)

    print(f"[INFO] Repo version: v{repo_ver}, Windows base: {base_asar}")
    print(f"[INFO] Replacing subtrees from local build: {rebuilt_subtrees}")

    # Create immutable backup of official files (only once per version)
    bak_dir.mkdir(parents=True, exist_ok=True)
    if not (bak_dir / "app.asar").is_file():
        shutil.copy2(win_res / "app.asar", bak_dir / "app.asar")
        print(f"[OK] Backed up official app.asar -> {bak_dir / 'app.asar'}")
    for sub in rebuilt_subtrees:
        src_u = win_res / "app.asar.unpacked" / sub
        dst_u = bak_dir / "unpacked" / sub
        if src_u.exists() and not dst_u.exists():
            dst_u.parent.mkdir(parents=True, exist_ok=True)
            if src_u.is_dir():
                shutil.copytree(src_u, dst_u)
            else:
                shutil.copy2(src_u, dst_u)
            print(f"[OK] Backed up official unpacked {sub}")

    unpack_patterns = load_asar_unpack_patterns(repo_root)
    stage_dir = win_res / f"_patch-{repo_ver}"
    if stage_dir.exists():
        # Clear children instead of rmtree(stage_dir) so Windows Explorer holding
        # the folder open does not trigger PermissionError on os.rmdir().
        for child in stage_dir.iterdir():
            if child.is_dir() and not child.is_symlink():
                shutil.rmtree(child)
            else:
                child.unlink()
    else:
        stage_dir.mkdir(parents=True, exist_ok=True)
    stage_unpacked = stage_dir / "unpacked"

    # Collect preserved files from official base_asar (everything NOT under rebuilt_subtrees)
    new_header: dict = {"files": {}}
    packed_sources: list[tuple[str, bytes | tuple[int, int], dict]] = []

    def is_replaced(rel: str) -> bool:
        for sub in rebuilt_subtrees:
            if rel == sub or rel.startswith(sub + "/"):
                return True
        return False

    def walk_orig(node: dict, prefix: str = "") -> None:
        if "files" in node:
            for k, v in node["files"].items():
                walk_orig(v, f"{prefix}/{k}" if prefix else k)
            return
        if is_replaced(prefix):
            return
        entry = dict(node)
        if not entry.get("unpacked") and "offset" in entry:
            orig_off = int(entry["offset"])
            orig_sz = int(entry["size"])
            packed_sources.append((prefix, (orig_off, orig_sz), entry))
        set_tree_entry(new_header, prefix, entry)

    walk_orig(base_header)

    # Walk freshly built local subtrees
    unpacked_count = 0
    for sub in rebuilt_subtrees:
        local_p = repo_root / sub
        files_to_add = [local_p] if local_p.is_file() else sorted(p for p in local_p.rglob("*") if p.is_file())
        for fp in files_to_add:
            rel = fp.relative_to(repo_root).as_posix()
            data = fp.read_bytes()
            entry: dict = {"size": len(data), "integrity": compute_integrity(data)}
            if is_unpacked_path(rel, unpack_patterns):
                entry["unpacked"] = True
                dst_u = stage_unpacked / rel
                dst_u.parent.mkdir(parents=True, exist_ok=True)
                dst_u.write_bytes(data)
                unpacked_count += 1
            else:
                packed_sources.append((rel, data, entry))
            set_tree_entry(new_header, rel, entry)

    # Assign contiguous offsets to packed entries
    cur_offset = 0
    for rel, src, entry in packed_sources:
        sz = len(src) if isinstance(src, (bytes, bytearray)) else src[1]
        entry["offset"] = str(cur_offset)
        entry["size"] = sz
        cur_offset += sz

    header_bytes = json.dumps(new_header, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    pad = (4 - (len(header_bytes) % 4)) % 4
    p2_new = 4 + len(header_bytes) + pad
    hp_new = 4 + p2_new
    out_asar = stage_dir / "app.asar"

    with base_asar.open("rb") as orig_f, out_asar.open("wb") as dst_f:
        dst_f.write(struct.pack("<IIII", 4, hp_new, p2_new, len(header_bytes)))
        dst_f.write(header_bytes)
        if pad:
            dst_f.write(b"\x00" * pad)
        for rel, src, _entry in packed_sources:
            if isinstance(src, (bytes, bytearray)):
                dst_f.write(src)
            else:
                orig_off, orig_sz = src
                orig_f.seek(base_offset + orig_off)
                remaining = orig_sz
                while remaining > 0:
                    chunk = orig_f.read(min(remaining, 1024 * 1024))
                    if not chunk:
                        raise RuntimeError(f"Unexpected EOF reading {rel}")
                    dst_f.write(chunk)
                    remaining -= len(chunk)

    # Full readback SHA-256 verification of newly built app.asar
    v_header, v_base = read_asar_header(out_asar)
    verified_packed = 0
    with out_asar.open("rb") as vf:
        def verify_walk(node: dict, prefix: str = "") -> None:
            nonlocal verified_packed
            if "files" in node:
                for k, v in node["files"].items():
                    verify_walk(v, f"{prefix}/{k}" if prefix else k)
                return
            if node.get("unpacked") or "offset" not in node:
                return
            vf.seek(v_base + int(node["offset"]))
            data = vf.read(int(node["size"]))
            assert len(data) == int(node["size"]), f"short read: {prefix}"
            if "integrity" in node:
                assert hashlib.sha256(data).hexdigest() == node["integrity"]["hash"], f"hash mismatch: {prefix}"
            verified_packed += 1

        verify_walk(v_header)

    generate_windows_scripts(stage_dir, repo_ver, rebuilt_subtrees)
    print(
        f"[PASS] Staged {out_asar} ({out_asar.stat().st_size:,} bytes; "
        f"{verified_packed} packed files verified, {unpacked_count} unpacked files staged)"
    )
    if args.portable_dir:
        from portable_win_patch import package_update

        package_update(stage_dir, args.portable_dir, repo_ver, rebuilt_subtrees, v_header)
    else:
        print(f"[NEXT] Double-click in Windows Explorer: {stage_dir / 'apply-patch.bat'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
