/**
 * Rate limiting plugin configuration
 */
import type { FastifyInstance } from "fastify"
import rateLimit from "@fastify/rate-limit"

export async function registerRateLimitPlugin(app: FastifyInstance) {
    await app.register(rateLimit, {
        max: 120,
        timeWindow: "1 minute",
    })
}
