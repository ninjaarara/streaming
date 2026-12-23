/**
 * Fastify application factory
 * Sets up the core Fastify instance with plugins and routes
 */
import Fastify from "fastify"
import { registerPlugins } from "./plugins/index.js"
import { registerHealthRoutes } from "./modules/health/health.route.js"
import { requestLogger } from "./plugins/logger.js"
import "./types/index.js"
import { registerApiRoutes } from "./routes/api.js"
import { registerLabyrinthRoutes } from "./modules/labyrinth/labyrinth.route.js"
import { ensureSessionCookie } from "./infra/anti-scrape.js"

export async function buildApp() {
    const app = Fastify({
        logger: false,
        trustProxy: process.env.TRUST_PROXY === "true",
    })

    // Register request logging
    app.addHook("onRequest", requestLogger)

    // Register all plugins
    await registerPlugins(app)

    // Register routes
    await registerHealthRoutes(app)
    await registerApiRoutes(app)
    registerLabyrinthRoutes(app)

    // Catch-all route for SPA (issues signed HttpOnly session cookie for browser viewers)
    app.get("*", (request, reply) => {
        // Never fall through missing static chunks to the SPA HTML shell (prevents MIME-type JS errors)
        if (request.url.startsWith("/assets/")) {
            reply.header("Cache-Control", "no-store")
            return reply.code(404).send("Not found")
        }
        reply.header("Cache-Control", "private, no-store")
        ensureSessionCookie(request, reply)
        return reply.html()
    })

    return app
}
