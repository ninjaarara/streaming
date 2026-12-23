/**
 * Compression plugin configuration
 * Tuned for low server CPU overhead: skip tiny payloads (<1KB) and use fast Brotli quality 4.
 */
import { constants as zlibConstants } from "node:zlib"
import type { FastifyInstance } from "fastify"
import compress from "@fastify/compress"

export async function registerCompressionPlugin(app: FastifyInstance) {
    await app.register(compress, {
        global: true,
        threshold: 1024,
        brotliOptions: {
            params: {
                [zlibConstants.BROTLI_PARAM_QUALITY]: 4,
            },
        },
        zlibOptions: {
            level: 6,
        },
    })
}
