"""Bundle only the verified Plan B payload and a relocatable Windows installer."""

import hashlib
import tempfile
import time
import zipfile
from pathlib import Path


def sha256(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def windows_text(text: str) -> bytes:
    return text.replace("\r\n", "\n").replace("\n", "\r\n").encode("utf-8-sig")


def launcher(action: str) -> bytes:
    lines = [
        "@echo off",
        "setlocal",
        f'set "action={action}"',
        'if /i "%~1"=="--check" set "action=Check"',
        'if not "%~1"=="" if not "%action%"=="Check" exit /b 2',
        r'"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile '
        '-ExecutionPolicy RemoteSigned -File "%~dp0update.ps1" -Action %action%',
        'set "result=%errorlevel%"',
        'if not "%result%"=="0" pause',
        "exit /b %result%",
    ]
    return ("\r\n".join(lines) + "\r\n").encode("ascii")


def package_update(stage: Path, dest: Path, version: str, rebuilt: list[str], header: dict) -> None:
    source = Path(__file__).parent
    dest.mkdir(parents=True, exist_ok=True)
    archive = stage / "app.asar"
    digest = sha256(archive)
    output = dest / f"Orca-Windows-{version}-custom-{digest[:10]}.zip"
    # A single nested archive avoids thousands of Windows Explorer extraction operations.
    with tempfile.TemporaryDirectory(dir=dest) as temp:
        payload = Path(temp) / "payload.zip"
        with zipfile.ZipFile(payload, "w", zipfile.ZIP_DEFLATED) as files:
            files.write(archive, "app.asar")

            def include(node: dict, path: str) -> None:
                if "files" in node:
                    for name, child in node["files"].items():
                        include(child, f"{path}/{name}")
                elif node.get("unpacked"):
                    file = stage / "unpacked" / path
                    if sha256(file) != node["integrity"]["hash"]:
                        raise ValueError(f"Unpacked file mismatch: {path}")
                    files.write(file, path)

            for subtree in rebuilt:
                name = Path(subtree).name
                node = header["files"]["out"]["files"].get(name)
                if node:
                    include(node, subtree)

        script = (source / "portable-update.ps1").read_text(encoding="utf-8")
        script = (
            script.replace("@VERSION@", version)
            .replace("@BUILT@", str(time.time_ns()))
            .replace("# @CLEANUP@", (source / "portable-cleanup.ps1").read_text(encoding="utf-8").rstrip())
            .replace("@ARCHIVE@", digest)
            .replace("@PAYLOAD@", sha256(payload))
            .replace("@REBUILT@", ", ".join(f"'{Path(item).name}'" for item in rebuilt))
        )
        guide = (source.parents[1] / "CUSTOMIZATION.md").read_text(encoding="utf-8")
        _, section, _ = guide.split("<!-- portable-guide -->")
        instructions = section.strip().replace("`", "").replace("<ver>", version)
        result = Path(temp) / output.name
        with zipfile.ZipFile(result, "w", zipfile.ZIP_STORED) as bundle:
            bundle.writestr("使用说明.txt", windows_text(instructions))
            bundle.writestr("apply-patch.bat", launcher("Apply"))
            bundle.writestr("rollback-patch.bat", launcher("Rollback"))
            bundle.writestr("update.ps1", windows_text(script))
            bundle.write(payload, "payload.zip")
        with zipfile.ZipFile(result) as bundle:
            if error := bundle.testzip():
                raise ValueError(f"ZIP readback failed for {error}")
        result.replace(output)
    checksum = sha256(output)
    output.with_suffix(".zip.sha256").write_text(f"{checksum}  {output.name}\n", encoding="ascii")
    print(f"[PASS] {output.resolve()}  SHA-256 {checksum}")
