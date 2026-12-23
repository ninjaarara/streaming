import { tmdb } from "../../core/tmdb.js";

const BASE = "https://hianime-play.halahgan.com";
const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Referer: `${BASE}/`,
  Origin: BASE,
};

const CATALOG_TTL = 30 * 60 * 1000;
let catalogCache = null;

function mediaUrl(key) {
  return `${BASE}/media/${key.split("/").map(encodeURIComponent).join("/")}`;
}

function norm(str) {
  return String(str || "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9faf]+/g, " ")
    .trim();
}

async function fetchJsonRetry(url, timeoutMs = 12000) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: HEADERS,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function getCatalog() {
  if (catalogCache && Date.now() - catalogCache.ts < CATALOG_TTL) return catalogCache.anime;
  const data = await fetchJsonRetry(`${BASE}/api/catalog`, 15000);
  const anime = Array.isArray(data?.anime) ? data.anime : [];
  if (anime.length > 0) catalogCache = { anime, ts: Date.now() };
  return anime;
}

function findBestAnime(catalog, candidates, isMovie, year, season) {
  const normCandidates = candidates.map(norm).filter(Boolean);
  if (!normCandidates.length) return null;

  const seasonQueries =
    !isMovie && season > 1
      ? [
          ...normCandidates.map((c) => `${c} season ${season}`),
          ...normCandidates.map((c) => `${c} ${season}`),
        ]
      : [];

  let best = null;
  let bestScore = -1;

  for (const item of catalog) {
    const itemType = String(item.type || "").toUpperCase();
    const typeMatches = isMovie ? itemType === "MOVIE" : itemType !== "MOVIE";
    const tEn = norm(item.title);
    const tJp = norm(item.titleJapanese);

    let score = 0;
    if (seasonQueries.some((q) => tEn === q || tJp === q)) {
      score = 120;
    } else if (seasonQueries.some((q) => tEn.includes(q) || tJp.includes(q))) {
      score = 95;
    } else if (normCandidates.some((c) => tEn === c || tJp === c)) {
      score = 100;
    } else if (
      normCandidates.some(
        (c) => c.length >= 4 && (tEn.startsWith(c + " ") || tJp.startsWith(c + " ")),
      )
    ) {
      score = 70;
    } else {
      continue;
    }

    if (typeMatches) score += 20;
    else score -= 30;

    if (year && item.year && Math.abs(Number(item.year) - Number(year)) <= 1) {
      score += 15;
    }
    if (item.indonesianEpisodes > 0) score += 5;

    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  return bestScore >= 75 ? best : null;
}

export async function otakudesuExtract(type, tmdbId, season, episode) {
  try {
    const isTv = type === "tv";
    const meta = await tmdb(`/${isTv ? "tv" : "movie"}/${tmdbId}`);
    if (!meta) return [];

    // Only query anime catalog for Japanese or Animation titles
    const isAnimation = (meta.genres || []).some((g) => g.id === 16);
    const isJapanese = meta.original_language === "ja";
    if (!isAnimation && !isJapanese) return [];

    const title = meta.title || meta.name || "";
    const origTitle = meta.original_title || meta.original_name || "";
    const year = (meta.release_date || meta.first_air_date || "").slice(0, 4);
    const s = season ?? 1;
    const e = episode ?? 1;

    const catalog = await getCatalog();
    if (!catalog.length) return [];

    const match = findBestAnime(catalog, [title, origTitle], !isTv, year, s);
    if (!match?.id) return [];

    const detail = await fetchJsonRetry(`${BASE}/api/anime/${match.id}`, 10000);
    if (!detail) return [];
    const episodes = Array.isArray(detail?.episodes) ? detail.episodes : [];
    if (!episodes.length) return [];

    const targetEp = isTv
      ? episodes.find((ep) => String(ep.label) === String(e) || Number(ep.order) === Number(e) - 1)
      : episodes[0];
    if (!targetEp?.versions?.length) return [];

    // Sort highest resolution first, with Japanese audio ("sub") prioritized over "dub"
    const versions = [...targetEp.versions]
      .filter((v) => v?.key)
      .sort((a, b) => {
        const subDiff = (a.audio === "sub" ? 0 : 1) - (b.audio === "sub" ? 0 : 1);
        if (subDiff !== 0) return subDiff;
        return (Number(b.resolution) || 0) - (Number(a.resolution) || 0);
      });

    return versions.slice(0, 4).map((v) => {
      const subtitles = (v.subtitles || [])
        .filter((sub) => sub?.key)
        .map((sub) => ({
          url: mediaUrl(sub.key),
          language: sub.language || "und",
          label: sub.language === "id" ? "Indonesian" : sub.language === "en" ? "English" : sub.language || "Subtitle",
          encoding: "UTF-8",
        }));

      const isDub = v.audio && v.audio.toLowerCase() !== "sub";
      return {
        url: mediaUrl(v.key),
        type: /\.m3u8(\?|$)/i.test(v.key) ? "hls" : "file",
        quality: v.resolution ? `${v.resolution}p` : "720p",
        language: isDub ? "English" : "Japanese",
        provider: "otakudesu",
        providerName: "Otakudesu",
        headers: HEADERS,
        ...(subtitles.length ? { subtitles } : {}),
      };
    });
  } catch (err) {
    console.log("[otakudesu] error:", err?.message || err);
    return [];
  }
}
