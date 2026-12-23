import test from "node:test"
import assert from "node:assert/strict"
import Fastify from "fastify"
import { clearTrappedIps, createSessionToken, verifyBrowserRequest } from "../../infra/anti-scrape.js"
import { registerLabyrinthRoutes } from "./labyrinth.route.js"

test("AI labyrinth serves infinite synthetic pages and traps the crawler IP from protected APIs", async (t) => {
    clearTrappedIps()
    t.after(() => clearTrappedIps())

    const app = Fastify()
    t.after(() => app.close())

    registerLabyrinthRoutes(app, { tarpitMs: 0 })
    app.get("/api/protected", async (request, reply) => {
        const check = verifyBrowserRequest(request)
        if (!check.ok) return reply.code(403).send({ error: check.reason })
        return { ok: true }
    })

    const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36"
    const cookie = `cp_sid=${createSessionToken(Date.now(), ua)}`

    // Normal browser passes before touching the honeypot
    const okRes = await app.inject({
        url: "/api/protected",
        remoteAddress: "198.51.100.10",
        headers: { "user-agent": ua, "sec-fetch-site": "same-origin", cookie },
    })
    assert.equal(okRes.statusCode, 200)

    // AI crawler follows the hidden honeypot link -> gets trapped in synthetic labyrinth
    const trapRes = await app.inject({
        url: "/catalog-archive/index-001",
        remoteAddress: "198.51.100.10",
        headers: { "user-agent": ua },
    })
    assert.equal(trapRes.statusCode, 200)
    assert.match(trapRes.body, /\/catalog-archive\/[a-f0-9]{12}/)
    assert.equal(trapRes.headers["x-robots-tag"], "noindex, nofollow, noarchive")

    // Same IP is now immediately rejected on protected endpoints
    const blockedRes = await app.inject({
        url: "/api/protected",
        remoteAddress: "198.51.100.10",
        headers: { "user-agent": ua, "sec-fetch-site": "same-origin", cookie },
    })
    assert.equal(blockedRes.statusCode, 403)
    assert.equal(blockedRes.json().error, "Automated crawler trapped")
})

test("blocks AI bot user-agents and rejects stolen cookies reused with a different UA", async (t) => {
    clearTrappedIps()
    const app = Fastify()
    t.after(() => app.close())

    app.get("/api/protected", async (request, reply) => {
        const check = verifyBrowserRequest(request)
        if (!check.ok) return reply.code(403).send({ error: check.reason })
        return { ok: true }
    })

    const realUa = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0"
    const stolenCookie = `cp_sid=${createSessionToken(Date.now(), realUa)}`

    // AI bot UA blocked
    const gptRes = await app.inject({
        url: "/api/protected",
        headers: { "user-agent": "Mozilla/5.0 compatible; GPTBot/1.2", "sec-fetch-site": "same-origin", cookie: stolenCookie },
    })
    assert.equal(gptRes.statusCode, 403)

    // Stolen cookie replayed with a different browser UA rejected
    const replayRes = await app.inject({
        url: "/api/protected",
        headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X) Firefox/126.0", "sec-fetch-site": "same-origin", cookie: stolenCookie },
    })
    assert.equal(replayRes.statusCode, 403)
})
