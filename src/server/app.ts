/**
 * Fastify application factory
 * Sets up the core Fastify instance with plugins and routes
 */
import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import Fastify from "fastify"
import { registerPlugins } from "./plugins/index.js"
import { registerHealthRoutes } from "./modules/health/health.route.js"
import { requestLogger } from "./plugins/logger.js"
import "./types/index.js"
import { registerApiRoutes } from "./routes/api.js"
import { registerLabyrinthRoutes } from "./modules/labyrinth/labyrinth.route.js"
import { ensureSessionCookie } from "./infra/anti-scrape.js"

function readServerBuildId(): string | undefined {
    try {
        const versionPath = resolve(import.meta.dirname, "..", "..", "build", "client", "client", "version.json")
        if (!existsSync(versionPath)) return undefined
        const parsed = JSON.parse(readFileSync(versionPath, "utf8")) as { buildId?: string }
        return typeof parsed.buildId === "string" && parsed.buildId ? parsed.buildId : undefined
    } catch {
        return undefined
    }
}

export async function buildApp() {
    const app = Fastify({
        logger: false,
        trustProxy: process.env.TRUST_PROXY === "true",
    })
    const buildId = readServerBuildId()

    // Register request logging
    app.addHook("onRequest", requestLogger)
    if (buildId) {
        app.addHook("onSend", async (_request, reply, payload) => {
            reply.header("X-App-Version", buildId)
            return payload
        })
    }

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
