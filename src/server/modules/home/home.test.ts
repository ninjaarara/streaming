import assert from "node:assert/strict"
import test from "node:test"
import Fastify from "fastify"
import { registerRateLimitPlugin } from "../../plugins/rateLimit.js"
import { registerHome } from "./home.route.js"
import { CatalogCache } from "../../infra/catalog-cache.js"
import { sharedCache } from "../../infra/shared-cache.js"
import { once } from "node:events"

test("two replicas share a cold catalog and a quota, then keep local limits offline", { skip: !process.env.TEST_REDIS_URL, timeout: 15000 }, async t => {
    const previous = process.env.REDIS_URL
    process.env.REDIS_URL = process.env.TEST_REDIS_URL!
    const apps = [Fastify(), Fastify()]
    t.after(async () => {
        await Promise.all(apps.map(app => app.close()))
        if (previous === undefined) delete process.env.REDIS_URL
        else process.env.REDIS_URL = previous
    })
    const key = "test-" + crypto.randomUUID()
    const clients = apps.map(app => sharedCache(app)!)
    await Promise.all(clients.map(client => once(client, "ready")))
    const caches = clients.map(client => new CatalogCache<number>(4, 5000, 2, client))
    let loads = 0
    const values = await Promise.all(caches.map(cache => cache.get(key, async () => ++loads)))
    assert.deepEqual(values, [1, 1])
    for (const app of apps) {
        await registerRateLimitPlugin(app)
        app.get("/" + key, { config: { rateLimit: { max: 2, timeWindow: 10000 } } }, async () => "ok")
    }
    const visit = async (i: number) => (await apps[i].inject("/" + key)).statusCode
    assert.equal(await visit(0), 200)
    assert.equal(await visit(1), 200)
    assert.equal(await visit(0), 429)
    clients.forEach(c => c.disconnect())
    assert.equal(await caches[0].get("offline", async () => 7), 7)
    assert.equal(await visit(1), 200)
    assert.equal(await visit(1), 200)
    assert.equal(await visit(1), 429)
})

test("a burst shares upstream calls, local tunnel users have separate limits and regions stay isolated", async t => {
    const previous = process.env.LOCAL_CLOUDFLARE_TUNNEL
    process.env.LOCAL_CLOUDFLARE_TUNNEL = "true"
    const app = Fastify()
    t.after(async () => {
        if (previous === undefined) delete process.env.LOCAL_CLOUDFLARE_TUNNEL
        else process.env.LOCAL_CLOUDFLARE_TUNNEL = previous
        await app.close()
    })
    app.decorate("config", { VITE_TMDB_API_KEY: "mock" } as typeof app.config)
    await registerRateLimitPlugin(app)
    registerHome(app)
    let calls = 0
    t.mock.method(globalThis, "fetch", async (url: URL) => {
        calls++
        await new Promise(resolve => setTimeout(resolve, 5))
        if (url.pathname.endsWith("release_dates")) {
            return Response.json({ results: [
                { iso_3166_1: "ID", release_dates: [{ type: 3, release_date: "2027-02-01" }] },
                { iso_3166_1: "US", release_dates: [{ type: 3, release_date: "2026-12-01" }, { type: 4, release_date: "2026-11-01" }] },
            ] })
        }
        return Response.json({ total_pages: 1, results: [{ id: 123, poster_path: "/test.jpg" }] })
    })
    function visit(ip: string, section = "main", region = "global", remoteAddress = "127.0.0.1") {
        return app.inject({ url: "/api/v1/home", remoteAddress, query: { section, region, language: "id" }, headers: { "cf-connecting-ip": ip } })
    }
    const burst = Number(process.env.TEST_HOME_BURST ?? 100)
    const responses = await Promise.all(Array.from({ length: burst }, (_, i) => visit("10.0." + Math.floor(i / 250) + "." + (i % 250 + 1))))
    assert.ok(responses.every(r => r.statusCode === 200))
    assert.equal(calls, 12)
    assert.equal(responses[0].json().movies.results[0].poster_path, "https://image.tmdb.org/t/p/original/test.jpg")
    assert.deepEqual((await visit("192.0.2.1", "upcoming")).json().dates[123], ["2026-12-01", "2027-02-01"])
    assert.deepEqual((await visit("192.0.2.1", "now", "ID")).json().dates[123], ["2027-02-01"])
    assert.equal(calls, 15)
    assert.equal((await visit("192.0.2.1", "invalid")).statusCode, 400)
    for (let i = 1; i <= 60; i++) {
        assert.equal((await visit("192.0.2." + i, "main", "global", "203.0.113.1")).statusCode, 200)
    }
    assert.equal((await visit("192.0.2.99", "main", "global", "203.0.113.1")).statusCode, 429)
})

test("expired values remain available while a single background refresh runs", async t => {
    t.mock.timers.enable({ apis: ["Date"], now: 1000 })
    const cache = new CatalogCache<number>(2, 100, 1)
    let calls = 0
    const load = async () => ++calls
    assert.equal(await cache.get("en", load), 1)
    t.mock.timers.tick(101)
    assert.deepEqual(await Promise.all([cache.get("en", load), cache.get("en", load)]), [1, 1])
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(await cache.get("en", load), 2)
    assert.equal(calls, 2)
})
