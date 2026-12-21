import { createDecipheriv, createHash } from "node:crypto"
import type { FastifyInstance } from "fastify"
import { verifyBrowserRequest } from "../services/anti-scrape.js"
import { sharedCache } from "../services/shared-cache.js"

const prefix = "sura:subs:v2:"
const digest = (s: string) => createHash("sha256").update(s).digest("hex")

// Bind work to a current Rust capability. Randomized tokens for the same media
// share a key, but different URLs, headers or encodings never share results.
export function mediaIdentity(path: string, subtitle: boolean, secret: string) {
    if (typeof path !== "string" || path.length > 12030 || !/^\/media\?token=v1\.[\w-]+$/.test(path)) throw Error()
    const bytes = Buffer.from(path.slice("/media?token=v1.".length), "base64url")
    const key = createHash("sha256").update("lightweight-api/media/v1:" + secret).digest()
    const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12))
    cipher.setAAD(Buffer.from("media-v1"))
    cipher.setAuthTag(bytes.subarray(-16))
    const payload = JSON.parse(Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString())
    if (payload.vod || !Number.isSafeInteger(payload.expires) || payload.expires <= Date.now()/1000 ||
        Boolean(payload.subtitle_encoding) !== subtitle || typeof payload.url !== "string") throw Error()
    return digest(JSON.stringify([payload.url, payload.headers, payload.subtitle_encoding]))
}

export function registerSubtitleJobs(app: FastifyInstance) {
    const redis = sharedCache(app)
    const secret = process.env.MEDIA_SIGN_KEY
    app.post<{ Body: { video: string; track?: string; target: string } }>("/api/v1/subtitle-jobs", {
        bodyLimit: 30000, config: { rateLimit: { max: 45, timeWindow: "1 minute" } },
    }, async (request, reply) => {
        reply.header("Cache-Control", "private, no-store")
        if (!verifyBrowserRequest(request).ok) return reply.code(403).send({})
        if (!secret || !redis || redis.status !== "ready") return reply.code(503).send({})
        const { video, track, target } = request.body ?? {}
        try {
            const capabilities = await redis.get(prefix + "online")
            if (!capabilities) return reply.code(503).send({})
            if (target === "capabilities") return { transcription: capabilities === "whisper" }
            if (target !== "audio" && target !== "transcribe") return reply.code(400).send({})
            if (target === "transcribe" && capabilities !== "whisper") return reply.code(503).send({})
            let key: string, source: string
            try {
                source = mediaIdentity(video, false, secret)
                const master = track ? mediaIdentity(track, true, secret) : ""
                if (target === "transcribe" && track) throw Error()
                if (!master && target === "audio") throw Error()
                key = prefix + digest(JSON.stringify([source, master, target === "audio" ? "segments-v1" : "original-audio"]))
            } catch { return reply.code(400).send({}) }
            const result = await redis.get(key)
            if (result) return JSON.parse(result)
            const queued = await redis.eval(`
                if redis.call('EXISTS',KEYS[1])==1 then return 1 end
                if redis.call('LLEN',KEYS[2])>=16 then return 0 end
                redis.call('SET', KEYS[1], ARGV[1], 'EX', 1800)
                redis.call('RPUSH',KEYS[2],KEYS[1])
                return 1`, 2, key + ":job", prefix + "queue", JSON.stringify({ video, track, target, source }))
            return reply.code(queued ? 202 : 503).send({ pending: !!queued })
        } catch { return reply.code(503).send({}) }
    })
}
