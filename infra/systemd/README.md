# Production Linux `systemd` Templates

Run each service in its own isolated `systemd` unit with automatic restarts and strict `MemoryMax` limits so a runaway scraper in `movies-engine` can never bring down the Rust media proxy or SuraWeb.

## 1. `/etc/systemd/system/sura-movies-engine.service`
```ini
[Unit]
Description=SuraWeb Movies Engine (Bun)
After=network-online.target

[Service]
Type=simple
WorkingDirectory=/opt/streaming/services/movies-engine
EnvironmentFile=/opt/streaming/.env
Environment=HOST=127.0.0.1
Environment=PORT=3001
ExecStart=/usr/local/bin/bun src/index.js
Restart=always
RestartSec=3
MemoryMax=512M

[Install]
WantedBy=multi-user.target
```

## 2. `/etc/systemd/system/sura-streaming-api@.service` (Multi-Node Template)
All Rust proxy nodes share the same `MEDIA_SIGN_KEY` from `/opt/streaming/.env`, so signed `/media?token=...` URLs work identically across every node.
```ini
[Unit]
Description=SuraWeb Streaming API Node (Rust release on port %i)
After=network-online.target postgresql.service sura-movies-engine.service

[Service]
Type=simple
WorkingDirectory=/opt/streaming/services/streaming-api
EnvironmentFile=/opt/streaming/.env
Environment=APP_HOST=127.0.0.1
Environment=APP_PORT=%i
Environment=ADMIN_APP_HOST=127.0.0.1
Environment=ADMIN_APP_PORT=1%i
Environment=STREAMING_BASE_URL=http://127.0.0.1:3001
ExecStart=/opt/streaming/services/streaming-api/target/release/lightweight-api
Restart=always
RestartSec=2
MemoryMax=512M

[Install]
WantedBy=multi-user.target
```

## 3. `/etc/systemd/system/sura-web.service`
```ini
[Unit]
Description=SuraWeb BFF (Fastify + React SPA)
After=network-online.target redis-server.service

[Service]
Type=simple
WorkingDirectory=/opt/streaming
EnvironmentFile=/opt/streaming/.env
Environment=NODE_ENV=production
Environment=PORT=5183
Environment=TRUST_PROXY=true
Environment=LIGHTWEIGHT_API_URLS=http://127.0.0.1:8081,http://127.0.0.1:8082
ExecStart=/usr/bin/node build/server/index.js
Restart=always
RestartSec=2
MemoryMax=512M

[Install]
WantedBy=multi-user.target
```

## 4. Enable & Monitor (Example: 2 Rust Proxy Nodes on 8081 & 8082)
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now sura-movies-engine sura-streaming-api@8081 sura-streaming-api@8082 sura-web

# Deep stack health probe (localhost or Bearer ADMIN_API_TOKEN):
curl -s http://127.0.0.1:5183/api/health/stack | jq
```
