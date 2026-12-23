import { strict as assert } from "node:assert"
import { test } from "node:test"
import { getPreferredSource, isDubbedSource, isOriginalSource } from "./playback"
import type { NormalizedSource } from "../types/source.types"

function source(label?: string, quality = "720p"): NormalizedSource {
    return { url: "/video.m3u8", type: "hls", quality, provider: { id: "test", name: "Test" }, audioTracks: label ? [{ language: label, label }] : [] }
}

test("original audio with Indonesian subtitles is not also listed as dubbing", () => {
    const subIndo = source("Original · Sub Indo")
    assert.equal(isOriginalSource(subIndo), true)
    assert.equal(isDubbedSource(subIndo), false)
    assert.equal(isDubbedSource(source("Hindi")), true)
    assert.equal(isDubbedSource(source()), false)
})

test("labeled English 1080p stream beats 720p unlabeled stream on English titles", () => {
    const s720 = source(undefined, "720p")
    const s1080En = source("English", "1080p")
    const s1080Hi = source("Hindi", "1080p")
    assert.equal(getPreferredSource([s720, s1080Hi, s1080En], "en"), s1080En)
})
