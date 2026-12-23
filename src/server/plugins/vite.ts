/**
 * Vite plugin configuration for serving the client
 */
import type { FastifyInstance } from "fastify"
import fastifyVite from "@fastify/vite"
import { resolve } from "node:path"

const isDev = process.argv.includes("--dev")

export async function registerVitePlugin(app: FastifyInstance) {
    await app.register(fastifyVite, {
        root: resolve(import.meta.dirname, "..", "..", ".."),
        distDir: resolve(import.meta.dirname, "..", "..", "..", "build", "client", "client"),
        dev: isDev,
        spa: true,
        fastifyStaticOptions: {
            preCompressed: true,
            setHeaders(reply, path) {
                if (/[\\/]assets[\\/][^\\/]+-[\w-]{8}\.(js|css|woff2)(\.(br|gz))?$/.test(path)) {
                    reply.header("Cache-Control", "public, max-age=31536000, immutable")
                } else if (/[\\/](flags|images|seasonal|locales)[\\/]/.test(path)) {
                    reply.header("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800")
                }
            },
        },
    })

    await app.vite.ready()
}
