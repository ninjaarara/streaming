import assert from "node:assert/strict"
import test from "node:test"
import { applySegments } from "./subtitle-segments"

const cues = [0, 99, 199, 299, 400].map(start => ({ start, end: start + 2, text: "sample" }))
test("interpolates segment shifts once in subtitle time without mutating input", () => {
    const mapped = applySegments(cues, [[100, 1], [302, 3]])!
    assert.deepEqual(mapped.map(c => c.start), [1, 100, 201, 302, 403])
    assert.equal(cues[0].start, 0)
    assert.ok(mapped.every(c => c.end > c.start))
})
test("rejects excessive or reversed timing and drops expired cues", () => {
    assert.equal(applySegments(cues, [[10, 0], [12, 3]]), undefined)
    assert.equal(applySegments(cues, [[10, 0], [100, 10]]), undefined)
    assert.equal(applySegments(cues, [[10, -3], [100, -1]])?.length, 4)
})
