import assert from "node:assert/strict"
import test from "node:test"
import { EventEmitter } from "node:events"
import type { IncomingMessage } from "node:http"
import { segmentKey, VodCache } from "./vod-cache.js"

const path = "/media?token=v1.test_A-1"
test("simultaneous requests share only one wait and an old release cannot cancel a new transfer", async () => {
    const cache = new VodCache()
    const first = cache.join(path)!
    const other = cache.join(path)!
    assert.ok(other.wait)
    first.release!()
    await other.wait
    const next = cache.join(path)!
    assert.ok(next.release)
    first.release!()
    assert.ok(cache.join(path)?.wait)
    next.release()
})

function segment(extra = {}) {
    return Object.assign(new EventEmitter(), {
        headers: { "x-sura-vod": "1", "content-type": "video/mp2t", "content-length": "4", ...extra },
        statusCode: 200,
        complete: true,
    }) as IncomingMessage
}

test("only exact token GET requests without range or conditions qualify", () => {
    assert.equal(segmentKey("GET", path, {}), path)
    for (const method of ["POST", "HEAD"]) assert.equal(segmentKey(method, path, {}), undefined)
    for (const suffix of ["&token=b", "&foo", "%20"]) assert.equal(segmentKey("GET", path + suffix, {}), undefined)
    for (const name of ["range", "if-range", "if-none-match", "cache-control", "if-modified-since"]) {
        assert.equal(segmentKey("GET", path, { [name]: "value" }), undefined)
    }
})

test("complete bytes only, scoped to token, with bounded eviction and expiry", () => {
    const cache = new VodCache(4)
    const source = segment()
    cache.capture(path, source, performance.now())
    source.emit("data", Buffer.from([0, 1]))
    assert.equal(cache.get(path), undefined)
    source.emit("data", Buffer.from([2, 3]))
    source.emit("close")
    assert.deepEqual(cache.get(path)?.body, Buffer.from([0, 1, 2, 3]))
    assert.equal(cache.get(path)?.headers["x-sura-vod"], undefined)
    assert.equal(cache.get(path + "b"), undefined)
    const next = segment()
    cache.capture(path + "b", next, performance.now())
    next.emit("data", Buffer.alloc(4))
    next.emit("close")
    assert.equal(cache.get(path), undefined)
    cache.get(path + "b")!.expires = performance.now()
    assert.equal(cache.get(path + "b"), undefined)
})

test("partial responses, missing opt-in and sensitive headers never enter cache", () => {
    for (const source of [segment({ "x-sura-vod": undefined }), segment({ "set-cookie": ["private"] }),
        segment({ "content-range": "bytes 0-3/10" }), segment({ "content-type": "application/vnd.apple.mpegurl" }),
        Object.assign(segment(), { statusCode: 206 }), Object.assign(segment(), { complete: false })]) {
        const cache = new VodCache()
        cache.capture(path, source, performance.now())
        source.emit("data", Buffer.alloc(4))
        source.emit("close")
        assert.equal(cache.get(path), undefined)
    }
})
