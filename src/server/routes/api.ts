/**
 * Server routes - API endpoints (reserved for future use)
 */
import { request as httpRequest } from "node:http"
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"
import { getRatings } from "../services/ratings.js"
import { getParentalGuidance } from "../services/parental-guidance.js"
import { verifyBrowserRequest } from "../services/anti-scrape.js"

const lightweightApiTarget = new URL(process.env.LIGHTWEIGHT_API_URL || "http://127.0.0.1:8080")
const lightweightApiToken = process.env.LIGHTWEIGHT_API_TOKEN || "local-dev-admin-api-token-change-me-1234567890"

function proxyToLightweightApi(request: FastifyRequest, reply: FastifyReply) {
    const check = verifyBrowserRequest(request)
    if (!check.ok) {
        return reply.code(403).send({ error: "Forbidden" })
    }

    reply.hijack()
    const req = request.raw
    const res = reply.raw
    const headers: Record<string, string | string[] | undefined> = {
        ...req.headers,
        host: lightweightApiTarget.host,
    }
    delete headers.cookie
    if (!headers.authorization && lightweightApiToken) {
        headers.authorization = `Bearer ${lightweightApiToken}`
    }

    const upstream = httpRequest(
        {
            hostname: lightweightApiTarget.hostname,
            port: lightweightApiTarget.port || 80,
            path: req.url,
            method: req.method,
            headers,
        },
        (upstreamRes) => {
            res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers)
            upstreamRes.pipe(res)
        }
    )

    upstream.on("error", (err) => {
        if (!res.headersSent) {
            res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" })
        }
        res.end(JSON.stringify({ error: `Lightweight API unavailable: ${err.message}` }))
    })

    req.pipe(upstream)
}

export async function registerApiRoutes(app: FastifyInstance) {
    app.all("/api/v1/streaming/*", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
        return proxyToLightweightApi(request, reply)
    })
    app.all("/media", { config: { rateLimit: { max: 180, timeWindow: "1 minute" } } }, async (request, reply) => {
        return proxyToLightweightApi(request, reply)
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
            if (!app.config.VITE_TMDB_API_KEY) return reply.code(503).send({ error: "Guidance unavailable" })
            try {
                const guidance = await getParentalGuidance(type as "movie" | "tv", id, app.config.VITE_TMDB_API_KEY)
                reply.header("Cache-Control", "no-store")
                return { guidance }
            } catch {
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
            const key = app.config.VITE_TMDB_API_KEY
            if (!key) return reply.code(503).send({ error: "Ratings unavailable" })
            try {
                const ratings = await getRatings(type as "movie" | "tv", id, key)
                reply.header("Cache-Control", "no-store")
                return { ratings }
            } catch {
                return reply.code(502).send({ error: "Ratings unavailable" })
            }
        }
    )
    app.get("/api/*", async (_, reply) => {
        return reply.code(404).send({ error: "Not found" })
    })
}
