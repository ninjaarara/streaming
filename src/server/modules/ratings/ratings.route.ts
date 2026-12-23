import type { FastifyInstance } from "fastify"
import { WorkBusy } from "../../infra/shared-work.js"
import { getParentalGuidance } from "./parental-guidance.service.js"
import { getRatings } from "./ratings.service.js"

export function registerRatingsRoutes(app: FastifyInstance) {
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
                reply.header("Cache-Control", "private, max-age=300")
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
                reply.header("Cache-Control", "private, max-age=300")
                return { ratings }
            } catch (error) {
                if (error instanceof WorkBusy) return reply.header("Retry-After", "5").code(503).send({ error: "Busy" })
                return reply.code(502).send({ error: "Ratings unavailable" })
            }
        }
    )
}
