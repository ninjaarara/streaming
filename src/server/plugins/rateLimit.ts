/**
 * Rate limiting plugin configuration
 */
import type { FastifyInstance } from "fastify"
import rateLimit from "@fastify/rate-limit"
import { isIP } from "node:net"
import { sharedCache } from "../services/shared-cache.js"

export async function registerRateLimitPlugin(app: FastifyInstance) {
    const redis = sharedCache(app)
    type Count = { current: number; ttl: number }
    class SharedLimits {
        private buckets = new Map<string, { current: number; until: number }>()
        private prefix = "sura:limit:v1:global:"

        child(options: unknown) {
            const { routeInfo } = options as { routeInfo: { method: string; url: string } }
            const child = new SharedLimits()
            child.prefix = "sura:limit:v1:" + routeInfo.method + ":" + routeInfo.url + ":"
            return child
        }

        incr(ip: string, done: (error: Error | null, result?: Count) => void, windowMs = 60000) {
            const fallback = () => {
                const now = Date.now()
                let bucket = this.buckets.get(ip)
                if (!bucket || bucket.until <= now) {
                    if (this.buckets.size >= 10000) this.buckets.delete(this.buckets.keys().next().value!)
                    bucket = { current: 0, until: now + windowMs }
                    this.buckets.set(ip, bucket)
                }
                done(null, { current: ++bucket.current, ttl: bucket.until - now })
            }
            if (redis?.status !== "ready") return fallback()
            redis.eval(`
                local n = redis.call('INCR', KEYS[1])
                if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
                return {n, redis.call('PTTL', KEYS[1])}
            `, 1, this.prefix + ip, windowMs).then(result => {
                const [current, ttl] = result as [number, number]
                done(null, { current, ttl })
            }, fallback)
        }
    }
    await app.register(rateLimit, {
        ...(redis ? { store: SharedLimits } : {}),
        keyGenerator(request) {
            const peer = request.raw.socket.remoteAddress
            const visitor = request.headers["cf-connecting-ip"]
            const local = peer === "127.0.0.1" || peer === "::1" || peer === "::ffff:127.0.0.1"
            if (process.env.LOCAL_CLOUDFLARE_TUNNEL === "true" && local && typeof visitor === "string" && isIP(visitor)) {
                return visitor
            }
            return request.ip
        },
        max: 120,
        timeWindow: "1 minute",
    })
}
