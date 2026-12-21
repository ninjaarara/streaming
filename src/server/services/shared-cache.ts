import type { FastifyInstance } from "fastify"
import { Redis } from "ioredis"
import { setTimeout as delay } from "node:timers/promises"
import { randomUUID } from "node:crypto"

const clients = new WeakMap<FastifyInstance, Redis>()

export function sharedCache(app: FastifyInstance) {
    const url = process.env.REDIS_URL
    if (!url) return
    const existing = clients.get(app)
    if (existing) return existing
    const redis = new Redis(url, {
        enableReadyCheck: false, enableOfflineQueue: false, maxRetriesPerRequest: 0, connectTimeout: 1500, commandTimeout: 350,
        retryStrategy: attempt => Math.min(30000, attempt * 1000),
    })
    let warned = false
    redis.on("error", () => {
        if (!warned) console.warn("Redis unavailable, using local cache and limits")
        warned = true
    })
    redis.on("ready", () => { warned = false })
    clients.set(app, redis)
    app.addHook("onClose", async () => { redis.disconnect() })
    return redis
}

// A short lease prevents identical cold requests on different replicas from
// fetching the same catalog. Never replace a newer owner's result.
export async function sharedLoad<T>(redis: Redis, key: string, ttl: number, load: () => Promise<T>) {
    const lease = key + ":lock"
    const owner = randomUUID()
    const fast = key.endsWith(":main") || key.startsWith("sura:home:v1:tmdb:")
    const deadline = Date.now() + (fast ? 9000 : 40000)
    let acquired = false
    try {
        for (;;) {
            const raw = await redis.get(key)
            if (raw) return JSON.parse(raw) as { value: T; updated: number }
            acquired = !!(await redis.set(lease, owner, "PX", fast ? 10000 : 45000, "NX"))
            if (acquired || Date.now() >= deadline) break
            await delay(100 + Math.random() * 150)
        }
    } catch {
        return { value: await load(), updated: Date.now() }
    }
    if (!acquired) throw new Error("Catalog refresh still pending")
    try {
        const entry = { value: await load(), updated: Date.now() }
        await redis.eval(`
            if redis.call('GET', KEYS[1]) == ARGV[1] then
                redis.call('SET', KEYS[2], ARGV[2], 'PX', ARGV[3])
                redis.call('DEL', KEYS[1])
            end`, 2, lease, key, owner, JSON.stringify(entry), ttl).catch(() => undefined)
        return entry
    } catch (error) {
        await redis.eval("if redis.call('GET',KEYS[1]) == ARGV[1] then redis.call('DEL',KEYS[1]) end", 1, lease, owner).catch(() => undefined)
        throw error
    }
}
