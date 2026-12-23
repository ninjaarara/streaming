import { Agent as HttpAgent, request as httpRequest } from "node:http"
import { Agent as HttpsAgent, request as httpsRequest } from "node:https"
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"
import { verifyBrowserRequest } from "../../infra/anti-scrape.js"
import { segmentKey, VodCache } from "./vod-cache.js"

const lightweightApiTarget = new URL(process.env.LIGHTWEIGHT_API_URL || "http://127.0.0.1:8080")
const lightweightApiToken = process.env.LIGHTWEIGHT_API_TOKEN || "local-dev-admin-api-token-change-me-1234567890"
if (!["http:", "https:"].includes(lightweightApiTarget.protocol)) throw new Error("Invalid LIGHTWEIGHT_API_URL protocol")
if (process.env.NODE_ENV === "production" && (!process.env.LIGHTWEIGHT_API_TOKEN || process.env.LIGHTWEIGHT_API_TOKEN.length < 32)) {
    throw new Error("LIGHTWEIGHT_API_TOKEN must contain at least 32 characters in production")
}

// Reuse TCP connections to the upstream Streaming API so HLS segment bursts don't churn sockets
const upstreamAgent =
    lightweightApiTarget.protocol === "https:"
        ? new HttpsAgent({ keepAlive: true, keepAliveMsecs: 30_000, maxSockets: 64, maxFreeSockets: 16 })
        : new HttpAgent({ keepAlive: true, keepAliveMsecs: 30_000, maxSockets: 64, maxFreeSockets: 16 })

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
    const headers: Record<string, string | string[] | undefined> = {
        host: lightweightApiTarget.host,
        authorization: `Bearer ${lightweightApiToken}`,
    }
    for (const name of ["range", "if-range", "if-none-match", "if-modified-since", "accept", "content-type", "content-length"]) {
        if (req.headers[name]) headers[name] = req.headers[name]
    }

    const requestUpstream = lightweightApiTarget.protocol === "https:" ? httpsRequest : httpRequest
    const upstream = requestUpstream(
        {
            agent: upstreamAgent,
            hostname: lightweightApiTarget.hostname,
            port: lightweightApiTarget.port || (lightweightApiTarget.protocol === "https:" ? 443 : 80),
            path: req.url,
            method: req.method,
            headers,
        },
        (upstreamRes) => {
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
    app.addHook("onClose", async () => {
        upstreamAgent.destroy()
    })

    app.all("/api/v1/streaming/*", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
        return proxyToLightweightApi(request, reply)
    })
    app.all("/media", { config: { rateLimit: { max: 180, timeWindow: "1 minute" } } }, async (request, reply) => {
        return proxyToLightweightApi(request, reply, cache)
    })
    app.all("/media/*", { config: { rateLimit: { max: 180, timeWindow: "1 minute" } } }, async (request, reply) => {
        return proxyToLightweightApi(request, reply)
    })
}
