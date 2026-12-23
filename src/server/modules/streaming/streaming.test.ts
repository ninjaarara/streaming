import test from "node:test"
import assert from "node:assert/strict"
import { parseUpstreamNodes, UpstreamPool } from "./streaming.route.js"

test("UpstreamPool round-robins across healthy Rust proxy nodes and skips cooled-down nodes", () => {
    const nodes = parseUpstreamNodes("http://127.0.0.1:8081, http://127.0.0.1:8082, http://127.0.0.1:8083")
    assert.equal(nodes.length, 3)

    const pool = new UpstreamPool(nodes, 10_000)
    const t0 = 100_000

    assert.equal(pool.pick(t0).port, "8081")
    assert.equal(pool.pick(t0).port, "8082")
    assert.equal(pool.pick(t0).port, "8083")

    // Mark node 8082 unhealthy — subsequent picks should skip it during cooldown
    pool.markUnhealthy(nodes[1]!, t0)
    assert.equal(pool.pick(t0 + 1000).port, "8081")
    assert.equal(pool.pick(t0 + 1000).port, "8083")
    assert.equal(pool.pick(t0 + 1000).port, "8081")

    // After cooldown expires, 8082 re-enters rotation automatically
    const afterCooldown = [pool.pick(t0 + 11_000).port, pool.pick(t0 + 11_000).port, pool.pick(t0 + 11_000).port]
    assert.ok(afterCooldown.includes("8082"))
})
