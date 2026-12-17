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

function Clear-OlderOrcaUpdates([string]$root) {
    $current = [IO.DirectoryInfo]::new($PSScriptRoot)
    $dir = $current.Parent
    # Leave arbitrary extraction locations (Downloads, desktop, shared folders) untouched.
    if (!$dir -or !$dir.Parent -or $dir.Name -ne 'Updates' -or
        $dir.Parent.FullName -ne [IO.Path]::GetDirectoryName($root) -or
        (($current.Attributes -bor $dir.Attributes) -band [IO.FileAttributes]::ReparsePoint)) { return }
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
}
