import { strict as assert } from "node:assert"
import { test } from "node:test"
import { parseDatasetRating, parseImdb, parseRottenTomatoes } from "./ratings.service.js"

test("accepts a dataset rating only for the requested IMDb ID", () => {
    const json = '[{"imdbId":"tt21357150","rating":6.9},{"imdbId":"tt0000000","rating":null}]'
    assert.equal(parseDatasetRating(json, "tt21357150"), 6.9)
    assert.equal(parseDatasetRating(json, "tt0000000"), undefined)
    assert.equal(parseDatasetRating(json, "tt9999999"), undefined)
})

test("extracts IMDb rating and ignores absent or invalid scores", () => {
    assert.equal(parseImdb('<script type="application/ld+json">{"aggregateRating":{"ratingValue":"7.2"}}</script>'), 7.2)
    assert.equal(parseImdb('<script type="application/ld+json">{"aggregateRating":{"ratingValue":"15"}}</script>'), undefined)
    assert.equal(parseImdb('<script type="application/ld+json">{}</script>'), undefined)
})

test("matches Rotten Tomatoes title and year and reads only the main scorecard", () => {
    const html = `<script type="application/ld+json">{"name":"Avengers: Doomsday","dateCreated":"2026-12-18"}</script>
      <media-scorecard><rt-text slot="critics-score">40%</rt-text><rt-text slot="audience-score">83%</rt-text></media-scorecard>
      <rt-text slot="critics-score">99%</rt-text>`
    assert.deepEqual(parseRottenTomatoes(html, ["Avengers: Doomsday"], "2026"), [{ source: "tomatoes", value: 40 }, { source: "popcorn", value: 83 }])
    assert.deepEqual(parseRottenTomatoes(html, ["Another movie"], "2026"), [])
    assert.deepEqual(parseRottenTomatoes(html, ["Avengers: Doomsday"], "1999"), [])
})
