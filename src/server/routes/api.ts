/**
 * Server API route orchestrator — registers domain modules
 */
import type { FastifyInstance } from "fastify"
import { registerHome } from "../modules/home/home.route.js"
import { registerTmdb } from "../modules/tmdb/tmdb.route.js"
import { registerSubtitleJobs } from "../modules/subtitles/subtitle-jobs.route.js"
import { registerStreamingRoutes } from "../modules/streaming/streaming.route.js"
import { registerRatingsRoutes } from "../modules/ratings/ratings.route.js"

export async function registerApiRoutes(app: FastifyInstance) {
    registerHome(app)
    registerTmdb(app)
    registerSubtitleJobs(app)
    registerStreamingRoutes(app)
    registerRatingsRoutes(app)

    app.get("/api/*", async (_, reply) => {
        return reply.code(404).send({ error: "Not found" })
    })
}
