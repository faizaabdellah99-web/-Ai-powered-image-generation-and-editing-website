#Requires -Version 5.1
<#
.SYNOPSIS
    Start FrameLab AI — rembg server + Node backend + Vite frontend in separate windows.

.DESCRIPTION
    Launches three processes in new PowerShell windows:
      (a) rembg HTTP server  — http://127.0.0.1:7000  (model: u2netp)
      (b) Node backend       — http://localhost:4000
      (c) Vite frontend      — http://localhost:5173

    Prerequisites:
      • Python + rembg installed:  pip install rembg[cli]
      • Node 20.19+
      • MongoDB running (local or Atlas)
      • backend/.env exists and JWT_SECRET is set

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

# ── Resolve project root (the folder this script lives in) ───────────────────
$Root    = $PSScriptRoot
$Backend = Join-Path $Root 'backend'
$Frontend = Join-Path $Root 'frontend'

# ── Helper: open a new PowerShell window with a coloured title ────────────────
function Start-Window {
    param(
        [string]$Title,
        [string]$WorkDir,
        [string]$Command,       # command string to execute inside the new window
        [string]$FgColor = 'White',
        [string]$BgColor = 'DarkBlue'
    )
    # Build a self-contained script block: set title + colours, cd, run command.
    $escaped = $Command -replace "'", "''"
    $block = @"
`$Host.UI.RawUI.WindowTitle = '$Title'
`$Host.UI.RawUI.ForegroundColor = '$FgColor'
`$Host.UI.RawUI.BackgroundColor = '$BgColor'
Clear-Host
Set-Location '$WorkDir'
Write-Host "=== $Title ===" -ForegroundColor Cyan
$Command
"@
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($block))
    Start-Process powershell.exe -ArgumentList "-NoExit", "-EncodedCommand", $encoded
}

# ── (a) rembg server ──────────────────────────────────────────────────────────
if (-not $NoRembg) {
    Write-Host "[FrameLab] Starting rembg server on port 7000..." -ForegroundColor Cyan

    # Environment variables consumed by rembg / ONNX Runtime.
    # OMP_NUM_THREADS limits CPU thread usage; U2NET_HOME tells rembg where to
    # cache the downloaded model; U2NET_DEFAULT_MODEL selects u2netp at startup.
    $rembgEnv = @(
        "`$env:OMP_NUM_THREADS = '4'",
        "`$env:U2NET_HOME      = `"`$env:USERPROFILE\.u2net`"",
        "`$env:U2NET_DEFAULT_MODEL = 'u2netp'"
    ) -join "; "

    $rembgCmd = "$rembgEnv; rembg s --host 127.0.0.1 --port 7000 --no-ui"

    Start-Window `
        -Title    'FrameLab AI — rembg :7000' `
        -WorkDir  $Root `
        -Command  $rembgCmd `
        -FgColor  'Green' `
        -BgColor  'Black'

    # Give rembg a moment to bind before the backend tries its first request.
    Start-Sleep -Milliseconds 1500
}

# ── (b) Node backend ──────────────────────────────────────────────────────────
Write-Host "[FrameLab] Starting backend on port 4000..." -ForegroundColor Cyan

# Warn if .env is missing so the user gets a clear message instead of a crash.
$envFile = Join-Path $Backend '.env'
if (-not (Test-Path $envFile)) {
    Write-Warning ".env not found at $envFile"
    Write-Warning "Copy backend\.env.example to backend\.env and set JWT_SECRET before continuing."
    Write-Warning "The backend window will start but will exit immediately with 'JWT_SECRET must be set'."
}

Start-Window `
    -Title   'FrameLab AI — backend :4000' `
    -WorkDir $Backend `
    -Command 'npm run dev' `
    -FgColor 'White' `
    -BgColor 'DarkBlue'

# ── (c) Vite frontend ─────────────────────────────────────────────────────────
if (-not $NoFrontend) {
    Write-Host "[FrameLab] Starting frontend on port 5173..." -ForegroundColor Cyan

    # Vite falls back to 5174 if 5173 is taken; set the preferred port explicitly.
    $viteCmd = 'npx vite --port 5173'

    Start-Window `
        -Title   'FrameLab AI — frontend :5173' `
        -WorkDir $Frontend `
        -Command $viteCmd `
        -FgColor 'White' `
        -BgColor 'DarkMagenta'
}

# ── Summary ───────────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "FrameLab AI is starting up:" -ForegroundColor Green
if (-not $NoRembg)    { Write-Host "  rembg      http://127.0.0.1:7000  (model: u2netp)" }
Write-Host              "  backend    http://localhost:4000"
if (-not $NoFrontend) { Write-Host "  frontend   http://localhost:5173" }
Write-Host ""
Write-Host "Open http://localhost:5173 in your browser once all three windows are ready." -ForegroundColor Yellow
Write-Host "Close any window to stop that process." -ForegroundColor Gray
