import assert from "node:assert/strict"
import test from "node:test"
import { CatalogCache } from "./catalog-cache.js"
import { readCatalogJson } from "./catalog-json.js"
import { sharedWork, WorkBusy } from "./shared-work.js"

test("duplicate work shares one slot and failures release it", async () => {
    const run = sharedWork<number>(1)
    const first = run("a", async () => 1)
    assert.equal(run("a", async () => 2), first)
    await assert.rejects(run("b", async () => 3), WorkBusy)
    assert.equal(await first, 1)
    await assert.rejects(run("b", async () => { throw new Error("offline") }))
    assert.equal(await run("b", async () => 4), 4)
})

test("failed refresh backs off without extending the hard expiry", async t => {
    t.mock.timers.enable({ apis: ["Date"], now: 1000 })
    const cache = new CatalogCache<number>(1, 100, 1)
    await cache.get("a", async () => 1)
    let calls = 0
    const fail = async () => { calls++; throw new Error("offline") }
    t.mock.timers.tick(101)
    assert.equal(await cache.get("a", fail), 1)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(await cache.get("a", fail), 1)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(calls, 1)
    t.mock.timers.tick(300)
    await assert.rejects(cache.get("a", fail), /offline/)
})

test("oversized catalog data is rejected even without content-length", async () => {
    const body = JSON.stringify("x".repeat(2 * 1024 * 1024))
    await assert.rejects(readCatalogJson(new Response(body)), /Invalid upstream body/)
})
