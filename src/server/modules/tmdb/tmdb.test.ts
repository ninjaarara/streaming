import test from "node:test"
import assert from "node:assert/strict"
import Fastify from "fastify"
import { createSessionToken } from "../../infra/anti-scrape.js"
import { registerTmdb } from "./tmdb.route.js"

test("TMDB proxy keeps the server key private and restricts routes", async t => {
    const app = Fastify()
    app.decorate("config", { TMDB_API_KEY: "server-test-key", VITE_TMDB_API_KEY: "legacy-key" } as typeof app.config)
    t.after(() => app.close())
    let calls = 0
    t.mock.method(globalThis, "fetch", async (input: URL) => {
        calls++
        assert.equal(input.origin, "https://api.themoviedb.org")
        assert.equal(input.pathname, "/3/movie/550")
        assert.equal(input.searchParams.get("api_key"), "server-test-key")
        return Response.json({ id: 550 })
    })
    registerTmdb(app)
    const headers = { "user-agent": "Mozilla/5.0", "sec-fetch-site": "same-origin", cookie: "cp_sid=" + createSessionToken() }
    const response = await app.inject({ url: "/api/v1/tmdb/movie/550?api_key=untrusted", headers })
    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), { id: 550 })
    assert.equal((await app.inject({ url: "/api/v1/tmdb/movie/550?api_key=another", headers })).statusCode, 200)
    assert.equal(calls, 1)
    assert.equal((await app.inject({ url: "/api/v1/tmdb/account/123", headers })).statusCode, 400)
    assert.equal((await app.inject({ url: "/api/v1/tmdb/movie/550" })).statusCode, 403)
})
