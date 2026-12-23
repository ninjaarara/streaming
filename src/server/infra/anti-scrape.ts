import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import type { FastifyReply, FastifyRequest } from "fastify"

const COOKIE_NAME = "cp_sid"
const SESSION_TTL_MS = 12 * 60 * 60 * 1000
const configuredSecret = process.env.SESSION_SECRET
if (process.env.NODE_ENV === "production" && (!configuredSecret || configuredSecret.length < 32)) {
    throw new Error("SESSION_SECRET must contain at least 32 characters in production")
}
const SESSION_SECRET = configuredSecret || randomBytes(32).toString("hex")

const BLOCKED_UA_RE = /\b(curl|wget|python-requests|python-urllib|httpx|aiohttp|scrapy|go-http-client|java\/|libwww-perl|node-fetch|undici|axios|postmanruntime|insomnia)\b/i

function sign(payload: string): string {
    return createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url")
}

export function createSessionToken(now = Date.now()): string {
    const nonce = randomBytes(12).toString("base64url")
    const exp = now + SESSION_TTL_MS
    const payload = `${exp}.${nonce}`
    return `${payload}.${sign(payload)}`
}

export function verifySessionToken(token: string | undefined, now = Date.now()): boolean {
    if (!token) return false
    const parts = token.split(".")
    if (parts.length !== 3) return false
    const [expStr, nonce, sig] = parts
    const exp = Number(expStr)
    if (!Number.isFinite(exp) || exp < now || !nonce || !sig) return false
    const expected = sign(`${expStr}.${nonce}`)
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
    const existing = getCookie(request.headers.cookie, COOKIE_NAME)
    if (verifySessionToken(existing)) return

    const token = createSessionToken()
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
    if (!verifySessionToken(token)) {
        return { ok: false, reason: "Missing or expired session" }
    }

    return { ok: true }
}
