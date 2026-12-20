import { strict as assert } from "node:assert"
import { test } from "node:test"
import { isDubbedSource, isOriginalSource } from "./playback"
import type { NormalizedSource } from "../types/source.types"

function source(label?: string): NormalizedSource {
    return { url: "/video.m3u8", type: "hls", quality: "720p", provider: { id: "test", name: "Test" }, audioTracks: label ? [{ language: label, label }] : [] }
}

test("original audio with Indonesian subtitles is not also listed as dubbing", () => {
    const subIndo = source("Original · Sub Indo")
    assert.equal(isOriginalSource(subIndo), true)
    assert.equal(isDubbedSource(subIndo), false)
    assert.equal(isDubbedSource(source("Hindi")), true)
    assert.equal(isDubbedSource(source()), false)
})
