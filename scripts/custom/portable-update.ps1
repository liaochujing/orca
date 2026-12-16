#requires -Version 5.1
param(
    [ValidateSet('Apply', 'Rollback', 'Check', 'Clean')][string]$Action = 'Apply',
    [string]$InstallDir,
    [switch]$NoLaunch
)
$ErrorActionPreference = 'Stop'
$version = '@VERSION@'
$builtAt = @BUILT@
$archiveHash = '@ARCHIVE@'
$payloadHash = '@PAYLOAD@'
$rebuilt = @(@REBUILT@)

function Find-OrcaInstall([string]$path) {
    if (!$path) {
        $active = @([Diagnostics.Process]::GetProcessesByName('Orca') |
            Where-Object { $_.Path } |
            ForEach-Object { [IO.Path]::GetDirectoryName($_.Path) } |
            Where-Object { [IO.File]::Exists("$_\resources\app.asar") } |
            Sort-Object -Unique)
        if ($active.Count -eq 1) { $path = $active[0] }
    }
    if (!$path) {
        $choices = @(
            $active
            'D:\Orca\App', 'C:\Orca\App', "$env:LOCALAPPDATA\Orca\App",
            "$env:LOCALAPPDATA\Programs\Orca", "$env:ProgramFiles\Orca"
        ) | Where-Object { [IO.File]::Exists("$_\Orca.exe") } | Select-Object -Unique
        if (@($choices).Count -eq 1) {
            $path = @($choices)[0]
        } else {
            $choices | Write-Host
            $path = Read-Host '请输入 Orca.exe 所在目录，或把 Orca.exe 拖到这里后按回车'
        }
    }
    if (!$path) { throw '未指定安装目录。' }
    $path = [IO.Path]::GetFullPath($path.Trim().Trim('"')).TrimEnd('\')
    if ([IO.Path]::GetFileName($path) -eq 'Orca.exe') { $path = [IO.Path]::GetDirectoryName($path) }
    if ([IO.File]::Exists("$path\App\Orca.exe")) { $path = "$path\App" }
    if (![IO.File]::Exists("$path\Orca.exe") -or ![IO.File]::Exists("$path\resources\app.asar")) {
        throw "找不到 Orca.exe 或 resources\app.asar。请核对安装目录 $path"
    }
    return $path
}

function Get-OrcaProcesses([string]$root) {
    foreach ($proc in [Diagnostics.Process]::GetProcessesByName('Orca')) {
        if ($proc.HasExited) { continue }
        $exe = $proc.Path
        if (!$exe) {
            if ($proc.HasExited) { continue }
            throw '无法确认 Orca 的安装位置。请先完全退出 Orca 再更新。'
        }
        if ($exe -eq "$root\Orca.exe") { $proc }
    }
}

# A secondary "Title — Orca" window must never be closed independently.
function Get-OrcaMainWindow([int[]]$processIds) {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $condition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::ClassNameProperty, 'Chrome_WidgetWin_1')
    $desktop = [System.Windows.Automation.AutomationElement]::RootElement
    $windows = $desktop.FindAll([System.Windows.Automation.TreeScope]::Children, $condition)
    foreach ($window in $windows) {
        if ($window.Current.ProcessId -in $processIds -and $window.Current.Name -cmatch '^(?:[●◌] )?Orca$') {
            $window
        }
    }
}

function Close-OrcaForUpdate([string]$root) {
    $processes = @(Get-OrcaProcesses $root)
    if (!$processes.Count) { return }
    Write-Host '校验通过。正在请求 Orca 正常退出，如有保存提示请在 Orca 中处理。'
    try {
        $windows = @(Get-OrcaMainWindow $processes.Id)
        if ($windows.Count -eq 1) {
            $pattern = $windows[0].GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern)
            $pattern.Close()
        } else {
            Write-Host '未能确定唯一的 Orca 主窗口。请从托盘菜单退出 Orca。' -ForegroundColor Yellow
        }
    } catch {
        Write-Host '无法自动关闭主窗口，请手动退出 Orca。' -ForegroundColor Yellow
    }
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $reminded = $false
    while (@(Get-OrcaProcesses $root).Count) {
        if ($timer.Elapsed.TotalSeconds -gt 60) {
            throw 'Orca 仍在运行，未替换应用文件。请完全退出后重试。'
        }
        if (!$reminded -and $timer.Elapsed.TotalSeconds -gt 6) {
            Write-Host '仍在等待 Orca 退出。如已最小化到托盘，请右键托盘图标退出。' -ForegroundColor Yellow
            $reminded = $true
        }
        Start-Sleep -Milliseconds 400
    }
}

function Get-Sha256([string]$path) {
    $stream = [IO.File]::OpenRead($path)
    $hash = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($hash.ComputeHash($stream)).Replace('-', '') }
    finally { $stream.Dispose(); $hash.Dispose() }
}

# Local hotfixes can differ from the old ASAR manifest. Hash what the user actually has.
function Get-OutHash([string]$root) {
    $names = [IO.Directory]::GetFiles($root, '*', [IO.SearchOption]::AllDirectories)
    [Array]::Sort($names, [StringComparer]::Ordinal)
    $list = [Text.StringBuilder]::new()
    foreach ($file in $names) {
        $null = $list.AppendLine((Get-Sha256 $file) + ' ' + $file.Substring($root.Length))
    }
    $hash = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($list.ToString()))) }
    finally { $hash.Dispose() }
}

# The executable can report only the major/minor version. Read the actual packaged version.
function Read-OrcaArchive([string]$path) {
    $reader = [IO.BinaryReader]::new([IO.File]::OpenRead($path))
    try {
        if ($reader.ReadUInt32() -ne 4) { throw '无效的 app.asar 文件。' }
        $size = $reader.ReadUInt32()
        if ($size -ne (4 + $reader.ReadUInt32())) { throw '无效的 app.asar 文件头。' }
        $length = $reader.ReadUInt32()
        if ($length -gt $size -or $length -gt 32MB) { throw '无法读取 app.asar 目录。' }
        $header = [Text.Encoding]::UTF8.GetString($reader.ReadBytes($length)) | ConvertFrom-Json
        $meta = $header.files.'package.json'
        if (!$meta -or $meta.size -gt 1MB) { throw '无法读取 Orca 版本。' }
        $reader.BaseStream.Position = 8 + $size + [long]$meta.offset
        $pkg = [Text.Encoding]::UTF8.GetString($reader.ReadBytes($meta.size)) | ConvertFrom-Json
        if ($pkg.name -ne 'orca' -or $pkg.version -ne $version) {
            throw "此更新包仅适用于 Orca $version，当前应用为 $($pkg.name) $($pkg.version)。"
        }
        if (!$header.files.out.files.renderer) { throw '缺少 Orca 桌面资源。' }
        return $header.files.out
    } finally { $reader.Dispose() }
}

function Assert-OutFiles($node, [string]$path) {
    foreach ($child in $node.files.PSObject.Properties) {
        $item = $child.Value
        $file = "$path\$($child.Name)"
        if ($item.files) {
            Assert-OutFiles $item $file
        } elseif ($item.unpacked -and (Get-Sha256 $file) -ne $item.integrity.hash) {
            throw "资源文件校验失败。$file"
        }
    }
}

# Move the archive away first and put the replacement archive in place last.
function Switch-OrcaBundle([string]$resources, [string]$incoming, [string]$outgoing) {
    $asar = "$resources\app.asar"
    $out = "$resources\app.asar.unpacked\out"
    $movedAsar = $movedOut = $placedOut = $false
    try {
        [IO.File]::Move($asar, "$outgoing\app.asar")
        $movedAsar = $true
        [IO.Directory]::Move($out, "$outgoing\out")
        $movedOut = $true
        [IO.Directory]::Move("$incoming\out", $out)
        $placedOut = $true
        [IO.File]::Move("$incoming\app.asar", $asar)
    } catch {
        if ($placedOut) { [IO.Directory]::Move($out, "$incoming\out") }
        if ($movedOut) { [IO.Directory]::Move("$outgoing\out", $out) }
        if ($movedAsar) { [IO.File]::Move("$outgoing\app.asar", $asar) }
        throw
    }
}

# @CLEANUP@

function Update-Orca([string]$root) {
    Write-Host "Orca $version    $root"
    $resources = "$root\resources"
    $backup = "$resources\_before-$version-$($archiveHash.Substring(0,10))"
    $payload = "$PSScriptRoot\payload.zip"
    $live = "$resources\app.asar"
    $liveHash = Get-Sha256 $live
    $null = Read-OrcaArchive $live
    if ($Action -eq 'Check' -or $Action -eq 'Clean') {
        if ((Get-Sha256 $payload) -ne $payloadHash) { throw '更新包校验失败，请重新复制并解压。' }
        if ($Action -eq 'Clean') {
            if ($liveHash -ne $archiveHash) { throw '只有当前已安装的补丁可以清理旧包。' }
            Clear-OlderOrcaUpdates $root
            return
        }
        Write-Host '客户端版本和更新包校验通过。未关闭 Orca 或更改安装文件。'
        return
    }
    $undo = $Action -eq 'Rollback'
    if ($undo) {
        if ($liveHash -ne $archiveHash) { throw '当前客户端与这份更新包不匹配，无法回滚。' }
        if (![IO.File]::Exists("$backup\original.sha256")) { throw "找不到本机备份 $backup" }
    } else {
        if ($liveHash -eq $archiveHash) { Write-Host '已安装此补丁。'; return }
        if ([IO.Directory]::Exists($backup)) { throw "已有同名备份，已停止。$backup" }
        if ((Get-Sha256 $payload) -ne $payloadHash) { throw '更新包校验失败，请重新复制并解压。' }
    }
    $temp = "$resources\_orca-switch-$([Guid]::NewGuid().ToString('N'))"
    $null = [IO.Directory]::CreateDirectory($temp)
    $backupCreated = $false
    $restored = $false
    try {
        if ($undo) {
            $incoming = $backup
            $outgoing = $temp
            $expected, $outHash = [IO.File]::ReadAllLines("$backup\original.sha256")
        } else {
            Write-Host '正在解压到临时目录…'
            Add-Type -AssemblyName System.IO.Compression.FileSystem
            [IO.Compression.ZipFile]::ExtractToDirectory($payload, $temp)
            $incoming = $temp
            $outgoing = $backup
            $expected = $archiveHash
            foreach ($child in Get-ChildItem -LiteralPath "$resources\app.asar.unpacked\out" -Force) {
                if ($rebuilt -notcontains $child.Name) {
                    Copy-Item -LiteralPath $child.FullName -Destination "$temp\out" -Recurse -Force
                }
            }
        }
        Write-Host '正在校验应用及全部解包资源…'
        if ((Get-Sha256 "$incoming\app.asar") -ne $expected) { throw 'app.asar 校验失败。' }
        if ($undo) {
            if ((Get-OutHash "$backup\out") -ne $outHash) { throw '备份文件已变化，已停止回滚。' }
        } else {
            $tree = Read-OrcaArchive "$incoming\app.asar"
            Assert-OutFiles $tree "$incoming\out"
            Write-Host '正在记录更新前的应用文件…'
            $outHash = Get-OutHash "$resources\app.asar.unpacked\out"
        }
        if ((Get-Sha256 $live) -ne $liveHash) { throw '安装文件已变化，请重试。' }
        Close-OrcaForUpdate $root
        if ((Get-Sha256 $live) -ne $liveHash -or @(Get-OrcaProcesses $root).Count) {
            throw '退出期间应用已变化或已重启，未替换文件，请重试。'
        }
        if (!$undo) {
            $null = New-Item -ItemType Directory -Path $backup
            $backupCreated = $true
            [IO.File]::WriteAllLines("$backup\original.sha256", [string[]]@($liveHash, $outHash))
        }
        Switch-OrcaBundle $resources $incoming $outgoing
        if ($undo) {
            $restored = $true
            Write-Host '已恢复更新前的客户端。' -ForegroundColor Green
        } else {
            Write-Host "更新成功。本机备份保存在 $backup" -ForegroundColor Green
        }
    } finally {
        if (($restored -or $backupCreated) -and
            ![IO.File]::Exists("$backup\app.asar") -and ![IO.Directory]::Exists("$backup\out")) {
            [IO.File]::Delete("$backup\original.sha256")
            [IO.Directory]::Delete($backup)
        }
        # Never remove the last copy of a live tree if a move or its recovery failed.
        if ([IO.File]::Exists($live) -and [IO.Directory]::Exists("$resources\app.asar.unpacked\out")) {
            Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
    if (!$NoLaunch -and !(Get-OrcaProcesses $root)) {
        # Keep the launcher's process policy out of Orca and its terminals.
        $policy = $env:PSExecutionPolicyPreference
        try {
            $env:PSExecutionPolicyPreference = $null
            Start-Process -FilePath "$root\Orca.exe" -WorkingDirectory $root
        } catch {
            throw "应用文件已更新，启动失败。请手动打开 $root\Orca.exe"
        } finally {
            $env:PSExecutionPolicyPreference = $policy
        }
    }
    if (!$undo) {
        try { Clear-OlderOrcaUpdates $root }
        catch { Write-Warning "更新已完成，旧包清理未完成。$($_.Exception.Message)" }
    }
}

try { Update-Orca (Find-OrcaInstall $InstallDir) }
catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }
