import { strict as assert } from "node:assert"
import { test } from "node:test"
import { lightweightStreamingService } from "./lightweight-streaming.service"

test("a source without its own subtitles never inherits another provider's tracks", async t => {
    t.mock.method(globalThis, "fetch", async () => Response.json({ data: {
        streams: [{ url: "/a", subtitles: [{ url: "/only-a.vtt" }] }, { url: "/b" }, { url: "/c", subtitles: [] }],
        subtitles: [{ url: "/shared.vtt" }],
    } }))
    const result = await lightweightStreamingService.getMovieSources("555")
    assert.deepEqual(result.sources.map(s => s.subtitles?.map(track => track.url)), [["/only-a.vtt"], ["/shared.vtt"], []])
})

test("movie playback requests Streaming API and maps sources and subtitles", async (t) => {
    const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({
        data: { streams: [{ url: "/video.m3u8", type: "hls", language: "ja", subtitles: [{ url: "/id.vtt", language: "id", match: "release_match" }] }] },
    }), { status: 200 }))
    const result = await lightweightStreamingService.getMovieSources("123")
    assert.equal(fetchMock.mock.calls[0].arguments[0], "/api/v1/streaming/movie/123/stream")
    assert.equal(result.sources[0].url, "/video.m3u8")
    assert.equal(result.sources[0].audioTracks[0].language, "ja")
    assert.equal(result.subtitles[0].url, "/id.vtt")
    assert.equal(result.sources[0].subtitles?.[0].match, "release_match")
    assert.equal(result.sources[0].subtitles?.[0].language, "id")
})

test("series playback requests the selected season and episode", async (t) => {
    const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({
        data: { streams: [{ url: "https://example.com/video.mp4", type: "mp4" }] },
    }), { status: 200 }))
    const result = await lightweightStreamingService.getTvSources("456", 2, 3)
    assert.equal(fetchMock.mock.calls[0].arguments[0], "/api/v1/streaming/tv/456/season/2/episode/3/stream")
    assert.equal(result.sources[0].type, "mp4")
})

test("a completed empty search is an unavailable title, not a playback failure", async t => {
    t.mock.method(globalThis, "fetch", async () => Response.json({ data: { streams: [] } }))
    const result = await lightweightStreamingService.getMovieSources("123")
    assert.deepEqual(result.sources, [])
})

test("server failures remain distinct from an empty search", async t => {
    t.mock.method(globalThis, "fetch", async () => Response.json({ error: "Offline" }, { status: 502 }))
    await assert.rejects(lightweightStreamingService.getMovieSources("123"), /Offline/)
})
