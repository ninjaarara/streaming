import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { playlistQualities, dimensionsFromFfmpeg, addQualities } from "./src/core/qualities.js";
import { scrapeAll } from "./src/providers/index.js";

test("parses manifest and probed cropped dimensions", () => {
  assert.deepEqual(playlistQualities("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=1920x800\nx\n"), [{label:"1080p", resolution:"1920x800"}]);
  assert.deepEqual(dimensionsFromFfmpeg("Stream #0:0: Video: h264, yuv420p, 1280x528, 24 fps"), [{label:"720p", resolution:"1280x528"}]);
  assert.deepEqual(dimensionsFromFfmpeg("Stream #0:0: Video: h264, 852x480, 24 fps"), [{label:"480p", resolution:"852x480"}]);
  assert.deepEqual(dimensionsFromFfmpeg("unrelated 1920x1080"), []);
});

test("preserves quality when decoder is unavailable", async () => {
  const old = process.env.STREAMING_FFMPEG_PATH;
  process.env.STREAMING_FFMPEG_PATH = "missing-ffmpeg-test-executable";
  try {
    const result = await addQualities({ type:"file", url:"https://example.com/test.mp4", quality:"720p" });
    assert.equal(result.quality, "720p");
    assert.deepEqual(result.qualities, [{label:"720p", resolution:null}]);
  } finally {
    if (old === undefined) delete process.env.STREAMING_FFMPEG_PATH; else process.env.STREAMING_FFMPEG_PATH = old;
  }
});

test("retains sources found after the previous early return", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(new Uint8Array(2048), {status:200, headers:{"content-type":"video/mp4"}});
  try {
    const task = (id, wait) => ({id, timeout:12000, extract:async () => { await delay(wait); return [{type:"file", url:`https://example.com/${id}.mp4`}]; }});
    const sources = await scrapeAll("movie", "550", undefined, undefined, [task("fast", 0), task("slow", 6800)]);
    assert.deepEqual(sources.map((s) => s.url), ["https://example.com/fast.mp4", "https://example.com/slow.mp4"]);
  } finally { globalThis.fetch = original; }
}, { timeout: 15000 });
