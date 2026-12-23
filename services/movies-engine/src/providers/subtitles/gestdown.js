import { tmdb } from "../../core/tmdb.js";

const API_BASE = "https://api.gestdown.info";
const HEADERS = {
  Accept: "application/json",
  "User-Agent": "SuraWeb/1.0 (https://github.com/ninjaarara/streaming)",
};

const showIdCache = new Map();
const cache = new Map();
const inFlight = new Map();

function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

async function resolveShowId(tmdbId) {
  const cached = showIdCache.get(tmdbId);
  if (cached && cached.expires > Date.now()) return cached.id;

  const details = await tmdb(`/tv/${tmdbId}`, { append_to_response: "external_ids" });
  const tvdbId = details?.external_ids?.tvdb_id;
  let uniqueId = null;

  if (tvdbId) {
    try {
      const res = await fetch(`${API_BASE}/shows/external/tvdb/${encodeURIComponent(tvdbId)}`, {
        headers: HEADERS,
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const data = await res.json();
        uniqueId = data?.shows?.[0]?.id || data?.id || null;
      }
    } catch {
      // Fallback to title search below
    }
  }

  if (!uniqueId && details?.name) {
    const res = await fetch(`${API_BASE}/shows/search/${encodeURIComponent(details.name)}`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const data = await res.json();
      const shows = Array.isArray(data?.shows) ? data.shows : [];
      const target = normalize(details.name);
      const exact = shows.find((s) => normalize(s?.name) === target);
      uniqueId = (exact || shows[0])?.id || null;
    }
  }

  showIdCache.set(tmdbId, { id: uniqueId, expires: Date.now() + (uniqueId ? 6 * 60 * 60 * 1000 : 10 * 60 * 1000) });
  if (showIdCache.size > 300) showIdCache.delete(showIdCache.keys().next().value);
  return uniqueId;
}

async function fetchLangSubtitles(showId, season, episode, gestdownLang, isoCode, label) {
  const res = await fetch(`${API_BASE}/subtitles/get/${encodeURIComponent(showId)}/${season}/${episode}/${gestdownLang}`, {
    headers: HEADERS,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];
  const data = await res.json();
  const list = Array.isArray(data?.matchingSubtitles) ? data.matchingSubtitles : [];
  const items = [];
  for (const sub of list) {
    if (!sub?.downloadUri || typeof sub.downloadUri !== "string") continue;
    if (sub.completed === false) continue;
    const url = sub.downloadUri.startsWith("http") ? sub.downloadUri : `${API_BASE}${sub.downloadUri}`;
    const release = typeof sub.version === "string" && sub.version.trim() ? sub.version.trim() : null;
    items.push({
      url,
      language: isoCode,
      label,
      encoding: "UTF-8",
      ...(release ? { releases: [release] } : {}),
    });
  }
  return items;
}

async function fetchGestdownUncached(type, tmdbId, season, episode) {
  if (type !== "tv" || !season || !episode) return [];
  const showId = await resolveShowId(tmdbId);
  if (!showId) return [];

  const [idSubs, enSubs] = await Promise.allSettled([
    fetchLangSubtitles(showId, season, episode, "ind", "id", "Indonesian"),
    fetchLangSubtitles(showId, season, episode, "eng", "en", "English"),
  ]);

  return [
    ...(idSubs.status === "fulfilled" ? idSubs.value : []),
    ...(enSubs.status === "fulfilled" ? enSubs.value : []),
  ];
}

export async function fetchGestdown(type, tmdbId, season, episode) {
  if (type !== "tv") return [];
  const key = [type, tmdbId, season, episode].join(":");
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  if (inFlight.has(key)) return inFlight.get(key);

  const job = fetchGestdownUncached(type, tmdbId, season, episode).then((value) => {
    if (value.length) {
      cache.set(key, { value, expires: Date.now() + 20 * 60 * 1000 });
      if (cache.size > 150) cache.delete(cache.keys().next().value);
    }
    return value;
  });
  inFlight.set(key, job);
  try {
    return await job;
  } finally {
    if (inFlight.get(key) === job) inFlight.delete(key);
  }
}
