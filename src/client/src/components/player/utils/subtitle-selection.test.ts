import { strict as assert } from "node:assert"
import { test } from "node:test"
import { chooseByDuration, chooseSubtitle, subtitlesForSource } from "./subtitle-selection"
import { mapPlaybackResponse } from "../mappers/playback.mapper"
import type { NormalizedSource, NormalizedSubtitle } from "../types/source.types"

const sub = (url: string, match: NormalizedSubtitle["match"], label = "Indonesian"): NormalizedSubtitle => ({ url, label, language: "id", format: "vtt", match })
const source = (url: string, subtitles: NormalizedSubtitle[]): NormalizedSource => ({ url, type: "hls", quality: "720p", provider: { id: "test", name: "Test" }, audioTracks: [], subtitles })

test("selects the best release match for each video source", () => {
    const a = source("/a", [sub("/b-sub", "unknown"), sub("/a-sub", "release_match")])
    const b = source("/b", [sub("/a-sub", "unknown"), sub("/b-sub", "release_match")])
    assert.equal(chooseSubtitle(a, [])?.url, "/a-sub")
    assert.equal(chooseSubtitle(b, [])?.url, "/b-sub")
    assert.equal(subtitlesForSource(b, [sub("/fallback", "unknown")])[0].url, "/a-sub")
    assert.deepEqual(subtitlesForSource(source("/empty", []), [sub("/fallback", "unknown")]), [])
})

test("does not automatically choose trailers or known FPS mismatches", () => {
    const subtitles = [sub("/trailer", "release_match", "Indonesian trailer"), sub("/wrong-fps", "fps_mismatch"), sub("/unknown", "unknown")]
    assert.equal(chooseSubtitle(source("/a", subtitles), [])?.url, "/unknown")
    assert.equal(chooseSubtitle(source("/a", subtitles.slice(0, 2)), []), undefined)
})

test("initial selection uses subtitles of the chosen source", () => {
    const a = source("/a", [sub("/a-sub", "release_match")])
    const b = source("/b", [sub("/b-sub", "release_match")])
    const playback = mapPlaybackResponse({ sources: [a, b], subtitles: [sub("/other", "unknown")] })
    assert.equal(playback.selectedSource?.url, "/a")
    assert.equal(playback.selectedSubtitle?.url, "/a-sub")
})

test("duration matching ranks near-final Indonesian cues and ignores trailers and FPS mismatches", () => {
    const items = [sub("/v3", "unknown"), sub("/v4", "unknown"), sub("/trailer", "release_match", "Indonesian trailer"), sub("/wrong", "fps_mismatch")]
    const ends = new Map([["/v3", 8473], ["/v4", 8495], ["/trailer", 8499], ["/wrong", 8499]])
    assert.equal(chooseByDuration(items, ends, 8499, "id")?.url, "/v4")
    assert.equal(chooseByDuration(items, ends, 5000, "id"), undefined)
    assert.equal(chooseByDuration(items, ends, Infinity, "id"), undefined)
})

test("release match remains preferred over a closer unknown duration", () => {
    const items = [sub("/release", "release_match"), sub("/unknown", "unknown")]
    assert.equal(chooseByDuration(items, new Map([["/release", 8420], ["/unknown", 8497]]), 8499, "id")?.url, "/release")
})
