import type { FastifyInstance } from "fastify"
import helmet from "@fastify/helmet"

export async function registerHelmetPlugin(app: FastifyInstance) {
    await app.register(helmet, {
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],

                connectSrc: ["'self'", "https://api.themoviedb.org", "https://image.tmdb.org", ...(app.config.VITE_STANDALONE ? ["*"] : app.config.VITE_LIGHTWEIGHT_API_URL ? [app.config.VITE_LIGHTWEIGHT_API_URL] : [])],

                imgSrc: ["'self'", "data:", "https://image.tmdb.org", "https://i.ytimg.com"],

                scriptSrc: ["'self'", "'unsafe-inline'"],
                scriptSrcElem: ["'self'", "'unsafe-inline'"],

                styleSrc: ["'self'", "'unsafe-inline'"],

                mediaSrc: ["'self'", "https:", "http:", "blob:"],
                fontSrc: ["'self'", "https:", "data:"],

                objectSrc: ["'none'"],

                baseUri: ["'self'"],
                formAction: ["'self'"],

                frameAncestors: ["'self'"],

                frameSrc: ["'self'", "https://www.youtube-nocookie.com"],

                childSrc: ["'self'", "https://www.youtube-nocookie.com"],
            },
        },

        referrerPolicy: {
            policy: "strict-origin-when-cross-origin",
        },

        crossOriginOpenerPolicy: { policy: "same-origin" },
        crossOriginResourcePolicy: { policy: "same-origin" },
    })
}
