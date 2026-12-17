# Embedded by portable_win_patch.py. Only inspect old packages as data.
function Get-OlderOrcaPackage([IO.FileInfo]$file) {
    if ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) { return }
    if ($file.Name -cnotmatch '^Orca-Windows-(\d+\.\d+\.\d+)-custom-([a-f0-9]{10})\.zip$') { return }
    $tag = $Matches[1]
    $id = $Matches[2]
    if ([version]$tag -gt [version]$version -or $archiveHash.StartsWith($id, [StringComparison]::OrdinalIgnoreCase)) { return }

    $sum = "$($file.FullName).sha256"
    if (Test-Path -LiteralPath $sum) {
        $info = Get-Item -LiteralPath $sum -Force
        if ($info.PSIsContainer -or $info.Length -gt 512 -or
            ($info.Attributes -band [IO.FileAttributes]::ReparsePoint)) { return }
        if ([IO.File]::ReadAllText($sum).Trim() -ne "$(Get-Sha256 $file.FullName)  $($file.Name)") { return }
    } else {
        $sum = $null
    }

    $zip = [IO.Compression.ZipFile]::OpenRead($file.FullName)
    try {
        $required = @('update.ps1','apply-patch.bat','rollback-patch.bat','payload.zip','使用说明.txt')
        $allowed = $required + 'Orca-Guide.html'
        if ($zip.Entries.Count -notin @(5, 6)) { return }
        foreach ($name in $required) { if (!$zip.GetEntry($name)) { return } }
        $script = $zip.GetEntry('update.ps1')
        if ($script.Length -gt 256KB) { return }
        $reader = [IO.StreamReader]::new($script.Open())
        try { $body = $reader.ReadToEnd() } finally { $reader.Dispose() }
        if (!$body.Contains("function Switch-OrcaBundle(") -or
            !$body.Contains("`$version = '$tag'") -or
            $body -cnotmatch '(?m)^\$archiveHash = ''([0-9a-f]{64})''\r?$' -or
            !$Matches[1].StartsWith($id)) { return }
        # Packages predating the build stamp sort before all stamped packages.
        if ([version]$tag -eq [version]$version -and $body.Contains('$builtAt = ')) {
            if ($body -cnotmatch '(?m)^\$builtAt = (\d+)\r?$' -or [long]$Matches[1] -ge $builtAt) { return }
        }
        $hashes = @{}
        foreach ($entry in $zip.Entries) {
            $name = $entry.FullName
            if ($name -cnotin $allowed -or $hashes.ContainsKey($name) -or $entry.Length -gt 1GB) { return }
            $stream = $entry.Open()
            try { $hashes[$name] = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
            finally { $stream.Dispose() }
        }
        if (!$body.Contains("`$payloadHash = '$($hashes['payload.zip'].ToLowerInvariant())'")) { return }
        return @{ Tag = $tag; Hashes = $hashes; Checksum = $sum }
    } finally { $zip.Dispose() }
}

function Test-OrcaExtraction([IO.DirectoryInfo]$folder, [hashtable]$hashes) {
    if ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) { return $false }
    $children = $folder.GetFileSystemInfos()
    if ($children.Count -ne $hashes.Count) { return $false }
    foreach ($item in $children) {
        if ($item -isnot [IO.FileInfo] -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            !$hashes.ContainsKey($item.Name) -or (Get-Sha256 $item.FullName) -ne $hashes[$item.Name]) {
            return $false
        }
    }
    return $true
}

function Test-NotReparsePoint([IO.FileSystemInfo]$item) {
    return $null -ne $item -and $item.Exists -and !($item.Attributes -band [IO.FileAttributes]::ReparsePoint)
}

function Clear-RetiredOrcaBackups([string]$root, [IO.DirectoryInfo]$updatesDir) {
    $workBase = Get-OrcaWorkBase $root
    $workInfo = [IO.DirectoryInfo]::new($workBase)
    $staleCutoff = [DateTime]::UtcNow.AddMinutes(-60)

    if (Test-NotReparsePoint $workInfo) {
        foreach ($tmp in $workInfo.GetDirectories('_orca-tmp-*')) {
            try {
                if (!(Test-NotReparsePoint $tmp) -or $tmp.Name -cnotmatch '^_orca-tmp-[a-f0-9]{8}$') { continue }
                if ($tmp.LastWriteTimeUtc -ge $staleCutoff) { continue }
                Remove-Item -LiteralPath $tmp.FullName -Recurse -Force
                Write-Host "已清理中断残留目录 $($tmp.Name)"
            } catch {
                Write-Warning "跳过残留目录 $($tmp.Name)。$($_.Exception.Message)"
            }
        }

        if ($updatesDir -and (Test-NotReparsePoint $updatesDir)) {
            $keptIds = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
            $null = $keptIds.Add($archiveHash.Substring(0, 10).ToLowerInvariant())
            foreach ($zip in $updatesDir.GetFiles('Orca-Windows-*-custom-*.zip')) {
                if ($zip.Name -cmatch '^Orca-Windows-\d+\.\d+\.\d+-custom-([a-f0-9]{10})\.zip$') {
                    $null = $keptIds.Add($Matches[1])
                }
            }
            foreach ($bak in $workInfo.GetDirectories('_before-app-*')) {
                try {
                    if (!(Test-NotReparsePoint $bak) -or $bak.Name -cnotmatch '^_before-app-([a-f0-9]{10})$') { continue }
                    if ($keptIds.Contains($Matches[1])) { continue }
                    $marker = [IO.FileInfo]::new((Join-Path $bak.FullName '_orca-backup.sha256'))
                    if (!(Test-NotReparsePoint $marker) -or $marker.Length -gt 8MB) { continue }
                    $reader = [IO.StreamReader]::new($marker.FullName, $true)
                    try { $firstLine = $reader.ReadLine() } finally { $reader.Dispose() }
                    if (!$firstLine -or $firstLine.Trim().TrimStart([char]0xFEFF) -cne '# format=orca-full-backup-v2') { continue }
                    Remove-Item -LiteralPath $bak.FullName -Recurse -Force
                    Write-Host "已清理旧回滚备份 $($bak.Name)"
                } catch {
                    Write-Warning "跳过旧回滚备份 $($bak.Name)。$($_.Exception.Message)"
                }
            }
        }
    }

    $resInfo = [IO.DirectoryInfo]::new((Join-Path $root 'resources'))
    if (Test-NotReparsePoint $resInfo) {
        foreach ($sub in $resInfo.GetDirectories()) {
            try {
                if (!(Test-NotReparsePoint $sub)) { continue }
                $isLegacy = $false
                if ($sub.Name -cmatch '^_before-\d+\.\d+\.\d+-[a-f0-9]{10}$') {
                    $m1 = [IO.FileInfo]::new((Join-Path $sub.FullName 'original.sha256'))
                    $m2 = [IO.FileInfo]::new((Join-Path $sub.FullName 'app.asar'))
                    if ((Test-NotReparsePoint $m1) -and (Test-NotReparsePoint $m2)) { $isLegacy = $true }
                } elseif ($sub.Name -cmatch '^_backup-\d+\.\d+\.\d+$') {
                    $m1 = [IO.FileInfo]::new((Join-Path $sub.FullName 'app.asar'))
                    $m2 = [IO.DirectoryInfo]::new((Join-Path $sub.FullName 'unpacked'))
                    if ((Test-NotReparsePoint $m1) -and (Test-NotReparsePoint $m2)) { $isLegacy = $true }
                } elseif ($sub.Name -cmatch '^_patch-\d+\.\d+\.\d+$') {
                    $m1 = [IO.FileInfo]::new((Join-Path $sub.FullName 'apply-patch.ps1'))
                    $m2 = [IO.FileInfo]::new((Join-Path $sub.FullName 'app.asar'))
                    if ((Test-NotReparsePoint $m1) -and (Test-NotReparsePoint $m2)) { $isLegacy = $true }
                }
                if (!$isLegacy) { continue }
                Remove-Item -LiteralPath $sub.FullName -Recurse -Force
                Write-Host "已清理遗留局部补丁目录 resources\$($sub.Name)"
            } catch {
                Write-Warning "跳过遗留目录 resources\$($sub.Name)。$($_.Exception.Message)"
            }
        }
    }
}

function Clear-OlderOrcaUpdates([string]$root) {
    $current = [IO.DirectoryInfo]::new($PSScriptRoot)
    $dir = $current.Parent
    # Leave arbitrary extraction locations (Downloads, desktop, shared folders) untouched.
    $inManagedUpdates = ($null -ne $dir -and $null -ne $dir.Parent -and $dir.Name -eq 'Updates' -and
        $dir.Parent.FullName -eq [IO.Path]::GetDirectoryName($root) -and
        (Test-NotReparsePoint $current) -and (Test-NotReparsePoint $dir))

    if ($inManagedUpdates) {
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        foreach ($file in $dir.GetFiles('Orca-Windows-*-custom-*.zip')) {
            try {
                $old = Get-OlderOrcaPackage $file
                if (!$old) { continue }
                $tag = [regex]::Escape($old.Tag)
                foreach ($folder in $dir.GetDirectories()) {
                    if ($folder.FullName -eq $current.FullName) { continue }
                    if ($folder.Name -ne $file.BaseName -and $folder.Name -notmatch "^$tag(-[a-z0-9._-]+)?$") { continue }
                    if (!(Test-OrcaExtraction $folder $old.Hashes)) { continue }
                    # Delete only the checked files. A newly added file prevents deleting the folder.
                    foreach ($name in $old.Hashes.Keys) { [IO.File]::Delete((Join-Path $folder.FullName $name)) }
                    [IO.Directory]::Delete($folder.FullName)
                    Write-Host "已清理旧补丁目录 $($folder.Name)"
                }
                [IO.File]::Delete($file.FullName)
                if ($old.Checksum) { [IO.File]::Delete($old.Checksum) }
                Write-Host "已清理旧更新包 $($file.Name)"
            } catch {
                Write-Warning "跳过旧包 $($file.Name)。$($_.Exception.Message)"
            }
        }

        $partCutoff = [DateTime]::UtcNow.AddMinutes(-60)
        foreach ($part in $dir.GetFiles('.Orca-Windows-*')) {
            try {
                if (!(Test-NotReparsePoint $part) -or $part.Name -cnotmatch '^\.Orca-Windows-.*\.(?:part|tmp)-') { continue }
                if ($part.LastWriteTimeUtc -ge $partCutoff) { continue }
                [IO.File]::Delete($part.FullName)
                Write-Host "已清理中断残留文件 $($part.Name)"
            } catch {
                Write-Warning "跳过残留文件 $($part.Name)。$($_.Exception.Message)"
            }
        }
    }

    Clear-RetiredOrcaBackups $root ($(if ($inManagedUpdates) { $dir } else { $null }))
}
