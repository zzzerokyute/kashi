$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$ResDir = Join-Path $RootDir "src-tauri\resources"
$UtakitDir = Join-Path $ResDir "utakit"
$BinDir = Join-Path $ResDir "bin"
$UtakitSpec = if ($env:UTAKIT_SPEC) { $env:UTAKIT_SPEC } else { "utakit[server] @ git+https://github.com/zzzerokyute/utakit.git" }

if (Test-Path $UtakitDir) { Remove-Item -Recurse -Force $UtakitDir }
if (Test-Path $BinDir) { Remove-Item -Recurse -Force $BinDir }
New-Item -ItemType Directory -Force -Path $BinDir | Out-Null

Write-Host "Creating standalone utakit venv in $UtakitDir..."
uv venv --python 3.14 $UtakitDir
uv pip install --python (Join-Path $UtakitDir "Scripts\python.exe") $UtakitSpec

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

    if (-not $Candidate) {
        $Cmd = Get-Command $Name -ErrorAction SilentlyContinue
        if ($Cmd) { $Candidate = $Cmd.Source }
    }

    if ($Candidate -and (Test-Path $Candidate)) {
        Copy-Item -Path $Candidate -Destination (Join-Path $BinDir $Name) -Force
        Write-Host "Bundled $Name -> $(Join-Path $BinDir $Name)"
    } else {
        Write-Warning "Could not locate $Name to bundle"
    }
}

Copy-RealBin -Name "ffmpeg.exe" -MiseDir "ffmpeg" -SubPath "bin\ffmpeg.exe"
Copy-RealBin -Name "crispasr.exe" -MiseDir "github-crisp-strobe-crisp-asr" -SubPath "crispasr.exe"

Write-Host "Done. Configure bundle.resources in src-tauri\tauri.conf.json or run pnpm tauri:build."
