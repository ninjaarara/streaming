import test from "node:test"
import assert from "node:assert/strict"
import { createBrowserTmdb } from "./browser-tmdb.js"

test("server-mode SDK sends public requests to the same-origin proxy", async t => {
    let requested = ""
    t.mock.method(globalThis, "fetch", async (input: string | URL) => {
        requested = String(input)
        return Response.json({ id: 550, title: "Test" })
    })
    const tmdb = createBrowserTmdb("", {}, "https://example.test")
    await tmdb.movies.details({ movie_id: 550 })
    const url = new URL(requested)
    assert.equal(url.origin, "https://example.test")
    assert.equal(url.pathname, "/api/v1/tmdb/movie/550")
    assert.equal(url.searchParams.get("api_key"), "server-proxy")
})
