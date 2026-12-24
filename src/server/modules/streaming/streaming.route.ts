import { Agent as HttpAgent, request as httpRequest } from "node:http"
import { Agent as HttpsAgent, request as httpsRequest } from "node:https"
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"
import { verifyBrowserRequest } from "../../infra/anti-scrape.js"
import { CatalogCache } from "../../infra/catalog-cache.js"
import { sharedCache } from "../../infra/shared-cache.js"
import { segmentKey, VodCache } from "./vod-cache.js"

const lightweightApiToken = process.env.LIGHTWEIGHT_API_TOKEN || "local-dev-admin-api-token-change-me-1234567890"
if (process.env.NODE_ENV === "production" && (!process.env.LIGHTWEIGHT_API_TOKEN || process.env.LIGHTWEIGHT_API_TOKEN.length < 32)) {
    throw new Error("LIGHTWEIGHT_API_TOKEN must contain at least 32 characters in production")
}

export function parseUpstreamNodes(rawList?: string, fallbackUrl?: string): URL[] {
    const raw = (rawList || fallbackUrl || "http://127.0.0.1:8080")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    const nodes = raw.map((item) => {
        const url = new URL(item)
        if (!["http:", "https:"].includes(url.protocol)) {
            throw new Error(`Invalid LIGHTWEIGHT_API_URL protocol: ${item}`)
        }
        return url
    })
    if (!nodes.length) throw new Error("At least one Streaming API upstream node is required")
    return nodes
}

export class UpstreamPool {
    private cursor = 0
    private unhealthyUntil = new Map<string, number>()

    constructor(
        readonly nodes: URL[],
        private cooldownMs = 10_000
    ) {}

    pick(now = Date.now()): URL {
        const total = this.nodes.length
        for (let i = 0; i < total; i++) {
            const idx = (this.cursor + i) % total
            const node = this.nodes[idx]!
            const until = this.unhealthyUntil.get(node.origin) ?? 0
            if (until <= now) {
                this.cursor = (idx + 1) % total
                return node
            }
        }
        // All nodes are in cooldown: pick the next one in round-robin order to probe recovery.
        const fallback = this.nodes[this.cursor % total]!
        this.cursor = (this.cursor + 1) % total
        return fallback
    }

    markUnhealthy(node: URL, now = Date.now()) {
        if (this.nodes.length <= 1) return
        this.unhealthyUntil.set(node.origin, now + this.cooldownMs)
    }

    markHealthy(node: URL) {
        this.unhealthyUntil.delete(node.origin)
    }
}

const upstreamPool = new UpstreamPool(parseUpstreamNodes(process.env.LIGHTWEIGHT_API_URLS, process.env.LIGHTWEIGHT_API_URL))

// Reuse TCP connections across all Rust Streaming API proxy nodes so HLS segment bursts don't churn sockets
const httpAgent = new HttpAgent({ keepAlive: true, keepAliveMsecs: 30_000, maxSockets: 64, maxFreeSockets: 16 })
const httpsAgent = new HttpsAgent({ keepAlive: true, keepAliveMsecs: 30_000, maxSockets: 64, maxFreeSockets: 16 })

async function proxyToLightweightApi(request: FastifyRequest, reply: FastifyReply, cache?: VodCache) {
    const check = verifyBrowserRequest(request)
    if (!check.ok) {
        return reply.code(403).send({ error: "Forbidden" })
    }

    reply.hijack()
    const req = request.raw
    const res = reply.raw
    const started = performance.now()
    const key = cache && segmentKey(request.method, request.url, req.headers)
    let hit = key && cache?.get(key)
    const job = key && !hit ? cache?.join(key) : undefined
    if (job?.wait && key) {
        await job.wait
        if (res.destroyed) return
        hit = cache?.get(key)
    }
    if (hit) {
        res.writeHead(200, hit.headers)
        res.end(hit.body)
        return
    }

    const target = upstreamPool.pick()
    const headers: Record<string, string | string[] | undefined> = {
        host: target.host,
        authorization: `Bearer ${lightweightApiToken}`,
    }
    for (const name of ["range", "if-range", "if-none-match", "if-modified-since", "accept", "content-type", "content-length"]) {
        if (req.headers[name]) headers[name] = req.headers[name]
    }

    const isHttps = target.protocol === "https:"
    const requestUpstream = isHttps ? httpsRequest : httpRequest
    const upstream = requestUpstream(
        {
            agent: isHttps ? httpsAgent : httpAgent,
            hostname: target.hostname,
            port: target.port || (isHttps ? 443 : 80),
            path: req.url,
            method: req.method,
            headers,
        },
        (upstreamRes) => {
            if ((upstreamRes.statusCode ?? 502) < 500) {
                upstreamPool.markHealthy(target)
            }
            if (key && cache?.capture(key, upstreamRes, started)) {
                if (job?.release) upstreamRes.once("close", job.release)
            } else job?.release?.()
            delete upstreamRes.headers["x-sura-vod"]
            res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers)
            upstreamRes.on("error", () => res.destroy())
            upstreamRes.pipe(res)
        }
    )

    upstream.setTimeout(req.url?.startsWith("/api/v1/streaming/") ? 120000 : 30000, () => upstream.destroy(new Error("Upstream timeout")))
    res.on("close", () => {
        if (!res.writableEnded) {
            job?.release?.()
            upstream.destroy()
        }
    })

    upstream.on("error", () => {
        upstreamPool.markUnhealthy(target)
        job?.release?.()
        if (res.destroyed || res.writableEnded) return
        if (res.headersSent) return res.destroy()
        res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" })
        res.end(JSON.stringify({ error: "Streaming API unavailable" }))
    })

    req.on("error", () => upstream.destroy())
    req.pipe(upstream)
}

export function registerStreamingRoutes(app: FastifyInstance) {
    const cache = process.env.VOD_CACHE_DISABLED === "true" ? undefined : new VodCache()
    const qualityCache = new CatalogCache<{ has4k: boolean; hasHd: boolean; maxQuality: "4K" | "HD" | null }>(1024, 6 * 60 * 60_000, 12, sharedCache(app))
    const downloadsCache = new CatalogCache<{ source: string; folder: string | null; files: unknown[] }>(512, 30 * 60_000, 12, sharedCache(app))
    const engineBase = (process.env.STREAMING_BASE_URL || "http://127.0.0.1:3001").replace(/\/$/, "")

    app.addHook("onClose", async () => {
        httpAgent.destroy()
        httpsAgent.destroy()
    })

    // Lightweight 4K badge probe for movie detail pages (cached 6h in Redis + warms stream cache)
    app.get<{ Params: { type: string; id: string } }>(
        "/api/v1/quality/:type/:id",
        { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
        async (request, reply) => {
            if (!verifyBrowserRequest(request).ok) return reply.code(403).send({ error: "Forbidden" })
            const { type, id } = request.params
            if (type !== "movie" || !/^[1-9]\d{0,9}$/.test(id)) {
                return reply.code(400).send({ error: "Invalid title" })
            }
            try {
                const result = await qualityCache.get(`quality:badge:v3:${type}:${id}`, async () => {
                    const res = await fetch(`${engineBase}/api/stream/${type}/${id}`, {
                        signal: AbortSignal.timeout(14_000),
                    })
                    if (!res.ok) throw new Error(`Engine HTTP ${res.status}`)
                    const data = (await res.json()) as {
                        sources_status?: string
                        streams?: Array<{ quality?: string | null; qualities?: Array<string | { label?: string; resolution?: string }> }>
                    }
                    const allLabels = (data.streams ?? []).flatMap((s) =>
                        [
                            s.quality,
                            ...(Array.isArray(s.qualities) ? s.qualities.map((q) => (typeof q === "string" ? q : q?.label || q?.resolution)) : []),
                        ]
                            .filter(Boolean)
                            .map(String)
                    )
                    const has4k = allLabels.some((l) => l.includes("2160") || l.includes("3840") || /\b4k\b/i.test(l))
                    const hasHd = has4k || allLabels.some((l) => l.includes("1080") || l.includes("1920") || /\bfhd\b/i.test(l))
                    const maxQuality: "4K" | "HD" | null = has4k ? "4K" : hasHd ? "HD" : null
                    if (!has4k && data.sources_status === "collecting") {
                        const pendingErr = new Error("COLLECTING") as Error & { pending?: boolean; hasHd?: boolean }
                        pendingErr.pending = true
                        pendingErr.hasHd = hasHd
                        throw pendingErr
                    }
                    return { has4k, hasHd, maxQuality }
                })
                reply.header("Cache-Control", "private, max-age=600")
                return result
            } catch (err) {
                reply.header("Cache-Control", "no-store")
                const pendingErr = err as { pending?: boolean; hasHd?: boolean } | null
                if (pendingErr?.pending) {
                    const hasHd = Boolean(pendingErr.hasHd)
                    return { has4k: false, hasHd, maxQuality: hasHd ? "HD" : null, pending: true }
                }
                return { has4k: false, hasHd: false, maxQuality: null }
            }
        }
    )

    app.get<{ Params: { id: string } }>(
        "/api/v1/downloads/movie/:id",
        { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
        async (request, reply) => {
            if (!verifyBrowserRequest(request).ok) return reply.code(403).send({ error: "Forbidden" })
            const { id } = request.params
            if (!/^[1-9]\d{0,9}$/.test(id)) return reply.code(400).send({ error: "Invalid title" })
            try {
                const result = await downloadsCache.get(`downloads:movie:${id}`, async () => {
                    const res = await fetch(`${engineBase}/api/downloads/movie/${id}`, {
                        signal: AbortSignal.timeout(12_000),
                    })
                    if (!res.ok) throw new Error(`Engine HTTP ${res.status}`)
                    return (await res.json()) as { source: string; folder: string | null; files: unknown[] }
                })
                reply.header("Cache-Control", "private, max-age=300")
                return result
            } catch {
                reply.header("Cache-Control", "no-store")
                return { source: "a.111477.xyz", folder: null, files: [] }
            }
        }
    )

    app.get<{ Params: { id: string; season: string; episode: string } }>(
        "/api/v1/downloads/tv/:id/:season/:episode",
        { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
        async (request, reply) => {
            if (!verifyBrowserRequest(request).ok) return reply.code(403).send({ error: "Forbidden" })
            const { id, season, episode } = request.params
            if (![id, season, episode].every((v) => /^[1-9]\d{0,9}$/.test(v))) {
                return reply.code(400).send({ error: "Invalid episode" })
            }
            try {
                const result = await downloadsCache.get(`downloads:tv:${id}:${season}:${episode}`, async () => {
                    const res = await fetch(`${engineBase}/api/downloads/tv/${id}/${season}/${episode}`, {
                        signal: AbortSignal.timeout(12_000),
                    })
                    if (!res.ok) throw new Error(`Engine HTTP ${res.status}`)
                    return (await res.json()) as { source: string; folder: string | null; files: unknown[] }
                })
                reply.header("Cache-Control", "private, max-age=300")
                return result
            } catch {
                reply.header("Cache-Control", "no-store")
                return { source: "a.111477.xyz", folder: null, files: [] }
            }
        }
    )

    app.all("/api/v1/streaming/*", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
        return proxyToLightweightApi(request, reply)
    })
    app.all("/media", { config: { rateLimit: { max: 1200, timeWindow: "1 minute" } } }, async (request, reply) => {
        return proxyToLightweightApi(request, reply, cache)
    })
    app.all("/media/*", { config: { rateLimit: { max: 180, timeWindow: "1 minute" } } }, async (request, reply) => {
        return proxyToLightweightApi(request, reply)
    })
}
