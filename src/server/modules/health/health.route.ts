/**
 * Server routes - Health check & deep stack diagnostics
 */
import { timingSafeEqual } from "node:crypto"
import type { FastifyInstance, FastifyRequest } from "fastify"
import { sharedCache } from "../../infra/shared-cache.js"
import { parseUpstreamNodes } from "../streaming/streaming.route.js"

type CheckResult = { ok: boolean; latencyMs: number; detail?: string }

function isAuthorizedStackProbe(request: FastifyRequest): boolean {
    const ip = request.socket.remoteAddress ?? ""
    if (ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1") return true
    const token = process.env.ADMIN_API_TOKEN || process.env.LIGHTWEIGHT_API_TOKEN
    const header = request.headers.authorization
    if (!token || !header?.startsWith("Bearer ")) return false
    const provided = Buffer.from(header.slice(7))
    const expected = Buffer.from(token)
    return provided.length === expected.length && timingSafeEqual(provided, expected)
}

async function probeHttp(url: string): Promise<CheckResult> {
    const started = performance.now()
    try {
        const res = await fetch(url, { signal: AbortSignal.timeout(2500) })
        await res.body?.cancel()
        const latencyMs = Math.round(performance.now() - started)
        return { ok: res.status < 500, latencyMs, detail: `HTTP ${res.status}` }
    } catch (error) {
        return {
            ok: false,
            latencyMs: Math.round(performance.now() - started),
            detail: error instanceof Error ? error.message : "unreachable",
        }
    }
}

export async function registerHealthRoutes(app: FastifyInstance) {
    app.get("/api/health", async () => {
        return { status: "ok", timestamp: new Date().toISOString() }
    })

    app.get("/api/health/stack", async (request, reply) => {
        if (!isAuthorizedStackProbe(request)) {
            return reply.code(403).send({ error: "Forbidden" })
        }

        const redis = sharedCache(app)
        const streamingNodes = parseUpstreamNodes(process.env.LIGHTWEIGHT_API_URLS, process.env.LIGHTWEIGHT_API_URL)
        const engineUrl = (process.env.STREAMING_BASE_URL || "http://127.0.0.1:3001").replace(/\/$/, "")

        const [redisCheck, subtitleWorker, streamingApiNodes, moviesEngine] = await Promise.all([
            (async (): Promise<CheckResult> => {
                if (!redis) return { ok: false, latencyMs: 0, detail: "REDIS_URL not configured" }
                const started = performance.now()
                try {
                    const pong = await redis.ping()
                    return { ok: pong === "PONG", latencyMs: Math.round(performance.now() - started), detail: pong }
                } catch (error) {
                    return { ok: false, latencyMs: Math.round(performance.now() - started), detail: error instanceof Error ? error.message : "error" }
                }
            })(),
            (async (): Promise<CheckResult> => {
                if (!redis) return { ok: false, latencyMs: 0, detail: "requires Redis" }
                const started = performance.now()
                try {
                    const cap = await redis.get("sura:subs:v2:online")
                    return { ok: Boolean(cap), latencyMs: Math.round(performance.now() - started), detail: cap || "offline" }
                } catch (error) {
                    return { ok: false, latencyMs: Math.round(performance.now() - started), detail: error instanceof Error ? error.message : "error" }
                }
            })(),
            Promise.all(
                streamingNodes.map(async (node) => ({
                    node: node.origin,
                    ...(await probeHttp(`${node.origin}/health`)),
                }))
            ),
            probeHttp(`${engineUrl}/health`),
        ])

        const healthyNodes = streamingApiNodes.filter((n) => n.ok).length
        const streamingApi: CheckResult = {
            ok: healthyNodes > 0,
            latencyMs: Math.min(...streamingApiNodes.map((n) => n.latencyMs)),
            detail: `${healthyNodes}/${streamingApiNodes.length} nodes healthy`,
        }
        const coreOk = streamingApi.ok && moviesEngine.ok
        const allOk = coreOk && redisCheck.ok && healthyNodes === streamingApiNodes.length
        reply.header("Cache-Control", "no-store")
        return reply.code(coreOk ? 200 : 503).send({
            status: allOk ? "ok" : coreOk ? "degraded" : "unhealthy",
            timestamp: new Date().toISOString(),
            uptimeSec: Math.round(process.uptime()),
            memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
            services: {
                redis: redisCheck,
                subtitleWorker,
                streamingApi,
                streamingApiNodes,
                moviesEngine,
            },
        })
    })

    if (process.env.NODE_ENV === "development" && process.argv.includes("--dev")) {
        app.get("/api/debug", async () => {
            return { mode: "development", standalone: app.config.VITE_STANDALONE }
        })
    }
}
