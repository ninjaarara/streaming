# Unified local launcher for SuraWeb + Streaming API (Rust) + Movies Engine (Bun)
param(
    [int]$WebPort = 5183,
    [int]$ApiPort = 8080,
    [int]$AdminPort = 8083,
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
Start-Process powershell -ArgumentList @(
    "-NoExit", "-Command",
    "Set-Location '$Root\services\movies-engine'; `$env:PORT='$EnginePort'; `$env:HOST='127.0.0.1'; npx --yes bun src/index.js"
)

# 2. Start Rust Streaming API
Start-Process powershell -ArgumentList @(
    "-NoExit", "-Command",
    "Set-Location '$Root\services\streaming-api'; `$env:APP_HOST='127.0.0.1'; `$env:APP_PORT='$ApiPort'; `$env:ADMIN_APP_HOST='127.0.0.1'; `$env:ADMIN_APP_PORT='$AdminPort'; `$env:STREAMING_BASE_URL='http://127.0.0.1:$EnginePort'; cargo run --bin lightweight-api"
)

# 3. Start SuraWeb (Fastify + React)
Start-Process powershell -ArgumentList @(
    "-NoExit", "-Command",
    "Set-Location '$Root'; `$env:PORT='$WebPort'; `$env:LIGHTWEIGHT_API_URL='http://127.0.0.1:$ApiPort'; npm run start"
)

Write-Host "All services launched! Open http://localhost:$WebPort once ready." -ForegroundColor Green
