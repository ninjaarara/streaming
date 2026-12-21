/**
 * Environment configuration plugin
 * Validates and loads environment variables
 */
import type { FastifyInstance } from "fastify"
import env from "@fastify/env"

const schema = {
    type: "object",
    properties: {
        PORT: {
            type: "number",
            default: 5173,
        },
        HOST: {
            type: "string",
            default: "localhost",
        },
        VITE_TMDB_API_KEY: {
            type: "string",
            default: "",
        },
        TMDB_API_KEY: {
            type: "string",
            default: "",
        },
        MDBLIST_API_KEY: {
            type: "string",
            default: "",
        },
        VITE_LIGHTWEIGHT_API_URL: {
            type: "string",
        },
        VITE_STANDALONE: {
            type: "boolean",
            default: true,
        },
        ALLOWED_HOSTS: {
            type: "string",
            separator: ",",
        },
        TRUST_PROXY: {
            type: "boolean",
            default: false,
        },
    },
}

export async function registerConfigPlugin(app: FastifyInstance) {
    const options = {
        confKey: "config",
        schema: schema,
        dotenv: {
            quiet: true,
        },
    }

    await app.register(env, options)
}
