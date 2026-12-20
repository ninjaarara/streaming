param(
    [ValidateRange(1,64)][int]$Rounds = 10,
    [int[]]$Viewers = @(10,50,100,200,400),
    [string]$Ffmpeg = 'ffmpeg'
)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
$container = $null
$previousRedis = $env:TEST_REDIS_URL
$segment = Join-Path ([IO.Path]::GetTempPath()) ("hls-" + [guid]::NewGuid() + ".ts")
try {
    if (!(Test-Path build/server/app.js) -or !(Test-Path build/client/client/index.html)) {
        throw 'Run npm run build first.'
    }
    & $Ffmpeg -v error -f lavfi -i 'testsrc2=size=1280x720:rate=25' -f lavfi -i 'sine=frequency=440' -t 2 -c:v libx264 -threads 2 -preset ultrafast -b:v 3600k -maxrate 3600k -bufsize 1800k -c:a aac -b:a 96k -muxrate 4000k -f mpegts $segment
    if ($LASTEXITCODE) { throw 'FFmpeg failed' }
    $exe = cargo test --manifest-path services/streaming-api/Cargo.toml --locked --release -j 1 --bin lightweight-api --no-run --message-format=json |
        ForEach-Object { ConvertFrom-Json -InputObject $_ } |
        Where-Object { $_.reason -eq 'compiler-artifact' -and $_.profile.test -and $_.executable } |
        Select-Object -ExpandProperty executable
    if ($LASTEXITCODE -or @($exe).Count -ne 1) { throw 'Rust fixture build failed' }
    $container = docker run -d --rm -p 127.0.0.1::6379 redis:7.0.11
    if ($LASTEXITCODE) { throw 'Cannot start isolated Redis' }
    $env:TEST_REDIS_URL = 'redis://' + (docker port $container 6379/tcp)
    node scripts/load-hls.mjs $exe $segment $Rounds @Viewers
    if ($LASTEXITCODE) { throw 'Load test failed' }
} finally {
    $env:TEST_REDIS_URL = $previousRedis
    if ($container -match '^[a-f0-9]{64}$') { docker stop -t 2 $container | Out-Null }
    if (Test-Path -LiteralPath $segment) { Remove-Item -LiteralPath $segment }
    Pop-Location
}
