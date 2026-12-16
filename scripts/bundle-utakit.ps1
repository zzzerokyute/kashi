$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$ResDir = Join-Path $RootDir "src-tauri\resources"
$UtakitDir = Join-Path $ResDir "utakit"
$BinDir = Join-Path $ResDir "bin"

if (Test-Path $UtakitDir) { Remove-Item -Recurse -Force $UtakitDir }
if (Test-Path $BinDir) { Remove-Item -Recurse -Force $BinDir }
New-Item -ItemType Directory -Force -Path $BinDir | Out-Null

function Copy-RealBin {
    param(
        [string]$Name,
        [string]$MiseDir,
        [string]$SubPath
    )

    $Candidate = $null
    $LocalApp = $env:LOCALAPPDATA
    if ($LocalApp) {
        $LatestPath = Join-Path $LocalApp "mise\installs\$MiseDir\latest\$SubPath"
        if (Test-Path $LatestPath) {
            $Candidate = $LatestPath
        } else {
            $MiseRoot = Join-Path $LocalApp "mise\installs\$MiseDir"
            if (Test-Path $MiseRoot) {
                $Found = Get-ChildItem -Path $MiseRoot -Recurse -Filter $Name -File -ErrorAction SilentlyContinue |
                    Sort-Object FullName |
                    Select-Object -Last 1
                if ($Found) { $Candidate = $Found.FullName }
            }
        }
    }

    if (-not $Candidate -and (Get-Command mise -ErrorAction SilentlyContinue)) {
        try {
            $PrevPref = $ErrorActionPreference
            $ErrorActionPreference = "Continue"
            $MiseWhich = (& mise which ($Name -replace '\.exe$','') 2>$null | Select-Object -First 1)
            $ErrorActionPreference = $PrevPref
            if ($MiseWhich -and (Test-Path $MiseWhich)) { $Candidate = $MiseWhich }
        } catch {
            $ErrorActionPreference = "Stop"
        }
    }

    if (-not $Candidate) {
        $Cmd = Get-Command $Name -All -ErrorAction SilentlyContinue |
            Where-Object { $_.Source -and ($_.Source -notlike "*\mise\shims\*") } |
            Select-Object -First 1
        if ($Cmd) { $Candidate = $Cmd.Source }
    }

    if ($Candidate -and (Test-Path $Candidate)) {
        Copy-Item -Path $Candidate -Destination (Join-Path $BinDir $Name) -Force
        Write-Host "Bundled $Name -> $(Join-Path $BinDir $Name)"
    } else {
        Write-Warning "Could not locate $Name to bundle"
    }
}

Copy-RealBin -Name "uv.exe" -MiseDir "uv" -SubPath "uv.exe"
Copy-RealBin -Name "uvx.exe" -MiseDir "uv" -SubPath "uvx.exe"
Copy-RealBin -Name "ffmpeg.exe" -MiseDir "ffmpeg" -SubPath "bin\ffmpeg.exe"
Copy-RealBin -Name "crispasr.exe" -MiseDir "github-crisp-strobe-crisp-asr" -SubPath "crispasr.exe"

if ($env:LOCALAPPDATA) {
    $CrispDir = Join-Path $env:LOCALAPPDATA "mise\installs\github-crisp-strobe-crisp-asr\latest"
    if (Test-Path $CrispDir) {
        Get-ChildItem -Path $CrispDir -Filter "*.dll" -File -ErrorAction SilentlyContinue | ForEach-Object {
            Copy-Item -Path $_.FullName -Destination (Join-Path $BinDir $_.Name) -Force
            Write-Host "Bundled $($_.Name) -> $(Join-Path $BinDir $_.Name)"
        }
    }
}

Write-Host "Done. Staged runtime binaries in $BinDir."
