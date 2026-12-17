#!/usr/bin/env python3
"""
Manage the versioned official Windows Orca binary base cache (`~/.cache/orca-custom-win-base/<ver>/`).

Workflow:
  1. Fast path (Cache Hit): If `<cache_root>/<ver>/base-manifest.json` and `app/` exist and pass
     version + size + `Orca.exe` / `resources/app.asar` SHA-256 checks, reuse immediately with
     ZERO network calls and ZERO archive extraction.
  2. Cache Miss (Only once per upstream version bump):
     - Query official GitHub Release `stablyai/orca` tag `v<ver>` (`latest.yml` + optional `gh api`)
       for authoritative installer size and SHA-512 / SHA-256 digests.
     - Reuse an existing local installer (`--official-installer`, cache downloads, `--portable-dir`,
       or `/mnt/d/Orca/Updates`) when its cryptographic digest matches upstream, or download
       `orca-windows-setup.exe` from GitHub Releases with retry/resume (`curl` / `gh`).
     - Extract `$PLUGINSDIR/app-64.7z` -> full `app/` tree via `7z` into a temporary staging dir,
       verify embedded `resources/app.asar` `package.json` (`name == "orca"`, `version == <ver>`),
       compute SHA-256 manifest for all official files, and atomically commit `app/` + `base-manifest.json`.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

UPSTREAM_REPO = "stablyai/orca"
DEFAULT_CACHE_ROOT = Path.home() / ".cache" / "orca-custom-win-base"
MANIFEST_SCHEMA_VERSION = 1
DEFAULT_KEEP_BASE_VERSIONS = 2
STALE_WORKDIR_AGE_SECONDS = 3600
STALE_WORK_PREFIXES = (".extracting-", ".asar-repack-", ".pkg-work-")


def file_hashes(path: Path, need_sha512: bool = False) -> tuple[int, str, str | None]:
    h256 = hashlib.sha256()
    h512 = hashlib.sha512() if need_sha512 else None
    total = 0
    with path.open("rb") as f:
        while chunk := f.read(4 * 1024 * 1024):
            total += len(chunk)
            h256.update(chunk)
            if h512 is not None:
                h512.update(chunk)
    b64_512 = base64.b64encode(h512.digest()).decode("ascii") if h512 is not None else None
    return total, h256.hexdigest(), b64_512


def sha256_file(path: Path) -> str:
    with path.open("rb") as f:
        if hasattr(hashlib, "file_digest"):
            return hashlib.file_digest(f, "sha256").hexdigest()
        h = hashlib.sha256()
        while chunk := f.read(4 * 1024 * 1024):
            h.update(chunk)
        return h.hexdigest()


def find_7z() -> str | None:
    return shutil.which("7z") or shutil.which("7zz")


def read_asar_package_json(asar_path: Path) -> dict:
    with asar_path.open("rb") as f:
        header_raw = f.read(16)
        if len(header_raw) < 16:
            raise ValueError(f"Truncated ASAR header in {asar_path}")
        p1, hp_size, p2, str_len = struct.unpack("<IIII", header_raw)
        if p1 != 4 or hp_size != 4 + p2:
            raise ValueError(f"Invalid ASAR header magic in {asar_path}")
        header = json.loads(f.read(str_len).decode("utf-8"))
        base_offset = 8 + hp_size
        pkg_node = header.get("files", {}).get("package.json")
        if not pkg_node or "offset" not in pkg_node:
            raise ValueError(f"Missing package.json inside {asar_path}")
        f.seek(base_offset + int(pkg_node["offset"]))
        return json.loads(f.read(int(pkg_node["size"])).decode("utf-8"))


def resolve_cache_root(explicit_dir: Path | None = None) -> Path:
    if explicit_dir is not None:
        return explicit_dir.expanduser().resolve()
    env_dir = os.environ.get("ORCA_WIN_BASE_CACHE", "").strip()
    if env_dir:
        return Path(env_dir).expanduser().resolve()
    return DEFAULT_CACHE_ROOT.resolve()


def resolve_keep_base_versions(explicit: int | None = None) -> int:
    if explicit is not None:
        return max(0, int(explicit))
    raw = os.environ.get("ORCA_WIN_BASE_KEEP", "").strip()
    if raw:
        try:
            return max(0, int(raw))
        except ValueError:
            pass
    return DEFAULT_KEEP_BASE_VERSIONS


def parse_semver_key(name: str) -> tuple[int, int, int] | None:
    m = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)", name)
    if not m:
        return None
    return int(m.group(1)), int(m.group(2)), int(m.group(3))


def cleanup_stale_cache_workdirs(
    cache_root: Path,
    max_age_seconds: int = STALE_WORKDIR_AGE_SECONDS,
) -> list[str]:
    """Sweep interrupted `.extracting-*` / `.asar-repack-*` / `.pkg-work-*` dirs and stale `.part` downloads."""
    if not cache_root.is_dir() or cache_root.is_symlink():
        return []
    cutoff = time.time() - max_age_seconds
    removed: list[str] = []

    def is_stale(path: Path) -> bool:
        if max_age_seconds <= 0:
            return True
        try:
            return path.stat().st_mtime < cutoff
        except OSError:
            return False

    scan_dirs = [cache_root]
    for child in cache_root.iterdir():
        if child.is_dir() and not child.is_symlink() and parse_semver_key(child.name) is not None:
            scan_dirs.append(child)

    for parent in scan_dirs:
        try:
            entries = list(parent.iterdir())
        except OSError:
            continue
        for entry in entries:
            if entry.is_symlink() or not entry.name.startswith(STALE_WORK_PREFIXES):
                continue
            if not is_stale(entry):
                continue
            rel = entry.relative_to(cache_root).as_posix()
            try:
                if entry.is_dir():
                    shutil.rmtree(entry)
                else:
                    entry.unlink()
                removed.append(rel)
            except OSError:
                pass

    dl_dir = cache_root / "downloads"
    if dl_dir.is_dir() and not dl_dir.is_symlink():
        for entry in dl_dir.iterdir():
            if entry.is_symlink() or not entry.is_file() or not entry.name.endswith(".part"):
                continue
            if not is_stale(entry):
                continue
            try:
                entry.unlink()
                removed.append(entry.relative_to(cache_root).as_posix())
            except OSError:
                pass

    for rel in removed:
        print(f"[CLEAN] Removed stale base cache scratch: {cache_root / rel}")
    return removed


def prune_old_base_caches(
    cache_root: Path,
    keep_version: str | None = None,
    keep_count: int | None = None,
) -> list[str]:
    """Keep the target version plus the newest `keep_count - 1` cached official versions (`0` disables pruning)."""
    effective_keep = resolve_keep_base_versions(keep_count)
    if effective_keep <= 0 or not cache_root.is_dir() or cache_root.is_symlink():
        return []

    candidates: list[tuple[tuple[int, int, int], float, Path]] = []
    for child in cache_root.iterdir():
        if not child.is_dir() or child.is_symlink():
            continue
        key = parse_semver_key(child.name)
        if key is None:
            continue
        try:
            mtime = child.stat().st_mtime
        except OSError:
            mtime = 0.0
        candidates.append((key, mtime, child))

    if len(candidates) <= effective_keep:
        return []

    candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
    keep_names: set[str] = set()
    if keep_version:
        clean_ver = keep_version.lstrip("v")
        if any(item[2].name == clean_ver for item in candidates):
            keep_names.add(clean_ver)
    for _key, _mtime, path in candidates:
        if len(keep_names) >= effective_keep:
            break
        keep_names.add(path.name)

    removed: list[str] = []
    for _key, _mtime, path in candidates:
        if path.name in keep_names:
            continue
        shutil.rmtree(path, ignore_errors=True)
        if not path.exists():
            removed.append(path.name)
            print(f"[CLEAN] Pruned old official Windows base cache: {path}")
    return removed


def verify_cached_base(ver_dir: Path, version: str) -> dict | None:
    manifest_path = ver_dir / "base-manifest.json"
    app_dir = ver_dir / "app"
    if not manifest_path.is_file() or not app_dir.is_dir():
        return None
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        if (
            manifest.get("schemaVersion") != MANIFEST_SCHEMA_VERSION
            or manifest.get("version") != version
            or not isinstance(manifest.get("files"), dict)
            or not manifest["files"]
        ):
            return None

        files_map: dict[str, dict] = manifest["files"]
        orca_exe = app_dir / "Orca.exe"
        base_asar = app_dir / "resources" / "app.asar"
        if not orca_exe.is_file() or not base_asar.is_file():
            return None

        # Fast O(N) stat check on every file + cryptographic SHA-256 check on Orca.exe & app.asar
        for rel, meta in files_map.items():
            fp = app_dir / rel
            st = fp.stat()
            if st.st_size != int(meta["size"]):
                return None

        if sha256_file(base_asar) != manifest.get("officialAsarSha256"):
            return None
        if sha256_file(orca_exe) != manifest.get("orcaExeSha256"):
            return None

        pkg = read_asar_package_json(base_asar)
        if pkg.get("name") != "orca" or pkg.get("version") != version:
            return None

        return manifest
    except (OSError, ValueError, KeyError, json.JSONDecodeError):
        return None


def parse_latest_yml(yml_text: str) -> dict:
    info: dict[str, str | int] = {}
    ver_m = re.search(r"(?m)^version:\s*['\"]?([^\s'\"]+)['\"]?\s*$", yml_text)
    path_m = re.search(r"(?m)^path:\s*['\"]?([^\r\n'\"]+)['\"]?\s*$", yml_text)
    sha512_m = re.search(r"(?m)^sha512:\s*['\"]?([A-Za-z0-9+/=]+)['\"]?\s*$", yml_text)
    size_m = re.search(r"(?m)^\s*size:\s*(\d+)\s*$", yml_text)
    if ver_m:
        info["version"] = ver_m.group(1)
    if path_m:
        info["assetName"] = path_m.group(1).strip()
    if sha512_m:
        info["sha512Base64"] = sha512_m.group(1).strip()
    if size_m:
        info["size"] = int(size_m.group(1))
    return info


def fetch_release_installer_meta(version: str) -> dict:
    """
    Fetch authoritative Windows x64 installer metadata from GitHub Release `v<version>`.
    Combines `latest.yml` (direct HTTPS, no API rate limit) and `gh api` (when available) for SHA-256.
    """
    tag = f"v{version}"
    meta: dict = {
        "version": version,
        "tag": tag,
        "assetName": "orca-windows-setup.exe",
        "downloadUrl": f"https://github.com/{UPSTREAM_REPO}/releases/download/{tag}/orca-windows-setup.exe",
        "size": None,
        "sha256": None,
        "sha512Base64": None,
    }

    # 1. Try `latest.yml` via direct HTTPS (or curl fallback for proxy environments)
    latest_url = f"https://github.com/{UPSTREAM_REPO}/releases/download/{tag}/latest.yml"
    yml_text: str | None = None
    try:
        req = urllib.request.Request(latest_url, headers={"User-Agent": "orca-custom-packager/1.0"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            yml_text = resp.read().decode("utf-8", errors="replace")
    except (urllib.error.URLError, TimeoutError, OSError):
        if shutil.which("curl"):
            proc = subprocess.run(
                ["curl", "-fsSL", "--connect-timeout", "10", "--max-time", "20", latest_url],
                capture_output=True,
                text=True,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                yml_text = proc.stdout

    if yml_text:
        parsed = parse_latest_yml(yml_text)
        if parsed.get("version") and parsed["version"] != version:
            raise RuntimeError(
                f"Upstream {tag}/latest.yml reported version {parsed['version']}, expected {version}"
            )
        if parsed.get("assetName"):
            meta["assetName"] = str(parsed["assetName"])
            meta["downloadUrl"] = (
                f"https://github.com/{UPSTREAM_REPO}/releases/download/{tag}/{meta['assetName']}"
            )
        if parsed.get("size"):
            meta["size"] = int(parsed["size"])
        if parsed.get("sha512Base64"):
            meta["sha512Base64"] = str(parsed["sha512Base64"])

    # 2. Query `gh api` if available to also obtain GitHub's asset `sha256:<hex>` digest
    if shutil.which("gh"):
        proc = subprocess.run(
            ["gh", "api", f"repos/{UPSTREAM_REPO}/releases/tags/{tag}"],
            capture_output=True,
            text=True,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            try:
                rel = json.loads(proc.stdout)
                candidates = (
                    meta["assetName"],
                    f"orca-windows-setup-{version}-x64.exe",
                    "orca-windows-setup-x64.exe",
                    "orca-windows-setup.exe",
                )
                chosen = None
                for asset in rel.get("assets", []):
                    name = asset.get("name", "")
                    if name in candidates and "arm64" not in name and not name.endswith(".blockmap"):
                        chosen = asset
                        break
                if chosen:
                    meta["assetName"] = chosen["name"]
                    meta["downloadUrl"] = chosen["browser_download_url"]
                    meta["size"] = int(chosen["size"])
                    digest = chosen.get("digest") or ""
                    if digest.startswith("sha256:"):
                        meta["sha256"] = digest.split(":", 1)[1].lower()
            except (json.JSONDecodeError, KeyError, ValueError):
                pass

    return meta


def verify_installer_against_meta(path: Path, meta: dict) -> tuple[bool, str, str | None]:
    """
    Verify an installer file against release metadata (size + SHA-256 and/or SHA-512).
    Returns (matches, sha256_hex, sha512_b64).
    """
    if not path.is_file():
        return False, "", None
    expected_size = meta.get("size")
    if expected_size is not None and path.stat().st_size != int(expected_size):
        return False, "", None

    need_512 = bool(meta.get("sha512Base64"))
    actual_size, actual_256, actual_512 = file_hashes(path, need_sha512=need_512)
    if expected_size is not None and actual_size != int(expected_size):
        return False, actual_256, actual_512
    if meta.get("sha256") and actual_256.lower() != str(meta["sha256"]).lower():
        return False, actual_256, actual_512
    if meta.get("sha512Base64") and actual_512 != str(meta["sha512Base64"]):
        return False, actual_256, actual_512
    return True, actual_256, actual_512


def download_official_installer(meta: dict, dest_path: Path) -> tuple[str, str | None]:
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    part_path = dest_path.with_suffix(dest_path.suffix + ".part")
    url = str(meta["downloadUrl"])
    tag = str(meta["tag"])
    asset_name = str(meta["assetName"])

    print(f"[INFO] Downloading official Windows installer ({asset_name}) from {UPSTREAM_REPO} {tag} ...")
    downloaded = False

    if shutil.which("curl"):
        cmd = [
            "curl",
            "-fL",
            "--retry",
            "3",
            "--retry-delay",
            "2",
            "-C",
            "-",
            "-o",
            str(part_path),
            url,
        ]
        res = subprocess.run(cmd)
        if res.returncode == 0 and part_path.is_file():
            downloaded = True
        else:
            # Retry once from scratch in case an outdated partial `.part` caused range 416
            part_path.unlink(missing_ok=True)
            cmd_fresh = ["curl", "-fL", "--retry", "3", "--retry-delay", "2", "-o", str(part_path), url]
            if subprocess.run(cmd_fresh).returncode == 0 and part_path.is_file():
                downloaded = True

    if not downloaded and shutil.which("gh"):
        part_path.unlink(missing_ok=True)
        with tempfile.TemporaryDirectory(dir=dest_path.parent) as gh_tmp:
            res = subprocess.run(
                ["gh", "release", "download", tag, "-R", UPSTREAM_REPO, "-p", asset_name, "-D", gh_tmp]
            )
            fetched = Path(gh_tmp) / asset_name
            if res.returncode == 0 and fetched.is_file():
                fetched.replace(part_path)
                downloaded = True

    if not downloaded:
        raise RuntimeError(f"Failed to download {url}")

    if not meta.get("sha256") and not meta.get("sha512Base64"):
        raise RuntimeError(
            f"Refusing unverified network download for {tag}: neither latest.yml sha512 nor GitHub API sha256 digest was available."
        )

    ok, sha256_hex, sha512_b64 = verify_installer_against_meta(part_path, meta)
    if not ok:
        part_path.unlink(missing_ok=True)
        raise RuntimeError(
            f"Checksum/size verification failed for downloaded installer {asset_name} ({tag})!"
        )

    part_path.replace(dest_path)
    print(f"[OK] Verified downloaded installer SHA-256: {sha256_hex}")
    return sha256_hex, sha512_b64


def extract_and_commit_base(
    installer_path: Path,
    installer_sha256: str,
    installer_sha512: str | None,
    ver_dir: Path,
    version: str,
) -> dict:
    seven_zip = find_7z()
    if not seven_zip:
        raise RuntimeError("`7z` or `7zz` is required to unpack the official NSIS installer.")

    ver_dir.mkdir(parents=True, exist_ok=True)
    # Clean up any leftover interrupted `.extracting-*` directories from crashed prior runs
    for stale in ver_dir.glob(".extracting-*"):
        if stale.is_dir():
            shutil.rmtree(stale, ignore_errors=True)

    tmp_work = Path(tempfile.mkdtemp(prefix=".extracting-", dir=ver_dir))
    try:
        nsis_dir = tmp_work / "nsis"
        extract_app_dir = tmp_work / "app"
        nsis_dir.mkdir(parents=True, exist_ok=True)
        extract_app_dir.mkdir(parents=True, exist_ok=True)

        print(f"[INFO] Extracting $PLUGINSDIR/app-64.7z from {installer_path.name} ...")
        r1 = subprocess.run(
            [seven_zip, "e", "-y", str(installer_path), "$PLUGINSDIR/app-64.7z", f"-o{nsis_dir}"],
            capture_output=True,
            text=True,
        )
        inner_7z = nsis_dir / "app-64.7z"
        if r1.returncode != 0 or not inner_7z.is_file():
            raise RuntimeError(
                f"Failed to extract $PLUGINSDIR/app-64.7z from {installer_path}:\n{r1.stderr or r1.stdout}"
            )

        print(f"[INFO] Unpacking official Orca v{version} Windows binary tree ...")
        r2 = subprocess.run(
            [seven_zip, "x", "-y", str(inner_7z), f"-o{extract_app_dir}"],
            capture_output=True,
            text=True,
        )
        inner_7z.unlink(missing_ok=True)
        if r2.returncode != 0:
            raise RuntimeError(f"Failed to unpack app-64.7z:\n{r2.stderr or r2.stdout}")

        orca_exe = extract_app_dir / "Orca.exe"
        base_asar = extract_app_dir / "resources" / "app.asar"
        if not orca_exe.is_file() or not base_asar.is_file():
            raise RuntimeError(
                f"Unpacked installer did not contain expected Orca.exe and resources/app.asar"
            )

        pkg = read_asar_package_json(base_asar)
        if pkg.get("name") != "orca" or pkg.get("version") != version:
            raise RuntimeError(
                f"Installer version mismatch: embedded app.asar is {pkg.get('name')}@{pkg.get('version')}, expected orca@{version}"
            )

        print(f"[INFO] Computing SHA-256 manifest across unpacked official v{version} files ...")
        files_manifest: dict[str, dict] = {}
        all_files = sorted(p for p in extract_app_dir.rglob("*") if p.is_file())
        for fp in all_files:
            if fp.is_symlink():
                raise RuntimeError(f"Unexpected symlink inside official installer: {fp}")
            rel = fp.relative_to(extract_app_dir).as_posix()
            files_manifest[rel] = {
                "size": fp.stat().st_size,
                "sha256": sha256_file(fp),
            }

        manifest = {
            "schemaVersion": MANIFEST_SCHEMA_VERSION,
            "version": version,
            "installerName": installer_path.name,
            "installerSize": installer_path.stat().st_size,
            "installerSha256": installer_sha256,
            "installerSha512Base64": installer_sha512,
            "orcaExeSha256": files_manifest["Orca.exe"]["sha256"],
            "officialAsarSha256": files_manifest["resources/app.asar"]["sha256"],
            "fileCount": len(files_manifest),
            "files": files_manifest,
        }

        final_app_dir = ver_dir / "app"
        final_manifest = ver_dir / "base-manifest.json"
        final_manifest.unlink(missing_ok=True)
        if final_app_dir.exists():
            shutil.rmtree(final_app_dir)

        extract_app_dir.replace(final_app_dir)
        tmp_manifest = ver_dir / ".base-manifest.json.tmp"
        tmp_manifest.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        tmp_manifest.replace(final_manifest)
        print(
            f"[PASS] Cached official Windows base v{version} -> {final_app_dir} "
            f"({len(files_manifest):,} files verified)"
        )
        return manifest
    finally:
        shutil.rmtree(tmp_work, ignore_errors=True)


def ensure_official_win_base(
    version: str,
    cache_root: Path | None = None,
    official_installer: Path | None = None,
    search_dirs: list[Path] | None = None,
    refresh: bool = False,
    keep_downloaded_installer: bool = False,
    keep_base_versions: int | None = None,
) -> tuple[Path, dict]:
    """
    Ensure `<cache_root>/<version>/app` + `base-manifest.json` is populated and verified.
    Returns `(app_dir, manifest)`.
    """
    root = resolve_cache_root(cache_root)
    ver_dir = root / version
    cleanup_stale_cache_workdirs(root)

    if not refresh:
        cached = verify_cached_base(ver_dir, version)
        if cached is not None:
            print(
                f"[CACHE HIT] Reusing verified official Windows v{version} binary base: "
                f"{ver_dir / 'app'} ({cached['fileCount']:,} files)"
            )
            prune_old_base_caches(root, keep_version=version, keep_count=keep_base_versions)
            return ver_dir / "app", cached

    meta = fetch_release_installer_meta(version)
    has_remote_digest = bool(meta.get("sha256") or meta.get("sha512Base64"))

    chosen_installer: Path | None = None
    installer_sha256 = ""
    installer_sha512: str | None = None
    temp_downloaded: Path | None = None

    if official_installer is not None:
        inst = official_installer.expanduser().resolve()
        if not inst.is_file():
            raise FileNotFoundError(f"--official-installer not found: {inst}")
        if has_remote_digest:
            ok, h256, h512 = verify_installer_against_meta(inst, meta)
            if not ok:
                raise RuntimeError(
                    f"Provided --official-installer {inst} failed official GitHub Release v{version} digest verification!"
                )
            installer_sha256, installer_sha512 = h256, h512
        else:
            _, installer_sha256, installer_sha512 = file_hashes(inst, need_sha512=True)
            print(
                f"[WARN] Offline mode: could not reach GitHub Release metadata for v{version}; "
                f"will verify embedded app.asar version strictly after extraction."
            )
        chosen_installer = inst
    else:
        # Search local candidate directories before hitting the network for 220MB
        candidate_dirs: list[Path] = [root / "downloads", ver_dir]
        if search_dirs:
            candidate_dirs.extend(d for d in search_dirs if d is not None)
        default_win_updates = Path("/mnt/d/Orca/Updates")
        if default_win_updates.is_dir():
            candidate_dirs.append(default_win_updates)

        candidate_names = [
            f"orca-windows-setup-{version}-x64.exe",
            f"orca-windows-setup-{version}.exe",
            str(meta.get("assetName") or "orca-windows-setup.exe"),
        ]
        seen: set[Path] = set()
        for d in candidate_dirs:
            if not d.is_dir():
                continue
            for name in candidate_names:
                cand = (d / name).resolve()
                if cand in seen or not cand.is_file():
                    continue
                seen.add(cand)
                if has_remote_digest:
                    ok, h256, h512 = verify_installer_against_meta(cand, meta)
                    if ok:
                        print(f"[INFO] Found verified local official installer: {cand}")
                        chosen_installer = cand
                        installer_sha256, installer_sha512 = h256, h512
                        break
            if chosen_installer is not None:
                break

        if chosen_installer is None:
            dl_target = root / "downloads" / f"orca-windows-setup-{version}-x64.exe"
            installer_sha256, installer_sha512 = download_official_installer(meta, dl_target)
            chosen_installer = dl_target
            if not keep_downloaded_installer:
                temp_downloaded = dl_target

    try:
        manifest = extract_and_commit_base(
            chosen_installer,
            installer_sha256,
            installer_sha512,
            ver_dir,
            version,
        )
    finally:
        if temp_downloaded is not None and temp_downloaded.is_file():
            temp_downloaded.unlink(missing_ok=True)

    prune_old_base_caches(root, keep_version=version, keep_count=keep_base_versions)
    return ver_dir / "app", manifest


def main() -> int:
    ap = argparse.ArgumentParser(description="Ensure or prune cached official Windows Orca binary base.")
    ap.add_argument("--version", help="Target Orca semver (e.g. 1.4.312)")
    ap.add_argument("--base-cache-dir", type=Path, help="Override base cache root directory")
    ap.add_argument("--official-installer", type=Path, help="Explicit local official setup .exe")
    ap.add_argument("--refresh", action="store_true", help="Force re-extraction even if cached")
    ap.add_argument(
        "--keep-installer",
        action="store_true",
        help="Keep downloaded setup .exe in <cache>/downloads after extracting app/",
    )
    ap.add_argument(
        "--keep-base-versions",
        type=int,
        help=f"How many official binary versions to retain in cache (default: {DEFAULT_KEEP_BASE_VERSIONS}; 0 disables pruning)",
    )
    ap.add_argument(
        "--prune-only",
        action="store_true",
        help="Only sweep stale scratch dirs and prune old cached versions without downloading/extracting",
    )
    ap.add_argument(
        "--stale-age",
        type=int,
        default=STALE_WORKDIR_AGE_SECONDS,
        help="Age threshold in seconds for sweeping stale scratch dirs during --prune-only",
    )
    args = ap.parse_args()

    if args.prune_only:
        root = resolve_cache_root(args.base_cache_dir)
        removed_tmp = cleanup_stale_cache_workdirs(root, max_age_seconds=args.stale_age)
        removed_vers = prune_old_base_caches(
            root,
            keep_version=args.version,
            keep_count=args.keep_base_versions,
        )
        print(
            f"[CLEAN] Base cache prune complete ({root}): "
            f"{len(removed_tmp)} scratch item(s), {len(removed_vers)} old version(s) removed"
        )
        return 0

    if not args.version:
        ap.error("--version is required unless --prune-only is set")

    app_dir, manifest = ensure_official_win_base(
        version=args.version.lstrip("v"),
        cache_root=args.base_cache_dir,
        official_installer=args.official_installer,
        refresh=args.refresh,
        keep_downloaded_installer=args.keep_installer,
        keep_base_versions=args.keep_base_versions,
    )
    print(f"[READY] app_dir={app_dir} files={manifest['fileCount']} asar={manifest['officialAsarSha256'][:12]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
