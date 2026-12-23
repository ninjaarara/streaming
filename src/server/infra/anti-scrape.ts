import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"
import { sharedCache } from "./shared-cache.js"

const COOKIE_NAME = "cp_sid"
const SESSION_TTL_MS = 12 * 60 * 60 * 1000
const TRAP_TTL_MS = 6 * 60 * 60 * 1000
const TRAP_REDIS_PREFIX = "sura:trap:ip:v1:"
const configuredSecret = process.env.SESSION_SECRET
if (process.env.NODE_ENV === "production" && (!configuredSecret || configuredSecret.length < 32)) {
    throw new Error("SESSION_SECRET must contain at least 32 characters in production")
}
const SESSION_SECRET = configuredSecret || randomBytes(32).toString("hex")

const BLOCKED_UA_RE = /\b(curl|wget|python-requests|python-urllib|httpx|aiohttp|scrapy|go-http-client|java\/|libwww-perl|node-fetch|undici|axios|postmanruntime|insomnia|gptbot|oai-searchbot|chatgpt-user|claudebot|claude-web|anthropic-ai|perplexitybot|ccbot|bytespider|firecrawl|crawl4ai|diffbot|headlesschrome|playwright|puppeteer|selenium|phantomjs)\b/i

// Bounded in-memory mirror of trapped bot IPs for 0ms hot-path checks.
const trappedIps = new Map<string, number>()

export function getClientIp(request: FastifyRequest): string {
    const cfIp = request.headers["cf-connecting-ip"]
    if (typeof cfIp === "string" && cfIp.trim()) return cfIp.trim()
    return request.ip || request.socket.remoteAddress || "unknown"
}

export function markBotTrapped(app: FastifyInstance, ip: string, ttlMs = TRAP_TTL_MS) {
    if (!ip || ip === "unknown") return
    const expiresAt = Date.now() + ttlMs
    if (trappedIps.size >= 4096 && !trappedIps.has(ip)) {
        const oldest = trappedIps.keys().next().value
        if (oldest) trappedIps.delete(oldest)
    }
    trappedIps.set(ip, expiresAt)
    const redis = sharedCache(app)
    if (redis && redis.status === "ready") {
        void redis.set(TRAP_REDIS_PREFIX + ip, "1", "PX", ttlMs).catch(() => undefined)
    }
}

export function isIpTrapped(ip: string, now = Date.now()): boolean {
    const exp = trappedIps.get(ip)
    if (!exp) return false
    if (exp > now) return true
    trappedIps.delete(ip)
    return false
}

export function clearTrappedIps() {
    trappedIps.clear()
}

function uaDigest(ua: string | undefined): string {
    if (!ua) return "0"
    return createHash("sha256").update(ua).digest("base64url").slice(0, 10)
}

function sign(payload: string): string {
    return createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url")
}

export function createSessionToken(now = Date.now(), ua?: string): string {
    const nonce = randomBytes(12).toString("base64url")
    const exp = now + SESSION_TTL_MS
    const u = uaDigest(ua)
    const payload = u === "0" ? `${exp}.${nonce}` : `${exp}.${nonce}.${u}`
    return `${payload}.${sign(payload)}`
}

export function verifySessionToken(token: string | undefined, now = Date.now(), ua?: string): boolean {
    if (!token) return false
    const parts = token.split(".")
    if (parts.length !== 3 && parts.length !== 4) return false

    const expStr = parts[0]
    const nonce = parts[1]
    const boundUa = parts.length === 4 ? parts[2] : undefined
    const sig = parts[parts.length - 1]

    const exp = Number(expStr)
    if (!Number.isFinite(exp) || exp < now || !nonce || !sig) return false
    if (boundUa && ua && boundUa !== uaDigest(ua)) return false

    const payload = boundUa ? `${expStr}.${nonce}.${boundUa}` : `${expStr}.${nonce}`
    const expected = sign(payload)
    const a = Buffer.from(sig)
    const b = Buffer.from(expected)
    if (a.length !== b.length) return false
    return timingSafeEqual(a, b)
}

function getCookie(cookieHeader: string | undefined, name: string): string | undefined {
    if (!cookieHeader) return undefined
    for (const part of cookieHeader.split(";")) {
        const idx = part.indexOf("=")
        if (idx === -1) continue
        if (part.slice(0, idx).trim() === name) {
            return part.slice(idx + 1).trim()
        }
    }
    return undefined
}

export function ensureSessionCookie(request: FastifyRequest, reply: FastifyReply) {
    const ua = String(request.headers["user-agent"] || "")
    const existing = getCookie(request.headers.cookie, COOKIE_NAME)
    if (verifySessionToken(existing, Date.now(), ua)) return

    const token = createSessionToken(Date.now(), ua)
    const isHttps = request.protocol === "https" || request.headers["x-forwarded-proto"] === "https"
    const attrs = [
        `${COOKIE_NAME}=${token}`,
        "Path=/",
        "HttpOnly",
        "SameSite=Strict",
        `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
        ...(isHttps ? ["Secure"] : []),
    ]
    reply.header("Set-Cookie", attrs.join("; "))
}

function sameHost(urlHeader: string | undefined, hostHeader: string | undefined): boolean {
    if (!urlHeader || !hostHeader) return false
    try {
        const parsed = new URL(urlHeader)
        return parsed.host.toLowerCase() === hostHeader.toLowerCase()
    } catch {
        return false
    }
}

export function verifyBrowserRequest(request: FastifyRequest): { ok: true } | { ok: false; reason: string } {
    const ip = getClientIp(request)
    if (isIpTrapped(ip)) {
        return { ok: false, reason: "Automated crawler trapped" }
    }

    const ua = String(request.headers["user-agent"] || "")
    if (!ua || BLOCKED_UA_RE.test(ua)) {
        return { ok: false, reason: "Automated client blocked" }
    }

    const secFetchSite = String(request.headers["sec-fetch-site"] || "").toLowerCase()
    if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "same-site") {
        return { ok: false, reason: "Cross-site request blocked" }
    }

    const host = request.headers.host
    const origin = request.headers.origin
    const referer = request.headers.referer

    if (origin && !sameHost(origin, host)) {
        return { ok: false, reason: "Invalid origin" }
    }

    if (referer && !sameHost(referer, host)) {
        return { ok: false, reason: "Invalid referer" }
    }

    if (!secFetchSite && !origin && !referer) {
        return { ok: false, reason: "Missing browser origin headers" }
    }

    const token = getCookie(request.headers.cookie, COOKIE_NAME)
    if (!verifySessionToken(token, Date.now(), ua)) {
        return { ok: false, reason: "Missing or expired session" }
    }

    return { ok: true }
}
