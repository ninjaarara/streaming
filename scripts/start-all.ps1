# Unified local launcher for PostgreSQL + Redis + Movies Engine (Bun) + Streaming API (Rust) + SuraWeb (Fastify/React) + Subtitle Worker
param(
    [int]$WebPort = 5183,
    [int]$ApiPort = 8081,
    [int]$AdminPort = 8084,
    [int]$EnginePort = 3001,
    [int]$PgPort = 5433,
    [int]$RedisPort = 6387
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

Write-Host "Starting unified Streaming stack from $Root ..." -ForegroundColor Cyan

# Load required keys from .env into the launcher process so child services inherit them.
$envFile = Join-Path $Root ".env"
if (-not (Test-Path -LiteralPath $envFile)) {
    throw "Missing .env file at $envFile. Copy .env.example to .env first."
}
$lines = Get-Content -LiteralPath $envFile
foreach ($name in @("TMDB_API_KEY", "VITE_TMDB_API_KEY", "SUBDL_API_KEY", "REDIS_URL", "DATABASE_URL")) {
    if (-not [Environment]::GetEnvironmentVariable($name, "Process")) {
        $line = $lines | Where-Object { $_ -match "^\s*$name\s*=" } | Select-Object -First 1
        if ($line) {
            $value = ($line -split "=", 2)[1].Trim().Trim('"').Trim("'")
            [Environment]::SetEnvironmentVariable($name, $value, "Process")
        }
    }
}
if (-not $env:TMDB_API_KEY -and $env:VITE_TMDB_API_KEY) {
    $env:TMDB_API_KEY = $env:VITE_TMDB_API_KEY
}
if (-not $env:TMDB_API_KEY) {
    Write-Warning "TMDB_API_KEY / VITE_TMDB_API_KEY is not set in .env — streaming providers and catalog will fail!"
}

function Test-PortListening([int]$Port) {
    return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

# 0a. Ensure PostgreSQL is running (local dev default on port 5433)
if (-not (Test-PortListening $PgPort)) {
    $pgCtl = "C:\Program Files\PostgreSQL\16\bin\pg_ctl.exe"
    $pgData = "C:\Users\xciors\.gemini\antigravity\brain\edc598ee-659d-46ac-bfeb-91ef166efa0c\scratch\pgdata"
    $pgLog = "C:\Users\xciors\.gemini\antigravity\brain\edc598ee-659d-46ac-bfeb-91ef166efa0c\scratch\pg.log"
    if ((Test-Path -LiteralPath $pgCtl) -and (Test-Path -LiteralPath $pgData)) {
        Write-Host "Starting PostgreSQL 16 on port $PgPort ..." -ForegroundColor Yellow
        & $pgCtl -D $pgData -l $pgLog -o "-p $PgPort" start | Out-Null
    } else {
        Write-Warning "PostgreSQL is not listening on port $PgPort. Start PostgreSQL manually before Streaming API."
    }
}

# 0b. Ensure Redis is running (local dev default on port 6387)
if (-not (Test-PortListening $RedisPort)) {
    $redisBin = Get-ChildItem "C:\laragon\bin\redis" -Recurse -Filter "redis-server.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
    if ($redisBin) {
        $redisPass = ""
        if ($env:REDIS_URL -match "^redis://:([^@]+)@") { $redisPass = $Matches[1] }
        $redisArgs = @("--bind", "127.0.0.1", "--port", "$RedisPort")
        if ($redisPass) { $redisArgs += @("--requirepass", $redisPass) }
        Write-Host "Starting Redis on port $RedisPort ..." -ForegroundColor Yellow
        Start-Process -FilePath $redisBin -WindowStyle Hidden -ArgumentList $redisArgs `
            -RedirectStandardOutput (Join-Path $env:TEMP 'suraweb-redis-out.log') `
            -RedirectStandardError (Join-Path $env:TEMP 'suraweb-redis-err.log')
        Start-Sleep -Seconds 1
    } else {
        Write-Warning "Redis is not listening on port $RedisPort. SuraWeb will fall back to local cache and subtitle jobs will be unavailable."
    }
}

# 1. Start Movies Engine (Bun)
if (-not (Test-PortListening $EnginePort)) {
    Start-Process powershell -WindowStyle Hidden -RedirectStandardOutput (Join-Path $env:TEMP 'suraweb-engine-out.log') -RedirectStandardError (Join-Path $env:TEMP 'suraweb-engine-err.log') -ArgumentList @(
        "-Command",
        "Set-Location '$Root\services\movies-engine'; `$env:PORT='$EnginePort'; `$env:HOST='127.0.0.1'; `$env:TMDB_API_KEY='$($env:TMDB_API_KEY)'; npx --yes bun src/index.js"
    )
}

# 2. Start Rust Streaming API
if (-not (Test-PortListening $ApiPort)) {
    Start-Process powershell -WindowStyle Hidden -RedirectStandardOutput (Join-Path $env:TEMP 'suraweb-api-out.log') -RedirectStandardError (Join-Path $env:TEMP 'suraweb-api-err.log') -ArgumentList @(
        "-Command",
        "Set-Location '$Root'; `$env:APP_HOST='127.0.0.1'; `$env:APP_PORT='$ApiPort'; `$env:ADMIN_APP_HOST='127.0.0.1'; `$env:ADMIN_APP_PORT='$AdminPort'; `$env:STREAMING_BASE_URL='http://127.0.0.1:$EnginePort'; node --env-file=.env scripts/start-streaming-api.mjs"
    )
}

# 3. Start SuraWeb (Fastify + React)
if (-not (Test-PortListening $WebPort)) {
    Start-Process powershell -WindowStyle Hidden -RedirectStandardOutput (Join-Path $env:TEMP 'suraweb-web-out.log') -RedirectStandardError (Join-Path $env:TEMP 'suraweb-web-err.log') -ArgumentList @(
        "-Command",
        "Set-Location '$Root'; `$env:PORT='$WebPort'; `$env:NODE_ENV='production'; `$env:LIGHTWEIGHT_API_URL='http://127.0.0.1:$ApiPort'; node --env-file=.env build/server/index.js"
    )
}

# 4. Start Subtitle Worker (if venv exists)
$subtitleHome = if ($env:SUBTITLE_HOME) { $env:SUBTITLE_HOME } else { Join-Path $env:LOCALAPPDATA "SuraWeb\subtitles" }
if (Test-Path -LiteralPath (Join-Path $subtitleHome "venv\Scripts\python.exe")) {
    Start-Process node -WorkingDirectory $Root -WindowStyle Hidden -ArgumentList '--env-file=.env','scripts/start-subtitle-worker.mjs' -RedirectStandardOutput (Join-Path $env:TEMP 'suraweb-subtitles-out.log') -RedirectStandardError (Join-Path $env:TEMP 'suraweb-subtitles-err.log')
}

Write-Host "All services launched! Open http://localhost:$WebPort once ready." -ForegroundColor Green
