import { Router } from "express";
import { tmdb } from "../core/tmdb.js";
import { fetchSubtitles } from "../providers/subtitles/subtitles.js";
import { fetchSubsource } from "../providers/subtitles/subsource.js";
import { fetchSubtitleCat } from "../providers/subtitles/subtitlecat.js";
import { fetchSubdl } from "../providers/subtitles/subdl.js";
import { fetchGestdown } from "../providers/subtitles/gestdown.js";
import { fetchDahmerDownloads } from "../providers/video/dahmer-downloads.js";
import { addQualities } from "../core/qualities.js";
import { PROVIDERS, scrapeAll } from "../providers/index.js";
import { listPstream, pstreamTasks } from "../providers/video/pstream.js";
import { createWorkLimit } from "../core/work-limit.js";

const router = Router();

router.get("/sources", (_req, res) => {
  res.json({
    custom: PROVIDERS.map(({ id, name }) => ({ id, name })),
    ...listPstream(),
  });
});

router.get("/search/:type", async (req, res) => {
  const { type } = req.params;
  if (!["multi", "movie", "tv"].includes(type)) return res.status(400).json({ error: "invalid type" });
  const { query, page } = req.query;
  if (!query) return res.status(400).json({ error: "query required" });

  if (type === "multi") {
    res.json(await tmdb("/search/multi", { query, page }));
  } else {
    res.json(await tmdb(`/search/${type}`, { query, page }));
  }
});

router.get("/trending/:type/:window", async (req, res) => {
  const { type, window } = req.params;
  if (!["all", "movie", "tv"].includes(type) || !["day", "week"].includes(window)) return res.status(400).json({ error: "invalid trending parameters" });
  const page = Number(req.query.page) || 1;
  const region = String(req.query.region || "").trim().toUpperCase();
  if (!region || region === "GLOBAL") {
    return res.json(await tmdb(`/trending/${type}/${window}`, { page }));
  }
  if (!/^[A-Z]{2}$/.test(region)) {
    return res.status(400).json({ error: "invalid region code" });
  }
  if (type === "movie") {
    const data = await tmdb("/discover/movie", {
      sort_by: "popularity.desc",
      with_origin_country: region,
      region,
      page,
    });
    return res.json({
      ...data,
      region,
      results: (data.results || []).map((item) => ({ ...item, media_type: "movie" })),
    });
  }
  if (type === "tv") {
    const data = await tmdb("/discover/tv", {
      sort_by: "popularity.desc",
      with_origin_country: region,
      page,
    });
    return res.json({
      ...data,
      region,
      results: (data.results || []).map((item) => ({ ...item, media_type: "tv" })),
    });
  }
  const [movies, tv] = await Promise.all([
    tmdb("/discover/movie", { sort_by: "popularity.desc", with_origin_country: region, region, page }),
    tmdb("/discover/tv", { sort_by: "popularity.desc", with_origin_country: region, page }),
  ]);
  const merged = [
    ...(movies.results || []).map((item) => ({ ...item, media_type: "movie" })),
    ...(tv.results || []).map((item) => ({ ...item, media_type: "tv" })),
  ]
    .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
    .slice(0, 20);
  res.json({
    page,
    region,
    results: merged,
    total_pages: Math.max(movies.total_pages || 1, tv.total_pages || 1),
    total_results: (movies.total_results || 0) + (tv.total_results || 0),
  });
});

router.get("/movie/:id", async (req, res) => {
  res.json(
    await tmdb(`/movie/${req.params.id}`, {
      append_to_response: "external_ids",
    }),
  );
});

router.get("/tv/:id", async (req, res) => {
  res.json(
    await tmdb(`/tv/${req.params.id}`, {
      append_to_response: "external_ids",
    }),
  );
});

router.get("/tv/:id/season/:season", async (req, res) => {
  res.json(await tmdb(`/tv/${req.params.id}/season/${req.params.season}`));
});

// short-lived cache: repeat plays are instant and we hit rate-limited sites less
const CACHE_TTL = 20 * 60 * 1000;
const CACHE_MAX = 200;
const cache = new Map();
const inFlight = new Map();
const runScrape = createWorkLimit(4, 12);

// Smart 4K Grace Window:
// - Normal early-return: 3.5s once >= 2 validated streams are ready.
// - If a 4K-capable provider (vidprime / xpass) is still running and no 4K stream has arrived yet,
//   wait up to 6.5s so viewers start directly on 4K (2160p) whenever available.
// - As soon as 4K arrives OR both 4K providers finish, return immediately after the 3.5s window.
const EARLY_RETURN_MIN_STREAMS = 2;
const EARLY_RETURN_GRACE_MS = 2000;
const BEST_QUALITY_GRACE_MS = 4000;
const MAX_WAIT_MS = 8000;
const FOUR_K_PROVIDERS = ["cinesrc", "vidprime", "xpass"];

function is4kStream(stream) {
  const labels = [
    stream.quality,
    ...(Array.isArray(stream.qualities) ? stream.qualities.map((q) => (typeof q === "string" ? q : q?.label || q?.resolution)) : []),
  ]
    .filter(Boolean)
    .map(String);
  return labels.some((l) => l.includes("2160") || l.includes("3840") || /\b4k\b/i.test(l));
}

const REGIONAL_DUB_RE = /\b(hindi|tamil|telugu|bengali|malayalam|kannada|marathi|punjabi|gujarati|urdu)\b/i

function qualityRank(stream) {
  if (is4kStream(stream)) return 2160;
  let best = parseInt(String(stream.quality || ""), 10) || 0;
  if (Array.isArray(stream.qualities)) {
    for (const q of stream.qualities) {
      const parsed = parseInt(String(typeof q === "string" ? q : q?.label || ""), 10);
      if (Number.isFinite(parsed) && parsed > best) best = parsed;
    }
  }
  return best || 600;
}

function isRegionalDub(stream) {
  return REGIONAL_DUB_RE.test(String(stream.language || stream.lang || ""));
}

function sortBestQualityFirst(streams) {
  return [...streams].sort((a, b) => {
    const dubDiff = Number(isRegionalDub(a)) - Number(isRegionalDub(b));
    if (dubDiff !== 0) return dubDiff;
    const qDiff = qualityRank(b) - qualityRank(a);
    if (qDiff !== 0) return qDiff;
    const hlsDiff = Number(b.type === "hls") - Number(a.type === "hls");
    if (hlsDiff !== 0) return hlsDiff;
    return (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0);
  });
}

function promoteHighestQuality(stream) {
  if (!Array.isArray(stream.qualities) || !stream.qualities.length) return stream;
  let bestHeight = 0;
  let bestLabel = null;
  for (const q of stream.qualities) {
    const label = typeof q === "string" ? q : q?.label;
    const parsed = parseInt(String(label || ""), 10);
    if (Number.isFinite(parsed) && parsed > bestHeight) {
      bestHeight = parsed;
      bestLabel = `${parsed}p`;
    }
  }
  const current = parseInt(String(stream.quality || ""), 10);
  if (bestLabel && (!Number.isFinite(current) || bestHeight > current)) {
    return { ...stream, quality: bestLabel };
  }
  return stream;
}

async function scrape(type, tmdbId, season, episode) {
  const key = [type, tmdbId, season, episode].join(":");
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return { streams: hit.streams, status: "complete" };
  let state = inFlight.get(key);
  if (!state) {
    state = {
      partial: [],
      startedAt: Date.now(),
      pending4k: new Set(FOUR_K_PROVIDERS),
      listeners: new Set(),
      job: null,
    };
    const current = state;
    const notifyAll = () => {
      for (const notify of current.listeners) notify();
    };
    current.job = runScrape(async () => {
      const tasks = [...PROVIDERS, ...pstreamTasks(type)];
      let expectedSeconds = null;
      try {
        const path = type === "movie" ? `/movie/${tmdbId}` : `/tv/${tmdbId}/season/${season}/episode/${episode}`;
        // Cap runtime lookup at 2s so slow TMDB responses never delay provider scraping.
        const details = await Promise.race([
          tmdb(path),
          new Promise((resolve) => setTimeout(() => resolve(null), 2000)),
        ]);
        if (details && typeof details.runtime === "number" && details.runtime > 0) expectedSeconds = details.runtime * 60;
      } catch { /* Keep sources when metadata is unavailable. */ }
      const streams = await scrapeAll(
        type,
        tmdbId,
        season,
        episode,
        tasks,
        expectedSeconds,
        (ready) => {
          void Promise.all(ready.map(async (s) => promoteHighestQuality(await addQualities(s)))).then((enrichedBatch) => {
            let added = false;
            for (const stream of enrichedBatch) {
              if (!current.partial.some((existing) => existing.url === stream.url && JSON.stringify(existing.headers || {}) === JSON.stringify(stream.headers || {}))) {
                current.partial.push(stream);
                added = true;
              }
            }
            if (added) notifyAll();
          });
        },
        (providerId) => {
          if (current.pending4k.delete(providerId)) notifyAll();
        },
      );
      const enriched = sortBestQualityFirst((await Promise.all(streams.map(addQualities))).map(promoteHighestQuality));
      cache.delete(key);
      cache.set(key, { at: Date.now(), streams: enriched, ttl: enriched.length ? CACHE_TTL : 30000 });
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
      return enriched;
    });
    inFlight.set(key, current);
    current.job.finally(() => { if (inFlight.get(key) === current) inFlight.delete(key); }).catch(() => {});
  }
  let maxTimer;
  let earlyTimer;
  let onUpdate;
  try {
    const earlyReady = new Promise((resolve) => {
      const schedule = () => {
        if (state.partial.length < EARLY_RETURN_MIN_STREAMS) return;
        const has4kHls = state.partial.some((s) => is4kStream(s) && s.type === "hls");
        const hasHd = state.partial.some((s) => !isRegionalDub(s) && qualityRank(s) >= 1080);
        const waitingForBest = (!has4kHls && state.pending4k.size > 0) || (!hasHd && state.partial.length < 4);
        const targetGrace = waitingForBest ? BEST_QUALITY_GRACE_MS : EARLY_RETURN_GRACE_MS;
        const remaining = Math.max(0, targetGrace - (Date.now() - state.startedAt));
        clearTimeout(earlyTimer);
        earlyTimer = setTimeout(() => resolve(null), remaining);
      };
      onUpdate = schedule;
      state.listeners.add(schedule);
      schedule();
    });
    const done = await Promise.race([
      state.job.then((streams) => ({ streams, status: "complete" })),
      earlyReady,
      new Promise((resolve) => { maxTimer = setTimeout(() => resolve(null), MAX_WAIT_MS); }),
    ]);
    if (done) return done;
  } finally {
    if (onUpdate) state.listeners.delete(onUpdate);
    clearTimeout(earlyTimer);
    clearTimeout(maxTimer);
  }
  return { streams: sortBestQualityFirst(state.partial), status: "collecting" };
}

async function subsourceProvider(type, id, season, episode) {
  const configured = process.env.SUBTITLE_SERVICE_URL;
  if (!configured) return fetchSubsource(type, id, season, episode);
  const endpoint = new URL(configured);
  if (endpoint.protocol !== "https:") throw new Error("subtitle service must use HTTPS");
  const token = process.env.SUBTITLE_SERVICE_TOKEN;
  if (!token || token.length < 32) throw new Error("subtitle service token not configured");
  endpoint.searchParams.set("type", type);
  endpoint.searchParams.set("id", String(id));
  if (type === "tv") { endpoint.searchParams.set("season", String(season)); endpoint.searchParams.set("episode", String(episode)); }
  const response = await fetch(endpoint, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw new Error("subtitle service unavailable");
  const result = await response.json();
  if (!Array.isArray(result.subtitles)) throw new Error("invalid subtitle service response");
  return result.subtitles.filter((item) => {
    try { const url = new URL(item.url); return url.protocol === "https:" && url.hostname === "subsource.net" && url.pathname.startsWith("/subtitle/"); }
    catch { return false; }
  });
}

async function collectStreamsWithSubtitles(type, id, season, episode) {
  const [streams, subtitles] = await Promise.allSettled([
    scrape(type, id, season, episode),
    Promise.allSettled([
      fetchSubdl(type, id, season, episode),
      subsourceProvider(type, id, season, episode),
      fetchSubtitles(type, id, season, episode),
      fetchSubtitleCat(type, id, season, episode),
      fetchGestdown(type, id, season, episode),
    ]).then((results) => {
      const available = results.filter((result) => result.status === "fulfilled");
      if (!available.length) throw new Error("subtitle services unavailable");
      return {
        items: available
          .flatMap((result) => result.value)
          .sort((a, b) => Number(b.language === "id") - Number(a.language === "id") || Number(b.language === "en") - Number(a.language === "en")),
        status: available.length === results.length ? "ok" : "partial",
      };
    }),
  ]);
  if (streams.status === "rejected") throw streams.reason;
  const embeddedSubs = [];
  const seenSubUrls = new Set();
  for (const st of streams.value.streams) {
    if (Array.isArray(st.subtitles)) {
      for (const sub of st.subtitles) {
        if (sub?.url && !seenSubUrls.has(sub.url)) {
          seenSubUrls.add(sub.url);
          embeddedSubs.push(sub);
        }
      }
    }
  }
  const externalSubs = subtitles.status === "fulfilled" ? subtitles.value.items : [];
  const mergedSubs = [...embeddedSubs, ...externalSubs.filter((sub) => !seenSubUrls.has(sub.url))]
    .sort((a, b) => Number(b.language === "id") - Number(a.language === "id"));
  const subStatus = embeddedSubs.length > 0 ? "ok" : subtitles.status === "fulfilled" ? subtitles.value.status : "unavailable";
  return { streams: streams.value.streams, sources_status: streams.value.status, subtitles: mergedSubs, subtitles_status: subStatus };
}

// Share the entire expensive lookup, including subtitles, across callers.
const runLookup = createWorkLimit(4, 12);
const lookups = new Map();
const lookupCache = new Map();
async function streamsWithSubtitles(type, id, season, episode) {
  const key = [type, id, season, episode].join(":");
  const cached = lookupCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  if (lookups.has(key)) return lookups.get(key);
  const job = runLookup(() => collectStreamsWithSubtitles(type, id, season, episode)).then(value => {
    lookupCache.delete(key);
    if (lookupCache.size >= 200) lookupCache.delete(lookupCache.keys().next().value);
    lookupCache.set(key, { value, expires: Date.now() + (value.sources_status === "collecting" ? 3000 : 60000) });
    return value;
  }).finally(() => lookups.delete(key));
  lookups.set(key, job);
  return job;
}

function validId(value) { return /^[1-9]\d{0,9}$/.test(String(value)); }
function lookupError(res, error) {
  if (error.code === "WORK_BUSY") return res.set("Retry-After", "5").status(503).json({ error: error.message });
  return res.status(500).json({ error: "Source lookup failed" });
}

router.get("/stream/movie/:tmdbId", async (req, res) => {
  if (!validId(req.params.tmdbId)) return res.status(400).json({ error: "Invalid title" });
  try {
    res.json(await streamsWithSubtitles("movie", req.params.tmdbId));
  } catch (e) {
    lookupError(res, e);
  }
});

router.get("/stream/tv/:tmdbId/:season/:episode", async (req, res) => {
  const { tmdbId, season, episode } = req.params;
  if (![tmdbId, season, episode].every(validId)) return res.status(400).json({ error: "Invalid episode" });
  try {
    res.json(await streamsWithSubtitles("tv", tmdbId, season, episode));
  } catch (e) {
    lookupError(res, e);
  }
});

router.get("/downloads/movie/:tmdbId", async (req, res) => {
  if (!validId(req.params.tmdbId)) return res.status(400).json({ error: "Invalid title" });
  try {
    res.json(await fetchDahmerDownloads("movie", req.params.tmdbId));
  } catch (e) {
    lookupError(res, e);
  }
});

router.get("/downloads/tv/:tmdbId/:season/:episode", async (req, res) => {
  const { tmdbId, season, episode } = req.params;
  if (![tmdbId, season, episode].every(validId)) return res.status(400).json({ error: "Invalid episode" });
  try {
    res.json(await fetchDahmerDownloads("tv", tmdbId, season, episode));
  } catch (e) {
    lookupError(res, e);
  }
});

export default router;
