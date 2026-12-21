import assert from "node:assert/strict"
import test from "node:test"
import { alignTiming, matchTracks, type Track } from "./subtitle-alignment"
import { orderOriginals, probeOrder } from "./subtitle-selection"

function make(scale = 1, offset = 0, count = 100): Track {
    const cues = Array.from({ length: count }, (_, i) => {
        const start = 15 + i * 60 + i % 7
        return { start: (start - offset) / scale, end: (start + 3 - offset) / scale, text: String(i) }
    })
    return { cues, end: cues[cues.length - 1].end }
}
const items = ["en", "id"].map(language => ({ url: language, language, label: language, format: "vtt" as const }))
const ref = make()
test("all synced languages survive the old 20-file cutoff and long credits", () => {
    const languages = "id en ar bn da de es fr it ja ko vi ms nl pt ro ru zh th tr km fil fa uk el he".split(" ")
    const input = languages.map(language => ({ ...items[0], language, label: language, url: language }))
    input[11].label = "Vietnamese - Duration: 02:29:02"
    const queue = probeOrder([...input, input[0]], 8942)
    assert.equal(queue.length, languages.length)
    assert.equal(queue[0].language, "vi")
    const tracks = new Map(input.map(item => [item.url, make(1, item.language === "vi" ? 0 : 4)]))
    const result = matchTracks(queue, tracks, ref.end + 270)
    assert.equal(result.ends.size, languages.length)
    assert.equal(result.corrections.size, languages.length - 1)
    assert.equal(result.aligned.size, languages.length)
})

test("a declared runtime can identify a single credible source with long credits", () => {
    const track = { ...items[0], label: "English - Running Time: 02:29:02" }
    const timestamps = new Map([[track.url, { ...ref, end: 8669 }]])
    assert.equal(matchTracks([track], timestamps, 8942.08).ends.size, 1)
    assert.equal(matchTracks([track], timestamps, 8900).ends.size, 0)
})
test("corrects shorter translations using offset and gradual drift", () => {
    for (const [scale, offset] of [[1, 5], [1.04, 0], [1.02, 3]]) {
        const shorter = make(scale, offset)
        const result = matchTracks(items, new Map([["en", ref], ["id", shorter]]), ref.end + 8)
        const timing = result.corrections.get("id")!
        assert.ok(Math.abs(timing.scale - scale) < 0.00001)
        assert.ok(Math.abs(timing.offset - offset) < 0.00001)
        assert.ok(Math.abs(result.ends.get("id")! - ref.end) < 0.001)
        assert.equal(result.corrections.has("en"), false)
    }
})
test("does not stretch already synchronized lines when a closing line is missing", () => {
    assert.deepEqual(alignTiming(make(1, 0, 99), ref), { scale: 1, offset: 0 })
})
test("inconsistent edits and sparse subtitles cannot trigger an automatic correction", () => {
    const edited = make(1.02, 3)
    for (const cue of edited.cues.slice(35, 65)) cue.start += 6
    assert.equal(alignTiming(edited, ref), undefined)
    assert.equal(alignTiming(make(1, 3, 10), ref), undefined)
    assert.equal(matchTracks(items, new Map([["en", ref], ["id", edited]]), ref.end).ends.has("id"), false)
})
test("two languages with consistent timings can corroborate a long credit roll", () => {
    const tracks = new Map([["en", ref], ["id", make(1, 4)]])
    assert.equal(matchTracks(items, tracks, ref.end + 135).ends.size, 2)
    assert.equal(matchTracks(items, tracks, ref.end - 500).ends.size, 0)
})

test("originals keep unprobed releases below aligned and duration-only tracks", () => {
    const unknown = { ...items[1], url: "alternate" }
    const sorted = orderOriginals([unknown, ...items], new Map([["en", ref.end], ["id", ref.end]]), new Set(["en"]), ref.end)
    assert.deepEqual(sorted.map(s => s.url), ["en", "id", "alternate"])
})

test("manual selection corrects frame rate only with matching dialogue", () => {
    const list = [items[0], { ...items[1], match: "fps_mismatch" as const }]
    const tracks = new Map([["en", ref], ["id", make(1.04, 0)]])
    assert.equal(matchTracks(list, tracks, ref.end).ends.has("id"), false)
    const timing = matchTracks(list, tracks, ref.end, "id").corrections.get("id")
    assert.ok(timing && Math.abs(timing.scale - 1.04) < 0.00001)
    tracks.set("id", make(1, 0, 40))
    assert.equal(matchTracks(list, tracks, ref.end, "id").aligned.has("id"), false)
})
