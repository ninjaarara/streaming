import { readCatalogJson } from "../../infra/catalog-json.js"
import { createHash } from "node:crypto"
import type { FastifyInstance } from "fastify"
import { CatalogCache } from "../../infra/catalog-cache.js"
import { sharedCache } from "../../infra/shared-cache.js"
import { verifyBrowserRequest } from "../../infra/anti-scrape.js"

const publicRoots = new Set(["movie", "tv", "search", "discover", "genre", "trending", "watch", "person", "collection", "keyword", "network", "company", "configuration", "certification", "credit", "find"])
const privateParams = /^(api_key|session_id|guest_session_id|access_token|request_token)$/i

class UpstreamError extends Error {
    constructor(readonly status: number) { super("TMDB unavailable") }
}

const dynamicRoots = new Set(["search", "discover", "trending"])
const dynamicSubpaths = new Set(["now_playing", "popular", "upcoming", "top_rated", "on_the_air", "airing_today"])

function isStaticTmdbPath(parts: string[]): boolean {
    if (dynamicRoots.has(parts[0]!)) return false
    if ((parts[0] === "movie" || parts[0] === "tv") && parts[1] && dynamicSubpaths.has(parts[1])) return false
    return true
}

export function registerTmdb(app: FastifyInstance) {
    const token = app.config.TMDB_API_KEY || app.config.VITE_TMDB_API_KEY
    const redis = sharedCache(app)
    const staticCache = new CatalogCache<unknown>(2048, 6 * 60 * 60_000, 24, redis)
    const dynamicCache = new CatalogCache<unknown>(512, 15 * 60_000, 16, redis)
    app.get<{ Params: { "*": string } }>("/api/v1/tmdb/*", {
        config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
    }, async (request, reply) => {
        if (!verifyBrowserRequest(request).ok) return reply.code(403).send({ error: "Forbidden" })
        if (!token) return reply.code(503).send({ error: "Catalog unavailable" })
        const path = request.params["*"]
        const url = new URL(request.url, "http://localhost")
        const parts = path.split("/")
        if (path.length > 300 || !parts.every(part => /^[a-zA-Z0-9_-]+$/.test(part)) || !publicRoots.has(parts[0]) || url.search.length > 2048) {
            return reply.code(400).send({ error: "Invalid catalog request" })
        }
        for (const key of [...url.searchParams.keys()]) if (privateParams.test(key)) url.searchParams.delete(key)
        url.searchParams.sort()
        const isStatic = isStaticTmdbPath(parts)
        const cache = isStatic ? staticCache : dynamicCache
        const key = "tmdb:" + createHash("sha256").update(path + "?" + url.searchParams.toString()).digest("hex")
        try {
            const data = await cache.get(key, async () => {
                const upstream = new URL("https://api.themoviedb.org/3/" + path)
                upstream.search = url.searchParams.toString()
                const headers: Record<string, string> = {}
                if (token.includes(".")) headers.Authorization = `Bearer ${token}`
                else upstream.searchParams.set("api_key", token)
                const response = await fetch(upstream, { headers, signal: AbortSignal.timeout(8000), redirect: "error" })
                if (!response.ok) {
                    await response.body?.cancel()
                    throw new UpstreamError(response.status === 404 ? 404 : response.status === 429 ? 429 : 502)
                }
                return readCatalogJson(response)
            })
            return reply.header("Cache-Control", isStatic ? "private, max-age=600, stale-while-revalidate=3600" : "private, max-age=120, stale-while-revalidate=300").send(data)
        } catch (error) {
            return reply.code(error instanceof UpstreamError ? error.status : 503).send({ error: "Catalog unavailable" })
        }
    })
}
