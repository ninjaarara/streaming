import { WorkBusy } from "../services/shared-work.js"
import { segmentKey, VodCache } from "../services/vod-cache.js"
/**
 * Server routes - API endpoints (reserved for future use)
 */
import { request as httpRequest } from "node:http"
import { request as httpsRequest } from "node:https"
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"
import { getRatings } from "../services/ratings.js"
import { registerHome } from "./home.js"
import { registerTmdb } from "./tmdb.js"
import { registerSubtitleJobs } from "./subtitle-jobs.js"
import { getParentalGuidance } from "../services/parental-guidance.js"
import { verifyBrowserRequest } from "../services/anti-scrape.js"

const lightweightApiTarget = new URL(process.env.LIGHTWEIGHT_API_URL || "http://127.0.0.1:8080")
const lightweightApiToken = process.env.LIGHTWEIGHT_API_TOKEN || "local-dev-admin-api-token-change-me-1234567890"
if (!["http:", "https:"].includes(lightweightApiTarget.protocol)) throw new Error("Invalid LIGHTWEIGHT_API_URL protocol")
if (process.env.NODE_ENV === "production" && (!process.env.LIGHTWEIGHT_API_TOKEN || process.env.LIGHTWEIGHT_API_TOKEN.length < 32)) {
    throw new Error("LIGHTWEIGHT_API_TOKEN must contain at least 32 characters in production")
}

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

export async function registerApiRoutes(app: FastifyInstance) {
    const cache = process.env.VOD_CACHE_DISABLED === "true" ? undefined : new VodCache()
    registerHome(app)
    registerTmdb(app)
    registerSubtitleJobs(app)
    app.all("/api/v1/streaming/*", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
        return proxyToLightweightApi(request, reply)
    })
    app.all("/media", { config: { rateLimit: { max: 180, timeWindow: "1 minute" } } }, async (request, reply) => {
        return proxyToLightweightApi(request, reply, cache)
    })
    app.all("/media/*", { config: { rateLimit: { max: 180, timeWindow: "1 minute" } } }, async (request, reply) => {
        return proxyToLightweightApi(request, reply)
    })
    app.get<{ Params: { type: string; id: string } }>(
        "/api/parental-guidance/:type/:id",
        { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
        async (request, reply) => {
            const { type, id } = request.params
            if (!["movie", "tv"].includes(type) || !/^[1-9]\d{0,9}$/.test(id)) return reply.code(400).send({ error: "Invalid title" })
            const key = app.config.TMDB_API_KEY || app.config.VITE_TMDB_API_KEY
            if (!key) return reply.code(503).send({ error: "Guidance unavailable" })
            try {
                const guidance = await getParentalGuidance(type as "movie" | "tv", id, key)
                reply.header("Cache-Control", "no-store")
                return { guidance }
            } catch (error) {
                if (error instanceof WorkBusy) return reply.header("Retry-After", "5").code(503).send({ error: "Busy" })
                return reply.code(502).send({ error: "Guidance unavailable" })
            }
        }
    )
    app.get<{ Params: { type: string; id: string } }>(
        "/api/ratings/:type/:id",
        { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
        async (request, reply) => {
            const { type, id } = request.params
            if (!["movie", "tv"].includes(type) || !/^[1-9]\d{0,9}$/.test(id)) {
                return reply.code(400).send({ error: "Invalid title" })
            }
            const key = app.config.TMDB_API_KEY || app.config.VITE_TMDB_API_KEY
            if (!key) return reply.code(503).send({ error: "Ratings unavailable" })
            try {
                const ratings = await getRatings(type as "movie" | "tv", id, key)
                reply.header("Cache-Control", "no-store")
                return { ratings }
            } catch (error) {
                if (error instanceof WorkBusy) return reply.header("Retry-After", "5").code(503).send({ error: "Busy" })
                return reply.code(502).send({ error: "Ratings unavailable" })
            }
        }
    )
    app.get("/api/*", async (_, reply) => {
        return reply.code(404).send({ error: "Not found" })
    })
}
