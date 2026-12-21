import { test } from "node:test"
import assert from "node:assert/strict"
import { getActiveSeasonalPick as pick } from "./seasonal-picks"

test("holiday themes switch at local midnight and show the incoming year", () => {
    assert.equal(pick(new Date(2026, 11, 1))?.id, "christmas")
    assert.equal(pick(new Date(2026, 11, 26, 23, 59))?.id, "christmas")
    assert.equal(pick(new Date(2026, 11, 27))?.id, "new-year")
    assert.equal(pick(new Date(2026, 11, 27))?.year, 2027)
    assert.equal(pick(new Date(2027, 0, 5))?.year, 2027)
    assert.notEqual(pick(new Date(2027, 0, 6))?.id, "new-year")
    assert.equal(pick(new Date(2027, 11, 31))?.year, 2028)
    assert.equal(pick(new Date(2026, 5, 15)), null)
})
