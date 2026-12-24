import type { FastifyInstance } from "fastify"
import helmet from "@fastify/helmet"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

function inlineScriptHashes() {
    if (process.env.NODE_ENV !== "production" || process.argv.includes("--dev")) return ["'unsafe-inline'"]
    const html = readFileSync(resolve(import.meta.dirname, "..", "..", "..", "build", "client", "client", "index.html"), "utf8").replace(/\r\n?/g, "\n")
    return Array.from(html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))
        .filter(([, attributes, body]) => !/\bsrc\s*=/i.test(attributes) && body.length > 0)
        .map(([, , body]) => `'sha256-${createHash("sha256").update(body).digest("base64")}'`)
}

export async function registerHelmetPlugin(app: FastifyInstance) {
    const scripts = ["'self'", ...inlineScriptHashes()]
    await app.register(helmet, {
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],

                connectSrc: ["'self'", "https://api.themoviedb.org", "https://image.tmdb.org", "https://api.theintrodb.org", ...(app.config.VITE_STANDALONE ? ["*"] : app.config.VITE_LIGHTWEIGHT_API_URL ? [app.config.VITE_LIGHTWEIGHT_API_URL] : [])],

                imgSrc: ["'self'", "data:", "https://image.tmdb.org", "https://i.ytimg.com", "https://flagcdn.com"],

                scriptSrc: scripts,
                scriptSrcElem: scripts,

                styleSrc: ["'self'", "'unsafe-inline'"],

                mediaSrc: ["'self'", "https:", "blob:", ...(process.env.NODE_ENV === "production" ? [] : ["http:"])],
                fontSrc: ["'self'", "https:", "data:"],

                objectSrc: ["'none'"],

                baseUri: ["'self'"],
                formAction: ["'self'"],

                frameAncestors: ["'self'"],

                frameSrc: ["'self'", "https://www.youtube-nocookie.com"],

                childSrc: ["'self'", "https://www.youtube-nocookie.com"],
                workerSrc: ["'self'", "blob:"],
            },
        },

        referrerPolicy: {
            policy: "strict-origin-when-cross-origin",
        },

        crossOriginOpenerPolicy: { policy: "same-origin" },
        crossOriginResourcePolicy: { policy: "same-origin" },
    })
}
