import { strict as assert } from "node:assert"
import { test } from "node:test"
import { firstUpcomingTheatricalDate, isNotYetReleased } from "./cinema-release"

test("upcoming excludes a film already released in another country", () => {
    assert.equal(firstUpcomingTheatricalDate(["2027-02-01", "2026-12-01"], "2026-12-20"), undefined)
})

test("release availability uses the calendar date and handles missing dates", () => {
    assert.equal(isNotYetReleased("2026-12-21", "2026-12-20"), true)
    assert.equal(isNotYetReleased("2026-12-20", "2026-12-20"), false)
    assert.equal(isNotYetReleased("", "2026-12-20"), false)
    assert.equal(isNotYetReleased(undefined, "2026-12-20"), false)
})

test("upcoming uses the earliest future theatrical release", () => {
    assert.equal(firstUpcomingTheatricalDate(["2027-02-01", "2027-01-01"], "2026-12-20"), "2027-01-01")
    assert.equal(firstUpcomingTheatricalDate(["2026-12-20"], "2026-12-20"), undefined)
    assert.equal(firstUpcomingTheatricalDate([], "2026-12-20"), undefined)
})
