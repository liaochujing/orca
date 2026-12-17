#!/usr/bin/env python3
"""
Repack local `out/` JS builds onto the versioned official Windows Orca binary base and emit a
self-contained, cross-version full Windows update package (`Orca-Windows-<ver>-custom-<hash10>.zip`).

Default workflow (Zero dependency on local Windows Orca installation version!):
  1. Resolves official `v<ver>` Windows binaries from `~/.cache/orca-custom-win-base/<ver>/`
     (downloading & unpacking `orca-windows-setup.exe` from GitHub Release `stablyai/orca`
     ONLY once per upstream version bump; instant cache reuse on subsequent local builds).
  2. Repacks `resources/app.asar` + `resources/app.asar.unpacked/out/**` mirroring upstream
     `config/electron-builder.config.cjs` `asarUnpack` rules, with 100% SHA-256 + 4MB block readback
     verification.
  3. Merges the customized `app.asar` + `unpacked/out/**` onto the complete official binary tree
     (`Orca.exe`, DLLs, `locales/`, `resources/**`) and outputs a verified full cross-version
     Windows update package (`apply-patch.bat`, `rollback-patch.bat`, `update.ps1`, `payload.zip`,
     `使用说明.txt`).

Optional legacy mode (`--win-resources <DIR>`):
  Stages a partial same-version patch into `<win-resources>/_patch-<ver>/`.
"""

from __future__ import annotations

import argparse
import fnmatch
import hashlib
import json
import re
import shutil
import struct
import sys
import tempfile
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from official_win_base import ensure_official_win_base, resolve_cache_root
from portable_win_patch import package_full_update, prune_superseded_updates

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


def detect_rebuilt_subtrees(repo_root: Path) -> list[str]:
    rebuilt: list[str] = []
    for candidate in (
        "out/main",
        "out/preload",
        "out/renderer",
        "out/cli",
        "out/shared",
        "out/mobile-web",
        "out/package.json",
    ):
        if (repo_root / candidate).exists():
            rebuilt.append(candidate)
    return rebuilt


def repack_custom_asar(
    repo_root: Path,
    base_asar: Path,
    base_header: dict,
    base_offset: int,
    rebuilt_subtrees: list[str],
    stage_dir: Path,
) -> tuple[Path, dict, int, int]:
    """
    Overlay `rebuilt_subtrees` from `repo_root` onto `base_asar`, writing `stage_dir / "app.asar"`
    and `stage_dir / "unpacked" / ...`, and performing 100% readback SHA-256 verification.
    Returns `(out_asar, verified_header, verified_packed_count, unpacked_count)`.
    """
    unpack_patterns = load_asar_unpack_patterns(repo_root)
    stage_unpacked = stage_dir / "unpacked"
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

    unpacked_count = 0
    for sub in rebuilt_subtrees:
        local_p = repo_root / sub
        files_to_add = (
            [local_p] if local_p.is_file() else sorted(p for p in local_p.rglob("*") if p.is_file())
        )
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

    cur_offset = 0
    for _rel, src, entry in packed_sources:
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

    return out_asar, v_header, verified_packed, unpacked_count


def generate_legacy_windows_scripts(stage_dir: Path, ver: str, replaced_subtrees: list[str]) -> None:
    subtrees_ps = ", ".join(f"'{s}'" for s in replaced_subtrees)
    stop_helper_ps = """function Stop-OrcaPreservingLayout {
    param([System.Diagnostics.Process[]]$Procs)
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
        for ($i = 0; $i -lt 30; $i++) {
            if (-not (Get-Process -Name 'Orca' -ErrorAction SilentlyContinue)) { return }
            Start-Sleep -Milliseconds 400
        }
    }
}

function Start-OrcaDetached {
    param([Parameter(Mandatory = $true)][string]$ExePath, [string]$WorkingDir = '')
    if (-not $WorkingDir) { $WorkingDir = Split-Path -Parent $ExePath }
    $baseName = [IO.Path]::GetFileNameWithoutExtension($ExePath)
    $mySession = [Diagnostics.Process]::GetCurrentProcess().SessionId
    $before = @([Diagnostics.Process]::GetProcessesByName($baseName) | ForEach-Object { $_.Id })
    $savedPolicy = $env:PSExecutionPolicyPreference
    try {
        $env:PSExecutionPolicyPreference = $null
        if (@([Diagnostics.Process]::GetProcessesByName('explorer') | Where-Object { $_.SessionId -eq $mySession }).Count -gt 0) {
            $sw = $null; $deskView = $null; $doc = $null; $app = $null
            try {
                $swType = [Type]::GetTypeFromCLSID([Guid]'9BA05972-F6A8-11CF-A442-00A0C90A8F39')
                if ($null -ne $swType) {
                    $sw = [Activator]::CreateInstance($swType)
                    [int]$hwnd = 0
                    $deskView = $sw.FindWindowSW(0, 0, 8, [ref]$hwnd, 1)
                    if ($null -ne $deskView) {
                        $doc = $deskView.Document
                        $app = $doc.Application
                        $app.ShellExecute($ExePath, '', $WorkingDir, 'open', 1)
                        for ($i = 0; $i -lt 25; $i++) {
                            Start-Sleep -Milliseconds 200
                            $found = @([Diagnostics.Process]::GetProcessesByName($baseName) | Where-Object {
                                -not $_.HasExited -and $_.SessionId -eq $mySession -and ($_.Id -notin $before)
                            })
                            if ($found.Count -gt 0) { return }
                        }
                    }
                }
            } catch {
            } finally {
                foreach ($c in @($app, $doc, $deskView, $sw)) {
                    if ($null -ne $c) { try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($c) } catch { } }
                }
            }
        }
        $hasType = $false
        try {
            Add-Type -ErrorAction SilentlyContinue @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class OrcaLegacyDetachedLauncher {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct STARTUPINFO {
        public int cb; public string lpReserved, lpDesktop, lpTitle;
        public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
        public short wShowWindow, cbReserved2;
        public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
    }
    [StructLayout(LayoutKind.Sequential)]
    public struct PROCESS_INFORMATION { public IntPtr hProcess, hThread; public uint dwProcessId, dwThreadId; }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern bool CreateProcessW(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref STARTUPINFO si, out PROCESS_INFORMATION pi);
    [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
    public static uint LaunchWithFlags(string exe, string cwd, uint flags) {
        var si = new STARTUPINFO(); si.cb = Marshal.SizeOf(si); si.dwFlags = 1; si.wShowWindow = 1;
        PROCESS_INFORMATION pi; var sb = new StringBuilder("\"" + exe + "\"");
        if (CreateProcessW(exe, sb, IntPtr.Zero, IntPtr.Zero, false, flags, IntPtr.Zero, cwd, ref si, out pi)) {
            if (pi.hThread != IntPtr.Zero) CloseHandle(pi.hThread);
            if (pi.hProcess != IntPtr.Zero) CloseHandle(pi.hProcess);
            return pi.dwProcessId;
        }
        return 0u;
    }
}
'@
            $hasType = $true
        } catch { }
        if ($hasType) {
            try { if ([OrcaLegacyDetachedLauncher]::LaunchWithFlags($ExePath, $WorkingDir, [uint32]0x01000608) -gt 0) { return } } catch { }
        }
        try {
            $res = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
                CommandLine = ('"' + $ExePath + '"'); CurrentDirectory = $WorkingDir
            }
            if ($res -and $res.ReturnValue -eq 0 -and $res.ProcessId) { return }
        } catch { }
        if ($hasType) {
            try { if ([OrcaLegacyDetachedLauncher]::LaunchWithFlags($ExePath, $WorkingDir, [uint32]0x00000608) -gt 0) { return } } catch { }
        }
        Start-Process -FilePath $ExePath -WorkingDirectory $WorkingDir | Out-Null
    } finally {
        $env:PSExecutionPolicyPreference = $savedPolicy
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

Write-Host '=== Orca v{ver} Custom Fork Patch Installer (Legacy Partial Mode) ===' -ForegroundColor Cyan

if (-not (Test-Path (Join-Path $BakDir 'app.asar'))) {{
    throw "Missing backup: $(Join-Path $BakDir 'app.asar'). Aborting!"
}}
if (-not (Test-Path (Join-Path $StageDir 'app.asar'))) {{
    throw "Missing staged app.asar in $StageDir. Aborting!"
}}

$procs = Get-Process -Name 'Orca' -ErrorAction SilentlyContinue
if ($procs) {{
    $ans = Read-Host 'Close desktop Orca.exe now and apply custom build? [Y/N]'
    if ($ans -notin @('Y', 'y', 'yes', 'YES')) {{ exit 1 }}
    Stop-OrcaPreservingLayout -Procs $procs
    if (Get-Process -Name 'Orca' -ErrorAction SilentlyContinue) {{
        throw 'Orca.exe is still running. Quit Orca from tray and retry.'
    }}
}}

$srcAsar = Join-Path $StageDir 'app.asar'
$dstAsar = Join-Path $ResDir 'app.asar'
Copy-Item -LiteralPath $srcAsar -Destination $dstAsar -Force
if ((Get-FileHash -LiteralPath $srcAsar -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath $dstAsar -Algorithm SHA256).Hash) {{
    throw 'SHA-256 verification failed for app.asar'
}}

foreach ($sub in $Subtrees) {{
    $srcSub = Join-Path $StageDir (Join-Path 'unpacked' $sub)
    $dstSub = Join-Path $UnpackDir $sub
    if (Test-Path -LiteralPath $dstSub) {{ Remove-Item -LiteralPath $dstSub -Recurse -Force }}
    if (Test-Path -LiteralPath $srcSub) {{
        $parent = Split-Path -Parent $dstSub
        if (-not (Test-Path -LiteralPath $parent)) {{ New-Item -ItemType Directory -Path $parent -Force | Out-Null }}
        Copy-Item -LiteralPath $srcSub -Destination $dstSub -Recurse -Force
    }}
}}

Write-Host 'Custom build applied! Launching Orca...' -ForegroundColor Green
if (Test-Path $OrcaExe) {{ Start-OrcaDetached -ExePath $OrcaExe -WorkingDir (Split-Path -Parent $OrcaExe) }}
"""
    rollback_ps1 = f"""$ErrorActionPreference = 'Stop'

$ResDir    = Split-Path -Parent $PSScriptRoot
$BakDir    = Join-Path $ResDir '_backup-{ver}'
$OrcaExe   = Join-Path (Split-Path -Parent $ResDir) 'Orca.exe'
$UnpackDir = Join-Path $ResDir 'app.asar.unpacked'
$Subtrees  = @({subtrees_ps})

{stop_helper_ps}

if (-not (Test-Path (Join-Path $BakDir 'app.asar'))) {{
    throw "Missing backup: $(Join-Path $BakDir 'app.asar'). Cannot rollback!"
}}

$procs = Get-Process -Name 'Orca' -ErrorAction SilentlyContinue
if ($procs) {{
    $ans = Read-Host 'Close desktop Orca.exe now and restore official v{ver}? [Y/N]'
    if ($ans -notin @('Y', 'y', 'yes', 'YES')) {{ exit 1 }}
    Stop-OrcaPreservingLayout -Procs $procs
    if (Get-Process -Name 'Orca' -ErrorAction SilentlyContinue) {{
        throw 'Orca.exe is still running. Quit Orca from tray and retry.'
    }}
}}

Copy-Item -LiteralPath (Join-Path $BakDir 'app.asar') -Destination (Join-Path $ResDir 'app.asar') -Force
foreach ($sub in $Subtrees) {{
    $srcSub = Join-Path $BakDir (Join-Path 'unpacked' $sub)
    $dstSub = Join-Path $UnpackDir $sub
    if (Test-Path -LiteralPath $dstSub) {{ Remove-Item -LiteralPath $dstSub -Recurse -Force }}
    if (Test-Path -LiteralPath $srcSub) {{
        $parent = Split-Path -Parent $dstSub
        if (-not (Test-Path -LiteralPath $parent)) {{ New-Item -ItemType Directory -Path $parent -Force | Out-Null }}
        Copy-Item -LiteralPath $srcSub -Destination $dstSub -Recurse -Force
    }}
}}

Write-Host 'Rollback completed! Launching official Orca v{ver}...' -ForegroundColor Green
if (Test-Path $OrcaExe) {{ Start-OrcaDetached -ExePath $OrcaExe -WorkingDir (Split-Path -Parent $OrcaExe) }}
"""
    write_utf8_bom_crlf(stage_dir / "apply-patch.ps1", apply_ps1)
    write_utf8_bom_crlf(stage_dir / "rollback-patch.ps1", rollback_ps1)
    def legacy_bat(ps1_name: str) -> bytes:
        lines = [
            "@echo off",
            "setlocal DisableDelayedExpansion",
            'set "script_dir=%~dp0"',
            'set "no_pause=0"',
            'if /i "%~1"=="--no-pause" set "no_pause=1"',
            f'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%script_dir%{ps1_name}"',
            'set "result=%errorlevel%"',
            'if "%no_pause%"=="1" exit /b %result%',
            'if not "%result%"=="0" (',
            "  pause",
            "  exit /b %result%",
            ")",
            "setlocal EnableDelayedExpansion",
            'set "_cc=!cmdcmdline!"',
            'if "!_cc!" NEQ "!_cc:/c=!" (',
            "  echo.",
            "  pause",
            ")",
            "exit /b %result%",
        ]
        return ("\r\n".join(lines) + "\r\n").encode("ascii")

    (stage_dir / "apply-patch.bat").write_bytes(legacy_bat("apply-patch.ps1"))
    (stage_dir / "rollback-patch.bat").write_bytes(legacy_bat("rollback-patch.ps1"))


def run_legacy_win_resources_mode(args: argparse.Namespace, repo_root: Path, repo_ver: str) -> int:
    if args.portable_dir is not None or args.stage_dir is not None:
        print(
            "[ERROR] --win-resources cannot be combined with --portable-dir or --stage-dir.\n"
            "        Omit --win-resources to build a self-contained cross-version full package from cached official binaries.",
            file=sys.stderr,
        )
        return 1
    win_res = Path(args.win_resources).resolve()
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
            f"        Omit --win-resources to build a full cross-version package from cached official GitHub binaries!",
            file=sys.stderr,
        )
        return 1

    rebuilt_subtrees = detect_rebuilt_subtrees(repo_root)
    print(f"[INFO] Legacy --win-resources mode: v{repo_ver}, base: {base_asar}")
    print(f"[INFO] Replacing subtrees from local build: {rebuilt_subtrees}")

    bak_dir.mkdir(parents=True, exist_ok=True)
    if not (bak_dir / "app.asar").is_file():
        shutil.copy2(win_res / "app.asar", bak_dir / "app.asar")
    for sub in rebuilt_subtrees:
        src_u = win_res / "app.asar.unpacked" / sub
        dst_u = bak_dir / "unpacked" / sub
        if src_u.exists() and not dst_u.exists():
            dst_u.parent.mkdir(parents=True, exist_ok=True)
            if src_u.is_dir():
                shutil.copytree(src_u, dst_u)
            else:
                shutil.copy2(src_u, dst_u)

    stage_dir = win_res / f"_patch-{repo_ver}"
    if stage_dir.exists():
        for child in stage_dir.iterdir():
            if child.is_dir() and not child.is_symlink():
                shutil.rmtree(child)
            else:
                child.unlink()
    else:
        stage_dir.mkdir(parents=True, exist_ok=True)

    out_asar, v_header, verified_packed, unpacked_count = repack_custom_asar(
        repo_root, base_asar, base_header, base_offset, rebuilt_subtrees, stage_dir
    )
    generate_legacy_windows_scripts(stage_dir, repo_ver, rebuilt_subtrees)
    print(
        f"[PASS] Staged {out_asar} ({out_asar.stat().st_size:,} bytes; "
        f"{verified_packed} packed files verified, {unpacked_count} unpacked files staged)"
    )
    print(f"[NEXT] Double-click in Windows Explorer: {stage_dir / 'apply-patch.bat'}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(
        description="Build a verified full cross-version Windows Orca custom package from cached official binaries."
    )
    ap.add_argument("--repo-root", required=True, help="Repository root containing package.json and out/")
    ap.add_argument("--portable-dir", type=Path, help="Output directory for portable full ZIP + .sha256")
    ap.add_argument("--no-portable", action="store_true", help="Skip creating portable ZIP (when using --stage-dir)")
    ap.add_argument("--stage-dir", type=Path, help="Output unpacked ready-to-run installer folder")
    ap.add_argument("--base-cache-dir", type=Path, help="Official Windows binary cache root directory")
    ap.add_argument("--official-installer", type=Path, help="Explicit local official setup .exe on cache miss")
    ap.add_argument("--refresh-base", action="store_true", help="Force re-extracting official base cache")
    ap.add_argument("--keep-installer", action="store_true", help="Keep downloaded setup .exe in cache/downloads")
    ap.add_argument(
        "--keep-base-versions",
        type=int,
        help="How many official Windows base versions to retain in cache (default: 2; 0 disables pruning)",
    )
    ap.add_argument(
        "--keep-old-packages",
        action="store_true",
        help="Skip pruning superseded uninstalled custom drafts in Updates dir after packaging",
    )
    ap.add_argument("--win-resources", type=Path, help="Legacy mode: stage partial patch into existing resources/ dir")
    ap.add_argument("--allow-version-mismatch", action="store_true", help="Legacy flag for --win-resources")
    args = ap.parse_args()

    repo_root = Path(args.repo_root).resolve()
    out_dir = repo_root / "out"
    if not (out_dir / "main" / "index.js").is_file() or not (out_dir / "renderer" / "index.html").is_file():
        print("[ERROR] Local build outputs missing under out/main or out/renderer.", file=sys.stderr)
        return 1

    repo_pkg = json.loads((repo_root / "package.json").read_text(encoding="utf-8"))
    repo_ver = str(repo_pkg["version"])

    if args.win_resources is not None:
        return run_legacy_win_resources_mode(args, repo_root, repo_ver)

    dest_dir: Path | None
    if args.no_portable:
        dest_dir = None
    elif args.portable_dir is not None:
        dest_dir = args.portable_dir.expanduser().resolve()
    else:
        default_updates = Path("/mnt/d/Orca/Updates")
        dest_dir = default_updates if default_updates.is_dir() else (repo_root / ".tmp" / "updates")

    if dest_dir is None and args.stage_dir is None:
        print("[ERROR] Nothing to output: specify --portable-dir and/or --stage-dir.", file=sys.stderr)
        return 1

    cache_root = resolve_cache_root(args.base_cache_dir)
    search_dirs = [dest_dir] if dest_dir is not None else []
    base_app_dir, base_manifest = ensure_official_win_base(
        version=repo_ver,
        cache_root=cache_root,
        official_installer=args.official_installer,
        search_dirs=search_dirs,
        refresh=args.refresh_base,
        keep_downloaded_installer=args.keep_installer,
        keep_base_versions=args.keep_base_versions,
    )

    base_asar = base_app_dir / "resources" / "app.asar"
    base_header, base_offset = read_asar_header(base_asar)
    rebuilt_subtrees = detect_rebuilt_subtrees(repo_root)
    print(f"[INFO] Target version: v{repo_ver} (cached official base: {base_app_dir})")
    print(f"[INFO] Overlaying local custom subtrees: {rebuilt_subtrees}")

    # Repack app.asar on native ext4 inside cache_root/<ver>/ so hardlinks & 7z run at maximum speed
    ver_cache_dir = base_app_dir.parent
    with tempfile.TemporaryDirectory(prefix=".asar-repack-", dir=ver_cache_dir) as tmp_stage_str:
        tmp_stage = Path(tmp_stage_str)
        out_asar, v_header, verified_packed, unpacked_count = repack_custom_asar(
            repo_root, base_asar, base_header, base_offset, rebuilt_subtrees, tmp_stage
        )
        print(
            f"[PASS] Repacked custom app.asar ({out_asar.stat().st_size:,} bytes; "
            f"{verified_packed} packed files verified, {unpacked_count} unpacked files built)"
        )

        extract_stage = args.stage_dir.expanduser().resolve() if args.stage_dir is not None else None
        out_zip = package_full_update(
            base_app_dir=base_app_dir,
            base_manifest=base_manifest,
            stage_dir=tmp_stage,
            dest_dir=dest_dir,
            version=repo_ver,
            rebuilt_subtrees=rebuilt_subtrees,
            asar_header=v_header,
            extract_stage_dir=extract_stage,
            work_root=ver_cache_dir,
        )

    if out_zip is not None and dest_dir is not None and not args.keep_old_packages:
        prune_superseded_updates(dest_dir, out_zip, extract_stage)

    if out_zip is not None:
        print(
            f"[READY] Full cross-version Windows package ready: {out_zip}\n"
            f"        Unzip to a new folder and double-click apply-patch.bat (works from any installed Orca version)."
        )
    elif args.stage_dir is not None:
        print(f"[READY] Double-click in Windows Explorer: {args.stage_dir.resolve() / 'apply-patch.bat'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
