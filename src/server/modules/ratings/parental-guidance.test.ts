import { strict as assert } from "node:assert"
import { test } from "node:test"
import { parseGuidance } from "./parental-guidance.service.js"

const html = `<h1><span>Parents' Guide to </span><span>Example: Movie</span></h1><div>Movie 2026 PG-13</div><li><h3>Parents Need to Know</h3><div><p>Parents should know that <em>this film</em> contains action &amp; peril.</p></div></li>`
test("matches title and year before extracting guidance", () => {
    assert.equal(parseGuidance(html, "Example: Movie", "2026"), "Parents should know that this film contains action & peril.")
    assert.equal(parseGuidance(html, "Different Movie", "2026"), null)
    assert.equal(parseGuidance(html, "Example: Movie", "2025"), null)
})
test("returns full paragraph and handles missing section", () => {
    const long = html.replace("Parents should know that <em>this film</em> contains action &amp; peril.", Array(40).fill("word").join(" "))
    assert.equal(parseGuidance(long, "Example: Movie", "2026")?.split(/\s+/).length, 40)
    assert.equal(parseGuidance(html.replace("Parents Need to Know", "Another section"), "Example: Movie", "2026"), null)
})

test("avoids repeating the heading and removes spaces before punctuation", () => {
    const repeated = html.replace("Parents should know that <em>this film</em> contains action &amp; peril.", "Parents need to know that <em>Example</em> is an action movie .")
    assert.equal(parseGuidance(repeated, "Example: Movie", "2026"), "Example is an action movie.")
})
