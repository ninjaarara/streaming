# Unified local launcher for SuraWeb + Streaming API (Rust) + Movies Engine (Bun)
param(
    [int]$WebPort = 5183,
    [int]$ApiPort = 8081,
    [int]$AdminPort = 8084,
    [int]$EnginePort = 3001
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

Write-Host "Starting unified Streaming stack from $Root ..." -ForegroundColor Cyan

# Use the existing project configuration for subtitle metadata lookup.
$envFile = Join-Path $Root ".env"
if (Test-Path -LiteralPath $envFile) {
    $lines = Get-Content -LiteralPath $envFile
    foreach ($name in @("TMDB_API_KEY", "VITE_TMDB_API_KEY", "SUBDL_API_KEY")) {
        if (-not [Environment]::GetEnvironmentVariable($name, "Process")) {
            $line = $lines | Where-Object { $_ -match "^\s*$name\s*=" } | Select-Object -First 1
            if ($line) {
                $value = ($line -split "=", 2)[1].Trim().Trim('"').Trim("'")
                [Environment]::SetEnvironmentVariable($name, $value, "Process")
            }
        }
    }
}
if (-not $env:TMDB_API_KEY -and $env:VITE_TMDB_API_KEY) {
    $env:TMDB_API_KEY = $env:VITE_TMDB_API_KEY
}

# 1. Start Movies Engine (Bun)
Start-Process powershell -WindowStyle Hidden -RedirectStandardOutput (Join-Path $env:TEMP 'suraweb-engine-out.log') -RedirectStandardError (Join-Path $env:TEMP 'suraweb-engine-err.log') -ArgumentList @(
    "-Command",
    "Set-Location '$Root\services\movies-engine'; `$env:PORT='$EnginePort'; `$env:HOST='127.0.0.1'; npx --yes bun src/index.js"
)

# 2. Start Rust Streaming API
Start-Process powershell -WindowStyle Hidden -RedirectStandardOutput (Join-Path $env:TEMP 'suraweb-api-out.log') -RedirectStandardError (Join-Path $env:TEMP 'suraweb-api-err.log') -ArgumentList @(
    "-Command",
    "Set-Location '$Root'; `$env:APP_HOST='127.0.0.1'; `$env:APP_PORT='$ApiPort'; `$env:ADMIN_APP_HOST='127.0.0.1'; `$env:ADMIN_APP_PORT='$AdminPort'; `$env:STREAMING_BASE_URL='http://127.0.0.1:$EnginePort'; node --env-file=.env scripts/start-streaming-api.mjs"
)

# 3. Start SuraWeb (Fastify + React)
Start-Process powershell -WindowStyle Hidden -RedirectStandardOutput (Join-Path $env:TEMP 'suraweb-web-out.log') -RedirectStandardError (Join-Path $env:TEMP 'suraweb-web-err.log') -ArgumentList @(
    "-Command",
    "Set-Location '$Root'; `$env:PORT='$WebPort'; `$env:NODE_ENV='production'; `$env:LIGHTWEIGHT_API_URL='http://127.0.0.1:$ApiPort'; node --env-file=.env build/server/index.js"
)

$subtitleHome = if ($env:SUBTITLE_HOME) { $env:SUBTITLE_HOME } else { Join-Path $env:LOCALAPPDATA "SuraWeb\subtitles" }
if (Test-Path -LiteralPath (Join-Path $subtitleHome "venv\Scripts\python.exe")) {
    Start-Process node -WorkingDirectory $Root -WindowStyle Hidden -ArgumentList '--env-file=.env','scripts/start-subtitle-worker.mjs' -RedirectStandardOutput (Join-Path $env:TEMP 'suraweb-subtitles-out.log') -RedirectStandardError (Join-Path $env:TEMP 'suraweb-subtitles-err.log')
}
Write-Host "All services launched! Open http://localhost:$WebPort once ready." -ForegroundColor Green
