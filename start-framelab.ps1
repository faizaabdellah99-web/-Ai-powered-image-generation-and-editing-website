#Requires -Version 5.1
<#
.SYNOPSIS
    Start FrameLab AI - rembg server + Node backend + Vite frontend in separate windows.

.DESCRIPTION
    Launches three processes in new PowerShell windows:
      (a) rembg HTTP server  - http://127.0.0.1:7000  (model: u2netp)
      (b) Node backend       - http://localhost:4000
      (c) Vite frontend      - http://localhost:5173

    Prerequisites:
      - Python + rembg installed:  pip install rembg[cli]
      - Node 20.19+
      - MongoDB running (local or Atlas)
      - backend/.env exists and JWT_SECRET is set

    Usage:
      .\start-framelab.ps1               # start all three
      .\start-framelab.ps1 -NoRembg      # skip rembg (if already running)
      .\start-framelab.ps1 -NoFrontend   # skip Vite dev server
#>

param(
    [switch]$NoRembg,
    [switch]$NoFrontend
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$Root     = $PSScriptRoot
$Backend  = Join-Path $Root 'backend'
$Frontend = Join-Path $Root 'frontend'

function Start-Window {
    param(
        [string]$Title,
        [string]$WorkDir,
        [string]$Command,
        [string]$FgColor = 'White',
        [string]$BgColor = 'DarkBlue'
    )
    $block = @"
`$Host.UI.RawUI.WindowTitle = '$Title'
`$Host.UI.RawUI.ForegroundColor = '$FgColor'
`$Host.UI.RawUI.BackgroundColor = '$BgColor'
Clear-Host
Set-Location '$WorkDir'
Write-Host '=== $Title ===' -ForegroundColor Cyan
$Command
"@
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($block))
    Start-Process powershell.exe -ArgumentList '-NoExit', '-EncodedCommand', $encoded
}

# (a) rembg server
if (-not $NoRembg) {
    Write-Host '[FrameLab] Starting rembg server on port 7000...' -ForegroundColor Cyan

    # OMP_NUM_THREADS  - limits CPU thread usage during inference.
    # U2NET_HOME       - where rembg caches the downloaded model file.
    # U2NET_DEFAULT_MODEL - pre-selects u2netp so the first request is fast.
    # No -m flag: model is passed via FormData by the backend.
    $rembgCmd = @(
        "`$env:OMP_NUM_THREADS = '4'",
        "`$env:U2NET_HOME = `"`$env:USERPROFILE\.u2net`"",
        "`$env:U2NET_DEFAULT_MODEL = 'u2netp'",
        "rembg s --host 127.0.0.1 --port 7000 --no-ui"
    ) -join '; '

    Start-Window `
        -Title   'FrameLab AI - rembg :7000' `
        -WorkDir $Root `
        -Command $rembgCmd `
        -FgColor 'Green' `
        -BgColor 'Black'

    # Brief pause so rembg binds before the backend starts.
    Start-Sleep -Milliseconds 1500
}

# (b) Node backend
Write-Host '[FrameLab] Starting backend on port 4000...' -ForegroundColor Cyan

$envFile = Join-Path $Backend '.env'
if (-not (Test-Path $envFile)) {
    Write-Warning ".env not found at $envFile"
    Write-Warning 'Copy backend\.env.example to backend\.env and set JWT_SECRET.'
    Write-Warning 'The backend will exit immediately with: JWT_SECRET must be set'
}

Start-Window `
    -Title   'FrameLab AI - backend :4000' `
    -WorkDir $Backend `
    -Command 'npm run dev' `
    -FgColor 'White' `
    -BgColor 'DarkBlue'

# (c) Vite frontend
if (-not $NoFrontend) {
    Write-Host '[FrameLab] Starting frontend on port 5173...' -ForegroundColor Cyan

    Start-Window `
        -Title   'FrameLab AI - frontend :5173' `
        -WorkDir $Frontend `
        -Command 'npx vite --port 5173' `
        -FgColor 'White' `
        -BgColor 'DarkMagenta'
}

Write-Host ''
Write-Host 'FrameLab AI is starting up:' -ForegroundColor Green
if (-not $NoRembg)    { Write-Host '  rembg     http://127.0.0.1:7000  (model: u2netp, env: OMP_NUM_THREADS=4)' }
Write-Host              '  backend   http://localhost:4000'
if (-not $NoFrontend) { Write-Host '  frontend  http://localhost:5173' }
Write-Host ''
Write-Host 'Open http://localhost:5173 once all three windows show ready.' -ForegroundColor Yellow
Write-Host 'Close any window to stop that process.' -ForegroundColor Gray
