import { createHash } from "node:crypto";
import { tmdb } from "../core/tmdb.js";
import { cinesrcExtract } from "./video/cinesrc.js";
import { vixsrcExtract } from "./video/vixsrc.js";
import { vidzeeExtract } from "./video/vidzee.js";
import { vidrockExtract } from "./video/vidrock.js";
import { vidprimeExtract } from "./video/vidprime.js";
import { xpassExtract } from "./video/xpass.js";
import { castletvExtract } from "./video/castletv.js";
import { onetouchtvExtract } from "./video/onetouchtv.js";
import { netmirrorExtract } from "./video/netmirror.js";
import { otakudesuExtract } from "./video/otakudesu.js";
import { lk21Extract } from "./video/lk21.js";
import { createCbExtractor } from "./video/cb-adapter.js";
import {
  isCircuitOpen,
  recordProviderFailure,
  recordProviderSuccess,
} from "../core/circuit.js";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const wasmCache = new Map();

async function getWasmModule(vs) {
  if (vs.wasm_url) {
    const key = `u:${vs.w ?? vs.wasm_url}`;
    if (!wasmCache.has(key)) {
      wasmCache.set(
        key,
        fetch(vs.wasm_url, { credentials: "omit" })
          .then((r) => r.arrayBuffer())
          .then((b) => WebAssembly.compile(b)),
      );
    }
    return wasmCache.get(key);
  }
  if (vs.wasm) {
    const key = `b:${vs.w ?? Math.random()}`;
    if (!wasmCache.has(key)) {
      const bin = Buffer.from(vs.wasm, "base64");
      wasmCache.set(key, WebAssembly.compile(bin));
    }
    return wasmCache.get(key);
  }
  return null;
}

async function decryptStreamUrls(encB64, vs) {
  const mod = await getWasmModule(vs);
  if (!mod) return null;
  const inst = await WebAssembly.instantiate(mod, {});
  const { alloc, decrypt, memory } = inst.exports;
  const enc = Buffer.from(encB64, "base64");
  const ptr = alloc(enc.length);
  new Uint8Array(memory.buffer, ptr, enc.length).set(enc);
  const outLen = decrypt(ptr, enc.length);
  const text = new TextDecoder().decode(
    new Uint8Array(memory.buffer, ptr + 12, outLen),
  );
  return text.split("\n").filter(Boolean);
}

// Wait for every provider within a bounded timeout.
const PROVIDER_TIMEOUT = 18000;
const CHECK_TIMEOUT = 8000;
// smaller than any real media segment; dead hosts often swap segments for 1x1 PNGs
const MIN_SEGMENT_BYTES = 1024;

const PROVIDERS = [
  // Tier 1: Priority Original + Sub Indo & fast direct HLS/MP4 providers
  { id: "lk21", name: "LK21", tier: 1, timeout: 15000, extract: lk21Extract },
  { id: "otakudesu", name: "Otakudesu", tier: 1, timeout: 15000, animeOnly: true, extract: otakudesuExtract },
  { id: "cinesrc", name: "CineSrc", tier: 1, timeout: 45000, extract: cinesrcExtract },
  { id: "vixsrc", name: "VixSrc", tier: 1, extract: vixsrcExtract },
  { id: "vidzee", name: "VidZee", tier: 1, extract: vidzeeExtract },
  { id: "vidrock", name: "VidRock", tier: 1, extract: vidrockExtract },
  { id: "vidprime", name: "VidPrime", tier: 1, extract: vidprimeExtract },
  { id: "xpass", name: "XPass", tier: 1, extract: xpassExtract },
  { id: "moviebox", name: "MovieBox", tier: 1, timeout: 14000, extract: createCbExtractor("moviebox.js", ["movie", "tv"], { providerId: "moviebox" }) },
  { id: "streamflix", name: "StreamFlix", tier: 1, timeout: 14000, extract: createCbExtractor("streamflix.js", ["movie", "tv"], { providerId: "streamflix" }) },
  { id: "ngefilm", name: "Ngefilm21", tier: 1, timeout: 14000, extract: createCbExtractor("ngefilm.js", ["movie", "tv"], { providerId: "ngefilm", defaultLanguage: "Sub Indo" }) },
  { id: "onetouchtv", name: "OneTouchTV", tier: 1, timeout: 15000, extract: onetouchtvExtract },
  { id: "play4u", name: "Play4u", tier: 1, timeout: 14000, extract: createCbExtractor("play4u.js", ["movie", "tv"], { providerId: "play4u" }) },
  { id: "4khdhub", name: "4KHDHub", tier: 1, timeout: 15000, extract: createCbExtractor("4khdhub.js", ["movie", "tv"], { providerId: "4khdhub" }) },
  // Tier 2: Heavier / multi-hop 4K & regional fallback providers (bounded concurrency)
  { id: "pusatfilm", name: "PusatFilm21", tier: 2, timeout: 15000, extract: createCbExtractor("pusatfilm.js", ["movie", "tv"], { providerId: "pusatfilm", defaultLanguage: "Sub Indo" }) },
  { id: "anizone", name: "AniZone", tier: 2, timeout: 14000, animeOnly: true, extract: createCbExtractor("anizone.js", ["movie", "tv"], { providerId: "anizone" }) },
  { id: "anikoto", name: "Anikoto", tier: 2, timeout: 14000, animeOnly: true, extract: createCbExtractor("anikoto.js", ["movie", "tv"], { providerId: "anikoto" }) },
  { id: "anizen", name: "AniZen", tier: 2, timeout: 14000, animeOnly: true, extract: createCbExtractor("anizen.js", ["movie", "tv"], { providerId: "anizen" }) },
  { id: "hdhub4u", name: "HDHub4u", tier: 2, timeout: 15000, extract: createCbExtractor("hdhub4u.js", ["movie", "tv"], { providerId: "hdhub4u" }) },
  { id: "moviesdrive", name: "MoviesDrive", tier: 2, timeout: 15000, extract: createCbExtractor("moviesdrive.js", ["movie", "tv"], { providerId: "moviesdrive" }) },
  { id: "castletv", name: "CastleTV", tier: 2, timeout: 15000, extract: castletvExtract },
  { id: "netmirror", name: "NetMirror", tier: 2, timeout: 15000, extract: netmirrorExtract },
];


// Absolute URL for a playlist entry. Some hosts put a `token` only on the master URL and
// expect it on every child request, so it's carried over (the proxy does the same).
export function childUrl(ref, base, token) {
  let abs = new URL(ref, base).href;
  if (token && !abs.includes("token=")) abs += (abs.includes("?") ? "&" : "?") + "token=" + token;
  return abs;
}

function hasImageMagic(buffer) {
  if (buffer.length < 4) return false;
  // PNG: 89 50 4E 47
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return true;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  // GIF: GIF87a / GIF89a
  if (buffer.length >= 6) {
    const ascii6 = buffer.subarray(0, 6).toString("ascii");
    if (ascii6 === "GIF87a" || ascii6 === "GIF89a") return true;
  }
  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return true;
  }
  return false;
}

async function looksLikeMedia(r, sampleBytes = MIN_SEGMENT_BYTES) {
  if (!r.ok || !r.body) return false;
  const reader = r.body.getReader();
  const chunks = [];
  let n = 0;
  while (n < sampleBytes) {
    const c = await reader.read();
    if (c.done) break;
    chunks.push(c.value);
    n += c.value.length;
  }
  reader.cancel().catch(() => {});
  if (n < MIN_SEGMENT_BYTES) return false;
  const buffer = Buffer.concat(chunks);
  if (hasImageMagic(buffer)) return false;
  const head = new TextDecoder().decode(buffer.subarray(0, 32)).trimStart().toLowerCase();
  if (head.startsWith("<") || head.startsWith("{")) return false;
  return { fingerprint: buffer.length >= sampleBytes ? createHash("sha256").update(buffer.subarray(0, sampleBytes)).digest("hex") : null };
}

// Headers for a request to a stream host: browser-ish defaults, overridden by the stream's
// own `headers` (case-insensitively). A null value drops the header altogether.
export function upstreamHeaders(url, extra = {}) {
  const out = { "User-Agent": UA, Referer: new URL(url).origin + "/" };
  for (const [k, v] of Object.entries(extra)) {
    for (const have of Object.keys(out)) if (have.toLowerCase() === k.toLowerCase()) delete out[have];
    if (v !== null) out[k] = v;
  }
  return out;
}

// Requests are made like the proxy makes them, so "alive" means playable through it.
// HLS is followed master -> media playlist -> first segment: hosts that pulled a title
// often keep serving its playlists while the segments are gone or replaced.
export function durationMatches(playlist, expectedSeconds) {
  if (!expectedSeconds || !playlist.includes("#EXT-X-ENDLIST")) return true;
  const durations = [...playlist.matchAll(/#EXTINF:([0-9.]+)/g)].map((m) => Number(m[1])).filter(Number.isFinite);
  const duration = durations.reduce((sum, value) => sum + value, 0);
  return !duration || (duration >= expectedSeconds * 0.75 && duration <= expectedSeconds * 1.35);
}

function pickHighestVariantRef(masterText) {
  const lines = masterText.split("\n").map((l) => l.trim());
  let bestRef = null;
  let bestScore = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith("#EXT-X-STREAM-INF:")) continue;
    const ref = lines.slice(i + 1).find((l) => l && !l.startsWith("#"));
    if (!ref) continue;
    const res = line.match(/(?:[:,])RESOLUTION=(\d+)x(\d+)/i);
    const bw = Number(line.match(/(?:[:,])BANDWIDTH=(\d+)/i)?.[1] || 0);
    const score = res ? Math.max(Number(res[1]), Number(res[2])) * 1e9 + bw : bw;
    if (score > bestScore) {
      bestScore = score;
      bestRef = ref;
    }
  }
  return bestRef || lines.find((l) => l && !l.startsWith("#")) || null;
}

const MIN_FILE_BYTES = 15 * 1024 * 1024; // 15 MB floor rejects pre-roll ad / promo / removed-video MP4s

function parseTotalFileBytes(response) {
  const cr = response.headers.get("content-range") || "";
  const match = cr.match(/\/(\d+)\s*$/);
  if (match) return Number(match[1]);
  if (response.status === 200) {
    const cl = Number(response.headers.get("content-length"));
    if (Number.isFinite(cl) && cl > 0) return cl;
  }
  return null;
}

export async function isAlive(stream, expectedSeconds) {
  const signal = AbortSignal.timeout(CHECK_TIMEOUT);
  const get = (url, extra) => fetch(url, { headers: { ...upstreamHeaders(url, stream.headers), ...extra }, signal });
  try {
    if (stream.type !== "hls") {
      const r = await get(stream.url, { Range: "bytes=0-0" });
      r.body?.cancel();
      if (!r.ok || (r.headers.get("content-type") || "").includes("text/html")) return false;
      const totalBytes = parseTotalFileBytes(r);
      if (totalBytes !== null) {
        const minBytes = expectedSeconds ? Math.max(MIN_FILE_BYTES, Math.round(expectedSeconds * 20_000)) : MIN_FILE_BYTES;
        if (totalBytes < minBytes) return false;
        stream.size_bytes = totalBytes;
        stream.bitrate = expectedSeconds > 0 ? Math.round((totalBytes * 8) / expectedSeconds) : Math.round((totalBytes * 8) / 5400);
      }
      return true;
    }
    let url = stream.url;
    let variants = "";
    for (let depth = 0; depth < 3; depth++) {
      const r = await get(url);
      const text = r.ok ? await r.text() : "";
      if (!text.trimStart().startsWith("#EXTM3U")) return false;
      const isMaster = text.includes("#EXT-X-STREAM-INF");
      if (isMaster) {
        variants = text.split("\n").filter((line) => line.startsWith("#EXT-X-STREAM-INF:")).map((line) => {
          const resolution = line.match(/(?:[:,])RESOLUTION=(\d+x\d+)/i)?.[1];
          const codecs = line.match(/(?:[:,])CODECS="([^"]+)"/i)?.[1];
          return resolution ? `${resolution}:${codecs || ""}` : line.trim();
        }).sort().join("|");
      }
      const ref = isMaster
        ? pickHighestVariantRef(text)
        : text
            .split("\n")
            .map((l) => l.trim())
            .find((l) => l && !l.startsWith("#"));
      if (!ref) return false;
      const next = childUrl(ref, r.url || url, new URL(url).searchParams.get("token"));
      if (!isMaster) {
        if (!durationMatches(text, expectedSeconds)) return false;
        const media = await looksLikeMedia(await get(next));
        if (!media) return false;
        const duration = [...text.matchAll(/#EXTINF:([0-9.]+)/g)].reduce((sum, m) => sum + Number(m[1]), 0);
        const refs = text.split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
        const middleUrl = refs.length > 1 ? childUrl(refs[Math.floor(refs.length / 2)], r.url || url, new URL(url).searchParams.get("token")) : null;
        return { ...media, duration: text.includes("#EXT-X-ENDLIST") ? Math.round(duration) : 0, variants, middleUrl };
      }
      url = next;
    }
    return false;
  } catch {
    return false;
  }
}

async function runProviderTask(p, type, tmdbId, season, episode, expectedSeconds, onProgress, onDone) {
  if (p.id && isCircuitOpen(p.id)) {
    if (p.id && onDone) onDone(p.id);
    return [];
  }
  let timedOut = false;
  let timer;
  const run = Promise.resolve()
    .then(() => p.extract(type, tmdbId, season, episode))
    .then(async (streams) => {
      const checked = await Promise.all(
        streams.map(async (s) => {
          const validation = await isAlive(s, expectedSeconds);
          return validation ? { ...s, _validation: validation } : null;
        }),
      );
      const ready = checked.filter(Boolean);
      // A title may simply be absent. Do not disable the entire provider for
      // other titles when extraction returns no playable streams.
      if (p.id && ready.length > 0) recordProviderSuccess(p.id);
      if (ready.length && onProgress) onProgress(ready.map(({ _validation, ...stream }) => stream));
      return ready;
    })
    .catch(() => {
      if (p.id) recordProviderFailure(p.id);
      return [];
    });

  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      if (p.id) recordProviderFailure(p.id);
      resolve([]);
    }, p.timeout ?? PROVIDER_TIMEOUT);
  });

  const res = await Promise.race([run, timeoutPromise]).finally(() => {
    clearTimeout(timer);
    if (p.id && onDone) onDone(p.id);
  });
  return timedOut ? [] : res;
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => next()));
  return results;
}

const animeFlagCache = new Map();

async function isAnimeTitle(type, tmdbId) {
  const key = `${type}:${tmdbId}`;
  if (animeFlagCache.has(key)) return animeFlagCache.get(key);
  try {
    const info = await tmdb(`/${type === "tv" ? "tv" : "movie"}/${tmdbId}`);
    const isAnimation = Array.isArray(info?.genres) && info.genres.some((g) => g?.id === 16);
    const isJapanese =
      info?.original_language === "ja" ||
      (Array.isArray(info?.origin_country) && info.origin_country.includes("JP")) ||
      (Array.isArray(info?.production_countries) && info.production_countries.some((c) => c?.iso_3166_1 === "JP"));
    const result = Boolean(isAnimation && isJapanese);
    if (animeFlagCache.size > 500) animeFlagCache.clear();
    animeFlagCache.set(key, result);
    return result;
  } catch {
    return false;
  }
}

// Collect every provider that completes within its timeout. Each returned stream
// must pass a playback check, and no early response discards slower providers.
export async function scrapeAll(type, tmdbId, season, episode, tasks = PROVIDERS, expectedSeconds = null, onProgress = null, onProviderDone = null) {
  let activeTasks = tasks;
  if (tasks.some((p) => p.animeOnly)) {
    const anime = await isAnimeTitle(type, tmdbId);
    if (!anime) {
      activeTasks = tasks.filter((p) => {
        if (p.animeOnly) {
          if (p.id && onProviderDone) onProviderDone(p.id);
          return false;
        }
        return true;
      });
    }
  }
  const tier1 = activeTasks.filter((p) => (p.tier ?? 1) === 1);
  const tier2 = activeTasks.filter((p) => (p.tier ?? 1) > 1);
  const [r1, r2] = await Promise.all([
    Promise.all(tier1.map((p) => runProviderTask(p, type, tmdbId, season, episode, expectedSeconds, onProgress, onProviderDone))),
    runWithConcurrency(tier2, 4, (p) => runProviderTask(p, type, tmdbId, season, episode, expectedSeconds, onProgress, onProviderDone)),
  ]);
  const seen = new Set();
  const streams = [...r1, ...r2].flat().filter((stream) => {
    const headers = Object.entries(stream.headers || {}).map(([key, value]) => [key.toLowerCase(), value]).sort(([a], [b]) => a.localeCompare(b));
    const key = JSON.stringify([stream.type, stream.url, headers]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const groups = new Map();
  for (const stream of streams) {
    const v = stream._validation;
    if (!v?.fingerprint || !v.duration || !v.middleUrl) continue;
    const key = JSON.stringify([v.fingerprint, v.duration, v.variants]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(stream);
  }
  const duplicates = new Set();
  await Promise.all([...groups.values()].filter((group) => group.length > 1).map(async (group) => {
    const samples = await Promise.all(group.map(async (stream) => {
      try {
        const url = stream._validation.middleUrl;
        const response = await fetch(url, { headers: upstreamHeaders(url, stream.headers), signal: AbortSignal.timeout(CHECK_TIMEOUT) });
        return (await looksLikeMedia(response, 32768))?.fingerprint || null;
      } catch { return null; }
    }));
    const prior = new Set();
    group.forEach((stream, index) => {
      const fingerprint = samples[index];
      if (!fingerprint) return;
      if (prior.has(fingerprint)) duplicates.add(stream); else prior.add(fingerprint);
    });
  }));
  return streams.filter((stream) => !duplicates.has(stream)).map(({ _validation, ...stream }) => stream);
}

export { PROVIDERS };
