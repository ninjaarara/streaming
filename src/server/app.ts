/**
 * Fastify application factory
 * Sets up the core Fastify instance with plugins and routes
 */
import Fastify from "fastify"
import { registerPlugins } from "./plugins/index.js"
import { registerHealthRoutes } from "./routes/health.js"
import { requestLogger } from "./plugins/logger.js"
import "./types/index.js"
import { registerApiRoutes } from "./routes/api.js"
import { ensureSessionCookie } from "./services/anti-scrape.js"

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

    // Catch-all route for SPA (issues signed HttpOnly session cookie for browser viewers)
    app.get("*", (request, reply) => {
        reply.header("Cache-Control", "private, no-store")
        ensureSessionCookie(request, reply)
        return reply.html()
    })

    // The PWA service worker's navigateFallback requests /index.html directly;
    // serving it like any other SPA route prevents stuck navigation on update.
    app.get("/index.html", (request, reply) => {
        reply.header("Cache-Control", "private, no-store")
        ensureSessionCookie(request, reply)
        return reply.html()
    })

    return app
}
