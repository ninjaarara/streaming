# Unified local launcher for CinePro Web + Streaming API (Rust) + Movies Engine (Bun)
param(
    [int]$WebPort = 5183,
    [int]$ApiPort = 8080,
    [int]$AdminPort = 8083,
    [int]$EnginePort = 3001
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

Write-Host "Starting unified Streaming stack from $Root ..." -ForegroundColor Cyan

# 1. Start Movies Engine (Bun)
Start-Process powershell -ArgumentList @(
    "-NoExit", "-Command",
    "Set-Location '$Root\services\movies-engine'; `$env:PORT='$EnginePort'; `$env:HOST='127.0.0.1'; npx --yes bun src/index.js"
)

# 2. Start Rust Streaming API
Start-Process powershell -ArgumentList @(
    "-NoExit", "-Command",
    "Set-Location '$Root\services\streaming-api'; `$env:APP_HOST='127.0.0.1'; `$env:APP_PORT='$ApiPort'; `$env:ADMIN_APP_HOST='127.0.0.1'; `$env:ADMIN_APP_PORT='$AdminPort'; `$env:STREAMING_BASE_URL='http://127.0.0.1:$EnginePort'; cargo run"
)

# 3. Start CinePro Web (Fastify + React)
Start-Process powershell -ArgumentList @(
    "-NoExit", "-Command",
    "Set-Location '$Root'; `$env:PORT='$WebPort'; `$env:LIGHTWEIGHT_API_URL='http://127.0.0.1:$ApiPort'; npm run start"
)

Write-Host "All services launched! Open http://localhost:$WebPort once ready." -ForegroundColor Green
