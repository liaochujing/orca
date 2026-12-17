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
$orcaExeHash = '@ORCAEXE@'
$manifestHash = '@MANIFEST@'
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
    if ([IO.Path]::GetFileName($path) -ieq 'Orca.exe') { $path = [IO.Path]::GetDirectoryName($path) }
    if ([IO.File]::Exists("$path\App\Orca.exe")) { $path = "$path\App" }
    if (![IO.File]::Exists("$path\Orca.exe") -or ![IO.File]::Exists("$path\resources\app.asar")) {
        throw "找不到 Orca.exe 或 resources\app.asar。请核对安装目录 $path"
    }
    return $path
}

function Get-OrcaWorkBase([string]$root) {
    $parent = [IO.Path]::GetDirectoryName($root)
    $driveRoot = [IO.Path]::GetPathRoot($root)
    if ($parent -and ($parent.TrimEnd('\') -ine $driveRoot.TrimEnd('\'))) {
        return $parent
    }
    return $root
}

function Test-IsProtectedRelPath([string]$rel) {
    if (!$rel) { return $true }
    $norm = $rel.Replace('/', '\').TrimStart('\')
    if (!$norm -or $norm -eq '.') { return $true }
    $parts = $norm -split '\\', 3
    $top = $parts[0]
    if ($top -ieq 'Uninstall Orca.exe' -or
        $top -ilike 'Uninstall Orca*' -or
        $top -ilike 'unins*' -or
        $top.StartsWith('_backup', [StringComparison]::OrdinalIgnoreCase) -or
        $top.StartsWith('_before', [StringComparison]::OrdinalIgnoreCase) -or
        $top.StartsWith('_patch', [StringComparison]::OrdinalIgnoreCase) -or
        $top.StartsWith('_orca-', [StringComparison]::OrdinalIgnoreCase)) {
        return $true
    }
    if ($top -ieq 'resources' -and $parts.Count -ge 2) {
        $sub = $parts[1]
        if ($sub -ieq 'windows-update-origin.txt' -or
            $sub.StartsWith('_backup', [StringComparison]::OrdinalIgnoreCase) -or
            $sub.StartsWith('_before', [StringComparison]::OrdinalIgnoreCase) -or
            $sub.StartsWith('_patch', [StringComparison]::OrdinalIgnoreCase) -or
            $sub.StartsWith('_orca-', [StringComparison]::OrdinalIgnoreCase)) {
            return $true
        }
    }
    return $false
}

function Get-OrcaProcesses([string]$root) {
    foreach ($proc in [Diagnostics.Process]::GetProcessesByName('Orca')) {
        if ($proc.HasExited) { continue }
        $exe = $proc.Path
        if (!$exe) {
            if ($proc.HasExited) { continue }
            throw '无法确认 Orca 的安装位置。请先完全退出 Orca 再更新。'
        }
        if ($exe -ieq "$root\Orca.exe") { $proc }
    }
}

# A secondary "Title — Orca" window must never be closed independently (would return popped-out tabs to main).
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

function Send-MainWindowCloseWin32([int[]]$processIds) {
    Add-Type -ErrorAction SilentlyContinue @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class OrcaMainWindowCloser {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int maxCount);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
    public static int CloseMainOnly(uint[] pids) {
        var pidSet = new HashSet<uint>(pids);
        var hits = 0;
        EnumWindows((h, _) => {
            uint pid;
            GetWindowThreadProcessId(h, out pid);
            if (!pidSet.Contains(pid) || !IsWindowVisible(h)) return true;
            var sb = new StringBuilder(512);
            GetWindowText(h, sb, sb.Capacity);
            var t = sb.ToString();
            if ((t == "Orca" || t == "\u25cf Orca" || t == "\u25cc Orca") && !t.Contains("\u2014 Orca")) {
                PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero);
                hits++;
            }
            return true;
        }, IntPtr.Zero);
        return hits;
    }
}
'@
    [uint32[]]$pids = @($processIds | ForEach-Object { [uint32]$_ })
    return [OrcaMainWindowCloser]::CloseMainOnly($pids)
}

function Close-OrcaForUpdate([string]$root) {
    $processes = @(Get-OrcaProcesses $root)
    if (!$processes.Count) { return }
    Write-Host '校验通过。正在请求 Orca 主窗口正常退出（保留副屏与分屏布局），如有保存提示请在 Orca 中处理。'
    $closedRequestSent = $false
    try {
        $windows = @(Get-OrcaMainWindow $processes.Id)
        if ($windows.Count -eq 1) {
            $pattern = $windows[0].GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern)
            $pattern.Close()
            $closedRequestSent = $true
        }
    } catch { }
    if (!$closedRequestSent) {
        try {
            if ((Send-MainWindowCloseWin32 $processes.Id) -gt 0) {
                $closedRequestSent = $true
            }
        } catch { }
    }
    if (!$closedRequestSent) {
        Write-Host '未能确定唯一的 Orca 主窗口。请从托盘菜单或主窗口退出 Orca。' -ForegroundColor Yellow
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

function Read-OrcaArchive([string]$path, [string]$expectedVersion = '') {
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
        if ($pkg.name -ne 'orca') {
            throw "目标目录不是有效的 Orca 应用 ($($pkg.name))。"
        }
        if ($expectedVersion -and $pkg.version -ne $expectedVersion) {
            throw "归档版本不匹配：预期 Orca $expectedVersion，实际 $($pkg.version)。"
        }
        if (!$header.files.out.files.renderer) { throw '缺少 Orca 桌面资源。' }
        return @{ Version = [string]$pkg.version; OutTree = $header.files.out }
    } finally { $reader.Dispose() }
}

function Assert-OutFiles($node, [string]$path) {
    foreach ($child in $node.files.PSObject.Properties) {
        $item = $child.Value
        $file = "$path\$($child.Name)"
        if ($item.files) {
            Assert-OutFiles $item $file
        } elseif ($item.unpacked -and (Get-Sha256 $file) -ine $item.integrity.hash) {
            throw "解包资源文件校验失败：$file"
        }
    }
}

function Get-ManagedAppFiles([string]$root) {
    $prefixLen = $root.TrimEnd('\').Length + 1
    $stack = [Collections.Generic.Stack[string]]::new()
    $stack.Push($root.TrimEnd('\'))
    $rels = [Collections.Generic.List[string]]::new()
    while ($stack.Count -gt 0) {
        $cur = $stack.Pop()
        $dirInfo = [IO.DirectoryInfo]::new($cur)
        foreach ($sub in $dirInfo.GetDirectories()) {
            $relDir = $sub.FullName.Substring($prefixLen)
            if (Test-IsProtectedRelPath $relDir) { continue }
            if ($sub.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                throw "安装目录中存在不受支持的符号链接或挂载点：$($sub.FullName)"
            }
            $stack.Push($sub.FullName)
        }
        foreach ($f in $dirInfo.GetFiles()) {
            $relFile = $f.FullName.Substring($prefixLen)
            if (Test-IsProtectedRelPath $relFile) { continue }
            if ($f.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                throw "安装目录中存在不受支持的文件链接：$($f.FullName)"
            }
            $rels.Add($relFile)
        }
    }
    $arr = $rels.ToArray()
    [Array]::Sort($arr, [StringComparer]::OrdinalIgnoreCase)
    return ,$arr
}

function Read-AndVerifyManifest([string]$manifestFile, [string]$baseDir, [bool]$checkManifestHash) {
    if (![IO.File]::Exists($manifestFile)) {
        throw "缺少清单文件：$manifestFile"
    }
    if ($checkManifestHash -and $manifestHash -and (Get-Sha256 $manifestFile) -ine $manifestHash) {
        throw '更新包内部清单校验失败，请重新解压或重新生成更新包。'
    }
    $lines = [IO.File]::ReadAllLines($manifestFile, [Text.Encoding]::UTF8)
    $rels = [Collections.Generic.List[string]]::new()
    $oldVer = ''
    foreach ($line in $lines) {
        if (!$line) { continue }
        if ($line.StartsWith('#')) {
            if ($line.StartsWith('# oldVersion=')) { $oldVer = $line.Substring(13).Trim() }
            continue
        }
        $parts = $line.Split('|', 3)
        if ($parts.Count -ne 3) { throw "清单格式无效：$line" }
        $expectedSha = $parts[0].Trim()
        $expectedSize = [long]$parts[1].Trim()
        $rel = $parts[2].Trim().Replace('/', '\')
        if ((Test-IsProtectedRelPath $rel) -or $rel.Contains('..') -or [IO.Path]::IsPathRooted($rel)) {
            throw "清单包含受保护或非法路径：$rel"
        }
        $fp = Join-Path $baseDir $rel
        if (![IO.File]::Exists($fp)) {
            throw "缺少待部署文件：$fp"
        }
        $fi = [IO.FileInfo]::new($fp)
        if ($fi.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "待部署文件不能为符号链接：$fp"
        }
        if ($fi.Length -ne $expectedSize) {
            throw "文件大小不匹配：$rel (预期 $expectedSize，实际 $($fi.Length))"
        }
        if ((Get-Sha256 $fp) -ine $expectedSha) {
            throw "文件 SHA-256 校验失败：$rel"
        }
        $rels.Add($rel)
    }
    if ($rels.Count -eq 0) { throw "清单中没有任何有效文件：$manifestFile" }
    return @{ Rels = $rels.ToArray(); OldVersion = $oldVer }
}

function Remove-EmptyManagedDirs([string]$root) {
    $prefixLen = $root.TrimEnd('\').Length + 1
    $allDirs = @([IO.Directory]::GetDirectories($root, '*', [IO.SearchOption]::AllDirectories) | Sort-Object Length -Descending)
    foreach ($d in $allDirs) {
        $rel = $d.Substring($prefixLen)
        if (Test-IsProtectedRelPath $rel) { continue }
        $di = [IO.DirectoryInfo]::new($d)
        if (($di.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0 -and
            $di.GetFileSystemInfos().Count -eq 0) {
            [IO.Directory]::Delete($d)
        }
    }
}

# Transactional full-app (or legacy partial) swap: moves app.asar away FIRST and places replacement app.asar LAST.
function Switch-OrcaBundle(
    [string]$root,
    [string]$incomingDir,
    [string]$outgoingDir,
    [string[]]$incomingRels,
    [string[]]$existingRels
) {
    $asarRel = 'resources\app.asar'
    $orderedOut = [Collections.Generic.List[string]]::new()
    foreach ($r in $existingRels) {
        if ($r -ieq $asarRel) { $orderedOut.Insert(0, $r) } else { $orderedOut.Add($r) }
    }
    $orderedIn = [Collections.Generic.List[string]]::new()
    $hasIncomingAsar = $false
    foreach ($r in $incomingRels) {
        if ($r -ieq $asarRel) { $hasIncomingAsar = $true } else { $orderedIn.Add($r) }
    }
    if ($hasIncomingAsar) { $orderedIn.Add($asarRel) }

    $movedOut = [Collections.Generic.List[string]]::new()
    $placedIn = [Collections.Generic.List[string]]::new()
    try {
        foreach ($rel in $orderedOut) {
            $src = Join-Path $root $rel
            $dst = Join-Path $outgoingDir $rel
            $dstParent = [IO.Path]::GetDirectoryName($dst)
            if (![IO.Directory]::Exists($dstParent)) {
                $null = [IO.Directory]::CreateDirectory($dstParent)
            }
            [IO.File]::Move($src, $dst)
            $movedOut.Add($rel)
        }
        foreach ($rel in $orderedIn) {
            $src = Join-Path $incomingDir $rel
            $dst = Join-Path $root $rel
            $dstParent = [IO.Path]::GetDirectoryName($dst)
            if (![IO.Directory]::Exists($dstParent)) {
                $null = [IO.Directory]::CreateDirectory($dstParent)
            }
            [IO.File]::Move($src, $dst)
            $placedIn.Add($rel)
        }
        Remove-EmptyManagedDirs $root
    } catch {
        for ($i = $placedIn.Count - 1; $i -ge 0; $i--) {
            $rel = $placedIn[$i]
            try { [IO.File]::Move((Join-Path $root $rel), (Join-Path $incomingDir $rel)) } catch { }
        }
        for ($i = $movedOut.Count - 1; $i -ge 0; $i--) {
            $rel = $movedOut[$i]
            $restoreDst = Join-Path $root $rel
            $restoreParent = [IO.Path]::GetDirectoryName($restoreDst)
            try {
                if (![IO.Directory]::Exists($restoreParent)) {
                    $null = [IO.Directory]::CreateDirectory($restoreParent)
                }
                [IO.File]::Move((Join-Path $outgoingDir $rel), $restoreDst)
            } catch { }
        }
        throw
    }
}

function Start-OrcaDetached(
    [Parameter(Mandatory = $true)][string]$ExePath,
    [string]$WorkingDir = '',
    [string]$Arguments = '',
    [int]$ShowWindow = 1
) {
    if (!$WorkingDir) { $WorkingDir = [IO.Path]::GetDirectoryName($ExePath) }
    $exeBaseName = [IO.Path]::GetFileNameWithoutExtension($ExePath)
    $mySession = [Diagnostics.Process]::GetCurrentProcess().SessionId
    $existingPids = [Collections.Generic.HashSet[int]]::new()
    foreach ($p in [Diagnostics.Process]::GetProcessesByName($exeBaseName)) {
        try { [void]$existingPids.Add($p.Id) } catch { }
    }

    $savedPolicy = $env:PSExecutionPolicyPreference
    try {
        $env:PSExecutionPolicyPreference = $null

        # Tier 1 (Primary): True out-of-process desktop explorer.exe launch via CLSID_ShellWindows -> SWC_DESKTOP (8).
        # Unlike in-proc Shell.Application, FindWindowSW(SWC_DESKTOP) marshals via DCOM into explorer.exe itself,
        # so Orca.exe spawns with ParentPID = explorer.exe, zero console/ConPTY handles, and zero cmd/WT Job Object.
        $hasDesktopExplorer = @(
            [Diagnostics.Process]::GetProcessesByName('explorer') |
                Where-Object { try { $_.SessionId -eq $mySession } catch { $false } }
        ).Count -gt 0

        if ($hasDesktopExplorer) {
            $sw = $null
            $deskView = $null
            $doc = $null
            $app = $null
            try {
                $swType = [Type]::GetTypeFromCLSID([Guid]'9BA05972-F6A8-11CF-A442-00A0C90A8F39')
                if ($null -ne $swType) {
                    $sw = [Activator]::CreateInstance($swType)
                    [int]$hwnd = 0
                    $deskView = $sw.FindWindowSW(0, 0, 8, [ref]$hwnd, 1)
                    if ($null -ne $deskView) {
                        $doc = $deskView.Document
                        $app = $doc.Application
                        $app.ShellExecute($ExePath, $Arguments, $WorkingDir, 'open', $ShowWindow)
                        for ($i = 0; $i -lt 25; $i++) {
                            Start-Sleep -Milliseconds 200
                            foreach ($cand in [Diagnostics.Process]::GetProcessesByName($exeBaseName)) {
                                try {
                                    if ($cand.HasExited -or $existingPids.Contains($cand.Id)) { continue }
                                    if ($cand.SessionId -ne $mySession) { continue }
                                    $candPath = $null
                                    try { $candPath = $cand.Path } catch { }
                                    if (!$candPath -or ($candPath -ieq $ExePath)) { return }
                                } catch { }
                            }
                        }
                    }
                }
            } catch {
            } finally {
                foreach ($comObj in @($app, $doc, $deskView, $sw)) {
                    if ($null -ne $comObj) {
                        try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($comObj) } catch { }
                    }
                }
            }
        }

        $hasLauncherType = $false
        try {
            Add-Type -ErrorAction SilentlyContinue @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class OrcaDetachedLauncher {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct STARTUPINFO {
        public int cb;
        public string lpReserved;
        public string lpDesktop;
        public string lpTitle;
        public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
        public short wShowWindow, cbReserved2;
        public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
    }
    [StructLayout(LayoutKind.Sequential)]
    public struct PROCESS_INFORMATION {
        public IntPtr hProcess, hThread;
        public uint dwProcessId, dwThreadId;
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern bool CreateProcessW(
        string lpApplicationName,
        StringBuilder lpCommandLine,
        IntPtr lpProcessAttributes,
        IntPtr lpThreadAttributes,
        bool bInheritHandles,
        uint dwCreationFlags,
        IntPtr lpEnvironment,
        string lpCurrentDirectory,
        ref STARTUPINFO lpStartupInfo,
        out PROCESS_INFORMATION lpProcessInformation);
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool CloseHandle(IntPtr hObject);

    public static uint LaunchWithFlags(string exePath, string args, string workDir, short showWindow, uint flags) {
        string cmd = string.IsNullOrEmpty(args) ? ("\"" + exePath + "\"") : ("\"" + exePath + "\" " + args);
        var si = new STARTUPINFO();
        si.cb = Marshal.SizeOf(si);
        si.dwFlags = 0x00000001; // STARTF_USESHOWWINDOW
        si.wShowWindow = showWindow;
        PROCESS_INFORMATION pi;
        var sb = new StringBuilder(cmd);
        if (CreateProcessW(exePath, sb, IntPtr.Zero, IntPtr.Zero, false, flags, IntPtr.Zero, workDir, ref si, out pi)) {
            if (pi.hThread != IntPtr.Zero) CloseHandle(pi.hThread);
            if (pi.hProcess != IntPtr.Zero) CloseHandle(pi.hProcess);
            return pi.dwProcessId;
        }
        return 0u;
    }
}
'@
            $hasLauncherType = $true
        } catch { }

        # Tier 2 (Fallback 1a): Win32 CreateProcessW with bInheritHandles=$false + DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_BREAKAWAY_FROM_JOB
        if ($hasLauncherType) {
            try {
                if ([OrcaDetachedLauncher]::LaunchWithFlags($ExePath, $Arguments, $WorkingDir, [int16]$ShowWindow, [uint32]0x01000608) -gt 0) {
                    return
                }
            } catch { }
        }

        # Tier 3 (Fallback 1b): Out-of-process WMI Win32_Process.Create broker (spawns under WmiPrvSE.exe, escaping non-breakaway Job Objects)
        try {
            $cmdLine = if ($Arguments) { '"' + $ExePath + '" ' + $Arguments } else { '"' + $ExePath + '"' }
            $siCim = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]$ShowWindow }
            $cimRes = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
                CommandLine = $cmdLine
                CurrentDirectory = $WorkingDir
                ProcessStartupInformation = $siCim
            }
            if ($cimRes -and $cimRes.ReturnValue -eq 0 -and $cimRes.ProcessId) { return }
        } catch { }

        # Tier 4 (Fallback 2): CreateProcessW with bInheritHandles=$false + DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP (without breakaway flag)
        if ($hasLauncherType) {
            try {
                if ([OrcaDetachedLauncher]::LaunchWithFlags($ExePath, $Arguments, $WorkingDir, [int16]$ShowWindow, [uint32]0x00000608) -gt 0) {
                    return
                }
            } catch { }
        }

        # Final fallback
        $spArgs = @{ FilePath = $ExePath; WorkingDirectory = $WorkingDir }
        if ($Arguments) { $spArgs['ArgumentList'] = $Arguments }
        if ($ShowWindow -eq 0) { $spArgs['WindowStyle'] = 'Hidden' }
        Start-Process @spArgs | Out-Null
    } finally {
        $env:PSExecutionPolicyPreference = $savedPolicy
    }
}

# @CLEANUP@

function Update-Orca([string]$root) {
    $resources = "$root\resources"
    $payload = "$PSScriptRoot\payload.zip"
    $live = "$resources\app.asar"
    $liveHash = Get-Sha256 $live
    $installedMeta = Read-OrcaArchive $live
    $oldVer = $installedMeta.Version

    $workBase = Get-OrcaWorkBase $root
    $shortId = $archiveHash.Substring(0, 10).ToLowerInvariant()
    $backup = Join-Path $workBase "_before-app-$shortId"

    Write-Host "目标包版本: Orca $version (当前本机版本: $oldVer)    目录: $root"

    if ($Action -eq 'Check' -or $Action -eq 'Clean') {
        if ((Get-Sha256 $payload) -ine $payloadHash) { throw '更新包 payload.zip 校验失败，请重新复制并解压。' }
        if ($Action -eq 'Clean') {
            if ($liveHash -ine $archiveHash) { throw '只有当前已生效的更新包可以执行旧包清理。' }
            Clear-OlderOrcaUpdates $root
            return
        }
        if ($oldVer -ne $version) {
            Write-Host "[跨版本就绪] 支持直接从本机 v$oldVer 升级至完整定制包 v$version（提醒：请确认 WSL 侧定制服务端也已部署 v$version，见 scripts/custom/deploy-server.sh）。" -ForegroundColor Cyan
        }
        Write-Host '更新包完整性与安装目录校验通过。未关闭 Orca 或更改任何文件。' -ForegroundColor Green
        return
    }

    $undo = $Action -eq 'Rollback'
    if ($undo) {
        if ($liveHash -ine $archiveHash) { throw '当前安装的客户端不是由本更新包部署，无法用此包回滚。' }
        if (![IO.File]::Exists("$backup\_orca-backup.sha256")) { throw "找不到对应的更新前完整备份：$backup" }
    } else {
        if ($liveHash -ieq $archiveHash -and (!$orcaExeHash -or (Get-Sha256 "$root\Orca.exe") -ieq $orcaExeHash)) {
            Write-Host '当前已安装此完整定制包，无需重复覆盖。' -ForegroundColor Green
            return
        }
        if ([IO.Directory]::Exists($backup)) { throw "已存在同名备份目录，为保护历史备份已停止：$backup" }
        if ((Get-Sha256 $payload) -ine $payloadHash) { throw '更新包 payload.zip 校验失败，请重新复制并解压。' }
    }

    $temp = Join-Path $workBase "_orca-tmp-$([Guid]::NewGuid().ToString('N').Substring(0, 8))"
    $null = [IO.Directory]::CreateDirectory($temp)
    $backupCreated = $false
    $succeeded = $false
    $restoredVer = ''

    try {
        if ($undo) {
            Write-Host '正在校验更新前完整备份快照…'
            $bakInfo = Read-AndVerifyManifest "$backup\_orca-backup.sha256" $backup $false
            $incomingDir = $backup
            $incomingRels = $bakInfo.Rels
            $restoredVer = $bakInfo.OldVersion
            $outgoingDir = "$temp\discard"
            $null = [IO.Directory]::CreateDirectory($outgoingDir)
        } else {
            Write-Host '正在解压完整更新包至临时工作目录（不影响运行中的 Orca）…'
            Add-Type -AssemblyName System.IO.Compression.FileSystem
            [IO.Compression.ZipFile]::ExtractToDirectory($payload, $temp)

            Write-Host '正在逐文件校验完整运行时二进制与定制资源 SHA-256…'
            $pkgInfo = Read-AndVerifyManifest "$temp\_orca-manifest.txt" $temp $true
            if ((Get-Sha256 "$temp\resources\app.asar") -ine $archiveHash) {
                throw '解包后的 app.asar 校验值不匹配。'
            }
            if ($orcaExeHash -and (Get-Sha256 "$temp\Orca.exe") -ine $orcaExeHash) {
                throw '解包后的 Orca.exe 校验值不匹配。'
            }
            $newAsarMeta = Read-OrcaArchive "$temp\resources\app.asar" $version
            Assert-OutFiles $newAsarMeta.OutTree "$temp\resources\app.asar.unpacked\out"

            $incomingDir = $temp
            $incomingRels = $pkgInfo.Rels
            $outgoingDir = $backup
        }

        if ((Get-Sha256 $live) -ine $liveHash) { throw '校验期间安装目录已发生变化，请重试。' }
        Close-OrcaForUpdate $root
        if ((Get-Sha256 $live) -ine $liveHash -or @(Get-OrcaProcesses $root).Count) {
            throw '退出期间应用文件已变化或进程重新启动，未替换任何文件，请重试。'
        }

        Write-Host '正在扫描当前安装文件清单…'
        $existingRels = Get-ManagedAppFiles $root
        $backupLines = $null
        if (!$undo) {
            $backupLines = [Collections.Generic.List[string]]::new()
            $backupLines.Add("# format=orca-full-backup-v2")
            $backupLines.Add("# oldVersion=$oldVer")
            $backupLines.Add("# targetVersion=$version")
            $backupLines.Add("# archiveHash=$archiveHash")
            foreach ($rel in $existingRels) {
                $fp = Join-Path $root $rel
                $fi = [IO.FileInfo]::new($fp)
                $backupLines.Add("$(Get-Sha256 $fp)|$($fi.Length)|$rel")
            }
            $null = [IO.Directory]::CreateDirectory($backup)
            $backupCreated = $true
        }

        Write-Host '正在原子切换完整客户端应用文件…'
        Switch-OrcaBundle $root $incomingDir $outgoingDir $incomingRels $existingRels

        if ($undo) {
            $succeeded = $true
            $verNote = if ($restoredVer) { " (已恢复至 v$restoredVer)" } else { '' }
            Write-Host "回滚完成$verNote。" -ForegroundColor Green
        } else {
            [IO.File]::WriteAllLines("$backup\_orca-backup.sha256", $backupLines.ToArray(), [Text.Encoding]::UTF8)
            if ((Get-Sha256 "$root\resources\app.asar") -ine $archiveHash) {
                throw '部署后 app.asar 复核失败。'
            }
            $succeeded = $true
            Write-Host "更新成功 (v$oldVer -> v$version)。更新前完整备份保存在：$backup" -ForegroundColor Green
            if ($oldVer -ne $version) {
                Write-Host ''
                Write-Host "[重要提醒] Windows 客户端已从 v$oldVer 跨版本升级至 v$version！" -ForegroundColor Yellow
                Write-Host "           若连接的 WSL 内 orca-server 仍为 v$oldVer，请在 WSL 中用 scripts/custom/deploy-server.sh install 部署 v$version 定制服务端。" -ForegroundColor Yellow
            }
        }
    } finally {
        if ($undo -and $succeeded -and [IO.Directory]::Exists($backup)) {
            Remove-Item -LiteralPath $backup -Recurse -Force -ErrorAction SilentlyContinue
        } elseif (!$undo -and $backupCreated -and !$succeeded) {
            # Clean up empty backup dir skeleton (including empty resources\ / locales\ subdirs) if swap rolled back cleanly
            if ([IO.Directory]::Exists($backup) -and
                [IO.Directory]::GetFiles($backup, '*', [IO.SearchOption]::AllDirectories).Length -eq 0) {
                [IO.Directory]::Delete($backup, $true)
            }
        }
        if ([IO.File]::Exists("$root\Orca.exe") -and [IO.File]::Exists("$root\resources\app.asar")) {
            Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
        }
    }

    if (!$NoLaunch -and !(Get-OrcaProcesses $root)) {
        try {
            Start-OrcaDetached -ExePath "$root\Orca.exe" -WorkingDir $root
        } catch {
            throw "应用文件已更新，但自动启动失败。请手动运行 $root\Orca.exe"
        }
    }
    if (!$undo -and $succeeded) {
        try { Clear-OlderOrcaUpdates $root }
        catch { Write-Warning "更新已完成，旧包清理跳过：$($_.Exception.Message)" }
    }
}

try { Update-Orca (Find-OrcaInstall $InstallDir) }
catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }
