import { fork, spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { once } from "node:events"
import { subscribe } from "node:diagnostics_channel"
import { statSync } from "node:fs"
import http from "node:http"
import os from "node:os"
import { createInterface } from "node:readline"
import { setTimeout as sleep } from "node:timers/promises"
import { fileURLToPath } from "node:url"

const key = () => randomBytes(32).toString("hex")
const now = () => performance.now()
const mb = (n) => Math.round(n / 1048576)

if (process.send) {
    let mediaRequests = 0
    subscribe("http.client.request.start", ({ request }) => {
        if (request.path.startsWith("/media?token=")) mediaRequests++
    })
    const { buildApp } = await import("../build/server/app.js")
    const app = await buildApp()
    const address = await app.listen({ host: "127.0.0.1", port: 0 })
    let cpu = process.cpuUsage(),
        start = now(),
        peak = 0
    setInterval(() => {
        peak = Math.max(peak, process.memoryUsage.rss())
    }, 250).unref()
    process.on("message", () => {
        const diff = process.cpuUsage(cpu)
        process.send({ mediaRequests, cpuPctOneCore: Math.round((diff.user + diff.system) / (10 * (now() - start))), peakFastifyMB: mb(peak) })
        mediaRequests = 0
        cpu = process.cpuUsage()
        start = now()
        peak = 0
    })
    process.on("disconnect", () => process.exit())
    process.send(address)
} else {
    await benchmark()
}

async function benchmark() {
    const [exe, segment, rounds = "10", ...levels] = process.argv.slice(2)
    const size = statSync(segment).size
    const count = Number(rounds)
    if (!Number.isInteger(count) || count < 1 || count > 64) throw Error("Use 1-64 segments")
    const rust = spawn(exe, ["local_hls_fixture", "--ignored", "--nocapture"], {
        windowsHide: true,
        env: { ...process.env, LOAD_SEGMENT: segment, MEDIA_SIGN_KEY: key(), ADMIN_API_TOKEN: key() },
    })
    rust.stderr.pipe(process.stderr)
    let server
    const pool = new http.Agent({ keepAlive: true, maxFreeSockets: 64 })
    try {
        let port, playlist
        for await (const line of createInterface({ input: rust.stdout })) {
            const match = line.match(/HLS_READY (\d+) (\/media\?token=\S+)/)
            if (match) {
                ;[, port, playlist] = match
                break
            }
        }
        if (!port) throw Error("Rust fixture failed")
        const redis = process.env.TEST_REDIS_URL || ""
        if (redis && !/^redis:\/\/127\.0\.0\.1:\d+$/.test(redis)) throw Error("Use isolated local Redis")
        server = fork(fileURLToPath(import.meta.url), [], {
            windowsHide: true,
            env: {
                ...process.env,
                NODE_ENV: "production",
                REDIS_URL: redis,
                LOCAL_CLOUDFLARE_TUNNEL: "true",
                TRUST_PROXY: "false",
                SESSION_SECRET: key(),
                LIGHTWEIGHT_API_TOKEN: key(),
                LIGHTWEIGHT_API_URL: "http://127.0.0.1:" + port,
                VITE_TMDB_API_KEY: "",
                TMDB_API_KEY: "",
                VITE_STANDALONE: "false",
            },
        })
        const [base] = await once(server, "message")
        const sample = async () => {
            const response = once(server, "message")
            server.send("stats")
            return (await response)[0]
        }
        function get(path, headers, video = false) {
            if (!path.startsWith("/media?token=") && path !== "/") throw Error("Invalid fixture path")
            return new Promise((resolve, reject) => {
                const req = http.get(base + path, { headers, agent: pool, signal: AbortSignal.timeout(6000) }, (res) => {
                    let bytes = 0,
                        text = ""
                    res.on("data", (chunk) => {
                        bytes += chunk.length
                        if (!video) text += chunk.toString()
                    })
                    res.on("error", reject)
                    res.on("end", () => {
                        if (res.statusCode !== 200) return reject(Error("HTTP " + res.statusCode))
                        if (video && bytes !== size) return reject(Error("Truncated"))
                        resolve({ text, cookie: res.headers["set-cookie"]?.[0].split(";")[0] })
                    })
                })
                req.on("error", reject)
            })
        }
        console.log("segment", size, "bytes, Mbps", (size * 8) / 2e6, "rounds", count, "Redis", !!redis)
        let group = 0
        for (const users of levels.length ? levels.map(Number) : [10, 50, 100, 200, 400, 800, 1000]) {
            if (!Number.isInteger(users) || users < 1 || users > 1500) throw Error("Invalid level")
            group++
            await sample()
            const start = now(),
                times = [],
                errors = {},
                lateUsers = new Set(),
                startup = []
            let minFree = Infinity,
                late = 0,
                aborted = false
            const monitor = setInterval(() => {
                minFree = Math.min(minFree, mb(os.freemem()))
                if (minFree < 240) aborted = true
            }, 250)
            await Promise.all(
                Array.from({ length: users }, async (_, i) => {
                    await sleep((2000 * i) / users)
                    const headers = { "user-agent": "Mozilla/5.0 (Local Load Test)", "sec-fetch-site": "same-origin", "cf-connecting-ip": ["10", group, Math.floor(i / 250), (i % 250) + 1].join(".") }
                    try {
                        if (aborted) return
                        const begin = now()
                        headers.cookie = (await get("/", headers)).cookie
                        const paths = (await get(playlist, headers)).text.split(/\r?\n/).filter((p) => p.startsWith("/media?token="))
                        if (paths.length < count) throw Error("Missing playlist")
                        const origin = now()
                        for (let n = 0; n < count && !aborted; n++) {
                            const due = origin + n * 2000
                            if (n) await sleep(Math.max(0, due - now()))
                            const before = now()
                            await get(paths[n], headers, true)
                            const end = now()
                            if (!n) startup.push(end - begin)
                            times.push(end - before)
                            if (end > due + 2000) {
                                late++
                                lateUsers.add(i)
                            }
                        }
                    } catch (e) {
                        errors[e.message] = (errors[e.message] || 0) + 1
                    }
                })
            )
            clearInterval(monitor)
            const sec = (now() - start) / 1000
            const pct = (a, p) => Math.round(a.sort((x, y) => x - y)[Math.ceil(a.length * p) - 1] ?? 0)
            const result = {
                users,
                sec: +sec.toFixed(2),
                segments: times.length,
                errors,
                late,
                lateUsers: lateUsers.size,
                startupP95: pct(startup, 0.95),
                p95: pct(times, 0.95),
                p99: pct(times, 0.99),
                max: pct(times, 1),
                Mbps: Math.round((times.length * size * 8) / sec / 1e6),
                minFree,
                ...(await sample()),
                aborted,
            }
            console.log(JSON.stringify(result))
            if (aborted || times.length !== count * users || late > 0) break
            await sleep(1000)
        }
    } finally {
        pool.destroy()
        server?.kill()
        rust.kill()
    }
}
