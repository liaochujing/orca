"""Bundle a verified full cross-version Windows Orca custom package."""

from __future__ import annotations

import hashlib
import os
import shutil
import subprocess
import tempfile
import time
import zipfile
from pathlib import Path


def sha256(path: Path) -> str:
    with path.open("rb") as file:
        if hasattr(hashlib, "file_digest"):
            return hashlib.file_digest(file, "sha256").hexdigest()
        digest = hashlib.sha256()
        while chunk := file.read(4 * 1024 * 1024):
            digest.update(chunk)
        return digest.hexdigest()


def windows_text(text: str) -> bytes:
    clean = text.lstrip("\ufeff").replace("\ufeff", "")
    return clean.replace("\r\n", "\n").replace("\n", "\r\n").encode("utf-8-sig")


def launcher(action: str) -> bytes:
    lines = [
        "@echo off",
        "setlocal DisableDelayedExpansion",
        'set "script_dir=%~dp0"',
        f'set "action={action}"',
        'set "no_pause=0"',
        ":parse_args",
        'if "%~1"=="" goto args_done',
        'if /i "%~1"=="--check" (',
        '  set "action=Check"',
        "  shift /1",
        "  goto parse_args",
        ")",
        'if /i "%~1"=="--no-pause" (',
        '  set "no_pause=1"',
        "  shift /1",
        "  goto parse_args",
        ")",
        "exit /b 2",
        ":args_done",
        r'"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile '
        '-ExecutionPolicy RemoteSigned -File "%script_dir%update.ps1" -Action %action%',
        'set "result=%errorlevel%"',
        'if "%no_pause%"=="1" exit /b %result%',
        'if not "%result%"=="0" (',
        "  pause",
        "  exit /b %result%",
        ")",
        'if "%action%"=="Check" exit /b %result%',
        "setlocal EnableDelayedExpansion",
        'set "_cc=!cmdcmdline!"',
        'if "!_cc!" NEQ "!_cc:/c=!" (',
        "  echo.",
        "  pause",
        ")",
        "exit /b %result%",
    ]
    return ("\r\n".join(lines) + "\r\n").encode("ascii")


def link_or_copy(src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.link(src, dst)
    except OSError:
        shutil.copy2(src, dst)


def build_full_guide_text(version: str) -> str:
    return f"""Orca Windows 完整定制更新包 · {version}

1. 适用范围：内含官方签名的 Orca {version} 完整 Windows 运行时二进制与当前全部桌面定制，支持从任意已安装旧版本直接跨版本升级，也支持同版本定制修订直接覆盖更新。保留本机账号、布局方案、配对信息和本地设置。
2. 解压准备：将整个 ZIP 复制到本机，解压到一个新目录（如 D:\\Orca\\Updates\\{version}-Custom）。若 Windows 标记了下载文件，请核对 SHA-256 后在 ZIP 属性中解除锁定再解压。保留内层 payload.zip 原样，不要解压内层压缩包。
3. 一键安装：保存正在编辑的内容，双击 apply-patch.bat。脚本会先在临时目录完整校验全部应用文件（不打断运行中的 Orca），校验通过后仅请求主窗口优雅退出以保留副屏与分屏布局，自动建立更新前完整快照并完成更新与重启。
4. 跨版本服务端提醒：若本机从旧版本跨版本升级到 {version}，而连接的 WSL 内 orca-server 仍停留在旧版本，请同步升级 WSL 侧 orca-server 至 v{version} 并确认 orca-ide status 就绪，以免桌面端与服务端协议版本不一致。
5. 一键跨版本回滚：双击同一份解压目录中的 rollback-patch.bat。脚本会校验本机备份完整性，优雅关闭 Orca 并完整恢复更新前版本的全部程序文件（含旧版 Orca.exe、DLL 与资源），随后重新启动。回滚前请保留安装目录同级（或目录内）以 _before-app- 开头的备份文件夹。
6. 命令行参数：
   - 仅校验更新包与当前客户端状态（不关闭 Orca、不改文件）：
     .\\apply-patch.bat --check
   - 手动指定安装目录：
     powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File ".\\update.ps1" -Action Apply -InstallDir "D:\\Orca\\App"
7. 自动清理：若将 ZIP 和解压目录放在 Orca 安装根目录下的 Updates 文件夹中，安装成功后会自动清理可核对的更早定制 ZIP、对应 .sha256 与干净解压目录，保留当前更新包、回滚备份、官方安装程序以及含有自定义文件的目录。"""


def create_zip_archive(src_dir: Path, zip_path: Path) -> None:
    """Create a standard Deflate ZIP from `src_dir` contents using multi-threaded `7z`/`7zz` when available."""
    seven_zip = shutil.which("7z") or shutil.which("7zz")
    if seven_zip:
        proc = subprocess.run(
            [seven_zip, "a", "-tzip", "-mx=5", "-mmt=on", str(zip_path), "."],
            cwd=src_dir,
            capture_output=True,
            text=True,
        )
        if proc.returncode == 0 and zip_path.is_file():
            return
        zip_path.unlink(missing_ok=True)

    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for fp in sorted(p for p in src_dir.rglob("*") if p.is_file()):
            zf.write(fp, fp.relative_to(src_dir).as_posix())


def package_full_update(
    base_app_dir: Path,
    base_manifest: dict,
    stage_dir: Path,
    dest_dir: Path | None,
    version: str,
    rebuilt_subtrees: list[str],
    asar_header: dict,
    extract_stage_dir: Path | None = None,
    work_root: Path | None = None,
) -> Path | None:
    """
    Assemble a complete cross-version Windows `App/` payload combining:
      - Cached official `base_app_dir` binaries/DLLs/locales/resources
      - Freshly repacked `stage_dir / "app.asar"`
      - Freshly built `stage_dir / "unpacked" / <rebuilt_subtrees>`
      - Line-delimited cryptographic `_orca-manifest.txt` (`<sha256>|<size>|<win_rel_path>`)
    """
    source = Path(__file__).parent
    archive = stage_dir / "app.asar"
    archive_digest = sha256(archive)
    archive_size = archive.stat().st_size

    # Keep temporary staging on the same Linux ext4 filesystem as base_app_dir when possible
    # so hardlinking 5,150+ unchanged official binaries takes ~30ms and zero disk duplication.
    effective_work_parent = work_root or base_app_dir.parent
    effective_work_parent.mkdir(parents=True, exist_ok=True)

    replaced_unpacked_prefixes = tuple(f"resources/app.asar.unpacked/{sub}" for sub in rebuilt_subtrees)

    def is_replaced_in_base(rel_posix: str) -> bool:
        if rel_posix == "resources/app.asar":
            return True
        for pref in replaced_unpacked_prefixes:
            if rel_posix == pref or rel_posix.startswith(pref + "/"):
                return True
        return False

    with tempfile.TemporaryDirectory(prefix=".pkg-work-", dir=effective_work_parent) as tmp_str:
        tmp_dir = Path(tmp_str)
        payload_tree = tmp_dir / "tree"
        payload_tree.mkdir(parents=True, exist_ok=True)

        # Map of relative POSIX path -> (size, sha256_hex)
        merged_files: dict[str, tuple[int, str]] = {}
        base_files: dict[str, dict] = base_manifest["files"]

        # 1. Hardlink/copy all non-replaced official files from cached base_app_dir
        for rel_posix, meta in base_files.items():
            if is_replaced_in_base(rel_posix):
                continue
            src_fp = base_app_dir / rel_posix
            if not src_fp.is_file():
                raise FileNotFoundError(f"Missing cached official file: {src_fp}")
            link_or_copy(src_fp, payload_tree / rel_posix)
            merged_files[rel_posix] = (int(meta["size"]), str(meta["sha256"]).lower())

        # 2. Place freshly repacked resources/app.asar
        link_or_copy(archive, payload_tree / "resources" / "app.asar")
        merged_files["resources/app.asar"] = (archive_size, archive_digest.lower())

        # 3. Walk freshly built unpacked files in `asar_header` and verify every SHA-256
        def include_unpacked(node: dict, asar_rel: str) -> None:
            if "files" in node:
                for name, child in node["files"].items():
                    include_unpacked(child, f"{asar_rel}/{name}")
            elif node.get("unpacked"):
                src_u = stage_dir / "unpacked" / asar_rel
                expected_hash = str(node["integrity"]["hash"]).lower()
                actual_hash = sha256(src_u).lower()
                if actual_hash != expected_hash:
                    raise ValueError(f"Unpacked file SHA-256 mismatch: {asar_rel}")
                app_rel = f"resources/app.asar.unpacked/{asar_rel}"
                link_or_copy(src_u, payload_tree / app_rel)
                merged_files[app_rel] = (src_u.stat().st_size, actual_hash)

        out_root_node = asar_header.get("files", {}).get("out", {})
        for subtree in rebuilt_subtrees:
            if subtree == "out/package.json":
                pkg_node = out_root_node.get("files", {}).get("package.json")
                if pkg_node:
                    include_unpacked(pkg_node, "out/package.json")
            elif subtree.startswith("out/"):
                sub_name = Path(subtree).name
                sub_node = out_root_node.get("files", {}).get(sub_name)
                if sub_node:
                    include_unpacked(sub_node, subtree)

        if "Orca.exe" not in merged_files or "resources/app.asar" not in merged_files:
            raise RuntimeError("Merged full package is missing Orca.exe or resources/app.asar")

        orca_exe_hash = merged_files["Orca.exe"][1]

        # 4. Write deterministic line-delimited manifest `_orca-manifest.txt` (O(N) 12ms parse in PS 5.1)
        manifest_lines = [
            f"# format=orca-full-manifest-v2",
            f"# version={version}",
            f"# fileCount={len(merged_files)}",
            f"# archiveSha256={archive_digest.upper()}",
            f"# orcaExeSha256={orca_exe_hash.upper()}",
        ]
        for rel_posix in sorted(merged_files.keys()):
            f_size, f_hash = merged_files[rel_posix]
            rel_win = rel_posix.replace("/", "\\")
            manifest_lines.append(f"{f_hash.upper()}|{f_size}|{rel_win}")

        manifest_file = payload_tree / "_orca-manifest.txt"
        manifest_bytes = ("\n".join(manifest_lines) + "\n").encode("utf-8")
        manifest_file.write_bytes(manifest_bytes)
        manifest_digest = hashlib.sha256(manifest_bytes).hexdigest()

        # 5. Compress `payload.zip` and verify CRC integrity
        payload_zip = tmp_dir / "payload.zip"
        print(f"[INFO] Compressing full Windows payload ({len(merged_files):,} files) ...")
        create_zip_archive(payload_tree, payload_zip)
        with zipfile.ZipFile(payload_zip) as zcheck:
            if bad := zcheck.testzip():
                raise ValueError(f"payload.zip CRC readback failed on entry: {bad}")
        payload_digest = sha256(payload_zip)

        # 6. Render `update.ps1` and `使用说明.txt` (use utf-8-sig on read so embedded files never inject mid-script BOMs)
        cleanup_src = (source / "portable-cleanup.ps1").read_text(encoding="utf-8-sig").lstrip("\ufeff").rstrip()
        script = (source / "portable-update.ps1").read_text(encoding="utf-8-sig").lstrip("\ufeff")
        script = (
            script.replace("@VERSION@", version)
            .replace("@BUILT@", str(time.time_ns()))
            .replace("# @CLEANUP@", cleanup_src)
            .replace("@ARCHIVE@", archive_digest.lower())
            .replace("@ORCAEXE@", orca_exe_hash.lower())
            .replace("@MANIFEST@", manifest_digest.lower())
            .replace("@PAYLOAD@", payload_digest.lower())
            .replace("@REBUILT@", ", ".join(f"'{Path(item).name}'" for item in rebuilt_subtrees))
        )
        instructions_bytes = windows_text(build_full_guide_text(version))
        apply_bat_bytes = launcher("Apply")
        rollback_bat_bytes = launcher("Rollback")
        update_ps1_bytes = windows_text(script)

        # Optional unpacked ready-to-click folder (`--stage-dir`)
        if extract_stage_dir is not None:
            extract_stage_dir.mkdir(parents=True, exist_ok=True)
            for child in list(extract_stage_dir.iterdir()):
                if child.is_dir() and not child.is_symlink():
                    shutil.rmtree(child)
                else:
                    child.unlink()
            (extract_stage_dir / "使用说明.txt").write_bytes(instructions_bytes)
            (extract_stage_dir / "apply-patch.bat").write_bytes(apply_bat_bytes)
            (extract_stage_dir / "rollback-patch.bat").write_bytes(rollback_bat_bytes)
            (extract_stage_dir / "update.ps1").write_bytes(update_ps1_bytes)
            shutil.copy2(payload_zip, extract_stage_dir / "payload.zip")
            print(f"[PASS] Staged unpacked full installer directory -> {extract_stage_dir.resolve()}")

        output_zip: Path | None = None
        if dest_dir is not None:
            dest_dir.mkdir(parents=True, exist_ok=True)
            zip_name = f"Orca-Windows-{version}-custom-{archive_digest[:10]}.zip"
            local_bundle = tmp_dir / zip_name
            with zipfile.ZipFile(local_bundle, "w", zipfile.ZIP_STORED) as bundle:
                bundle.writestr("使用说明.txt", instructions_bytes)
                bundle.writestr("apply-patch.bat", apply_bat_bytes)
                bundle.writestr("rollback-patch.bat", rollback_bat_bytes)
                bundle.writestr("update.ps1", update_ps1_bytes)
                bundle.write(payload_zip, "payload.zip")
            with zipfile.ZipFile(local_bundle) as bundle:
                if error := bundle.testzip():
                    raise ValueError(f"Outer ZIP readback failed for {error}")

            checksum = sha256(local_bundle)
            output_zip = dest_dir / zip_name
            tmp_dest_zip = dest_dir / f".{zip_name}.tmp-{os.getpid()}"
            shutil.copy2(local_bundle, tmp_dest_zip)
            tmp_dest_zip.replace(output_zip)
            output_zip.with_suffix(".zip.sha256").write_text(
                f"{checksum}  {output_zip.name}\n", encoding="ascii"
            )
            print(
                f"[PASS] {output_zip.resolve()} ({output_zip.stat().st_size:,} bytes)  "
                f"SHA-256 {checksum}"
            )

        return output_zip
