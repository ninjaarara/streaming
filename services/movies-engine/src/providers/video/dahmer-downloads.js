import * as cheerio from "cheerio";
import { tmdb } from "../../core/tmdb.js";

const DAHMER_ORIGIN = "https://a.111477.xyz";
const STREMIO_ORIGIN = "https://st.111477.xyz";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const CACHE_TTL = 30 * 60 * 1000;
const cache = new Map();
const inFlight = new Map();

function sanitizeFolderTitle(title) {
  return String(title || "")
    .replace(/[:/\\*?"<>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseQuality(text) {
  const s = String(text || "");
  if (/\b(2160p?|4k|uhd)\b/i.test(s)) return "2160p";
  if (/\b1440p?\b/i.test(s)) return "1440p";
  if (/\b1080p?\b/i.test(s)) return "1080p";
  if (/\b720p?\b/i.test(s)) return "720p";
  if (/\b480p?\b/i.test(s)) return "480p";
  return "1080p";
}

function parseSizeBytes(label) {
  const m = String(label || "").match(/(\d+(?:\.\d+)?)\s*(TB|GB|MB|KB)/i);
  if (!m) return undefined;
  const val = Number(m[1]);
  const unit = m[2].toUpperCase();
  if (!Number.isFinite(val) || val <= 0) return undefined;
  if (unit === "TB") return Math.round(val * 1024 ** 4);
  if (unit === "GB") return Math.round(val * 1024 ** 3);
  if (unit === "MB") return Math.round(val * 1024 ** 2);
  return Math.round(val * 1024);
}

function parseMeta(filename, sizeLabel) {
  const text = String(filename || "");
  const meta = {};

  if (/\bREMUX\b/i.test(text)) meta.releaseType = "REMUX";
  else if (/\bBlu-?Ray|BDRip|BRRip|HDDVD\b/i.test(text)) meta.releaseType = "BluRay";
  else if (/\bWEB-?DL\b/i.test(text)) meta.releaseType = "WEB-DL";
  else if (/\bWEBRip\b/i.test(text)) meta.releaseType = "WEBRip";
  else if (/\bHDRip\b/i.test(text)) meta.releaseType = "HDRip";

  const hdr = [];
  if (/\b(Dolby[\s._-]*Vision|DoVi|DV)\b/i.test(text)) hdr.push("Dolby Vision");
  if (/\bHDR10\+/i.test(text)) hdr.push("HDR10+");
  else if (/\bHDR10?\b/i.test(text)) hdr.push("HDR");
  if (hdr.length) meta.hdr = hdr;

  if (/\b10[\s._-]*bit\b/i.test(text)) meta.bitDepth = "10-bit";

  if (/\b(HEVC|H\.?265|x265)\b/i.test(text)) meta.codec = "HEVC";
  else if (/\bAV1\b/i.test(text)) meta.codec = "AV1";
  else if (/\bVC-?1\b/i.test(text)) meta.codec = "VC-1";
  else if (/\b(H\.?264|x264|AVC)\b/i.test(text)) meta.codec = "H.264";

  if (/\bAtmos\b/i.test(text)) meta.audio = "Dolby Atmos";
  else if (/\bDTS-?HD[\s._-]*MA\b/i.test(text)) meta.audio = "DTS-HD MA";
  else if (/\bDTS-?HD\b/i.test(text)) meta.audio = "DTS-HD";
  else if (/\bTrueHD\b/i.test(text)) meta.audio = "TrueHD";
  else if (/\b(DDP|DD\+|EAC3)[\s._-]*(5[\s._-]*1|7[\s._-]*1)?\b/i.test(text)) {
    meta.audio = /\b7[\s._-]*1\b/.test(text) ? "Dolby Digital+ 7.1" : "Dolby Digital+ 5.1";
  } else if (/\b(DD5[\s._-]*1|AC3|Dolby[\s._-]*Digital)\b/i.test(text)) meta.audio = "Dolby Digital 5.1";
  else if (/\bDTS\b/i.test(text)) meta.audio = "DTS";
  else if (/\bOPUS\b/i.test(text)) meta.audio = "Opus";

  const cleanSize = sizeLabel || text.match(/(\d+(?:\.\d+)?\s*(?:GB|MB))/i)?.[1];
  if (cleanSize) meta.sizeLabel = cleanSize.trim();

  return Object.keys(meta).length ? meta : undefined;
}

function parseLanguage(filename) {
  const s = String(filename || "");
  if (/\bDUAL\b/i.test(s) && /\b(ENG|ENGLISH)\b/i.test(s)) return "Dual Audio";
  if (/\bDUAL\b/i.test(s)) return "Dual Audio";
  if (/\bMULTI\b/i.test(s)) return "Multi Audio";
  if (/\bHINDI\b/i.test(s)) return "Hindi";
  if (/\bINDONESIAN|INDO\b/i.test(s)) return "Indonesian";
  return "";
}

function matchesEpisode(name, season, episode) {
  const s = Number(season);
  const e = Number(episode);
  const sPad = String(s).padStart(2, "0");
  const ePad = String(e).padStart(2, "0");
  const re = new RegExp(`(?:S0?${s}[ ._-]*E0?${e}(?!\\d)|\\b${s}x0?${e}(?!\\d)|S${sPad}E${ePad})`, "i");
  return re.test(name);
}

async function fetchFolderEntries(folderUrl, episodeFilter = null) {
  const res = await fetch(folderUrl, {
    headers: { "User-Agent": UA, Accept: "text/html" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const html = await res.text();
  if (!html || !html.includes("data-entry")) return null;

  const $ = cheerio.load(html);
  const files = [];
  $("tr[data-entry='true']").each((_, row) => {
    const $row = $(row);
    const name = ($row.attr("data-name") || $row.find("a").first().text() || "").trim();
    const relUrl = ($row.attr("data-url") || $row.find("a").first().attr("href") || "").trim();
    if (!name || !relUrl) return;
    if (!/\.(mkv|mp4)$/i.test(name) && !/\.(mkv|mp4)(\?|$)/i.test(relUrl)) return;
    if (episodeFilter && !matchesEpisode(name, episodeFilter.season, episodeFilter.episode)) return;

    const sizeCell = $row.find("td.size");
    const sizeSort = Number(sizeCell.attr("data-sort"));
    const sizeText = sizeCell.text().trim();
    const sizeBytes = Number.isFinite(sizeSort) && sizeSort > 0 ? sizeSort : parseSizeBytes(sizeText);
    const fullUrl = relUrl.startsWith("http") ? relUrl : `${DAHMER_ORIGIN}${relUrl.startsWith("/") ? "" : "/"}${relUrl}`;
    const ext = /\.mp4(\?|$)/i.test(name) || /\.mp4(\?|$)/i.test(relUrl) ? "mp4" : "mkv";

    files.push({
      provider: "dahmermovies",
      filename: name,
      url: fullUrl,
      type: ext,
      quality: parseQuality(name),
      language: parseLanguage(name) || undefined,
      ...(sizeBytes ? { size_bytes: sizeBytes } : {}),
      meta: parseMeta(name, sizeText),
    });
  });

  return { folder: folderUrl, files };
}

async function fetchStremioFallback(type, imdbId, season, episode) {
  if (!imdbId || !/^tt\d+$/.test(imdbId)) return [];
  const tmdbKey = process.env.TMDB_API_KEY || "439c478a771f35c05022f9feabcca01c";
  const cfg = Buffer.from(`${DAHMER_ORIGIN}/:A11::tmdb=${tmdbKey}::limit=10`).toString("base64url");
  const target = type === "tv" ? `series/${imdbId}:${season}:${episode}` : `movie/${imdbId}`;
  const res = await fetch(`${STREMIO_ORIGIN}/config/${cfg}/stream/${target}.json`, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) return [];
  const data = await res.json();
  if (!Array.isArray(data?.streams)) return [];

  return data.streams
    .filter((item) => typeof item?.url === "string" && /^https?:\/\//i.test(item.url))
    .map((item) => {
      const rawTitle = String(item.title || item.name || "").trim();
      const sizeMatch = rawTitle.match(/(\d+(?:\.\d+)?\s*(?:TB|GB|MB))/i);
      const sizeLabel = sizeMatch ? sizeMatch[1] : undefined;
      const sizeBytes = parseSizeBytes(sizeLabel);
      const cleanName = rawTitle.replace(/\s*\[[^\]]*\]\s*$/, "").trim();
      const ext = /\.mp4\b/i.test(cleanName) || /\.mp4(\?|$)/i.test(item.url) ? "mp4" : "mkv";
      return {
        provider: "dahmermovies",
        filename: cleanName || rawTitle,
        url: item.url,
        type: ext,
        quality: parseQuality(rawTitle),
        language: parseLanguage(rawTitle) || undefined,
        ...(sizeBytes ? { size_bytes: sizeBytes } : {}),
        meta: parseMeta(rawTitle, sizeLabel),
      };
    });
}

async function fetchDahmerDownloadsUncached(type, tmdbId, season, episode) {
  const details = await tmdb(`/${type === "tv" ? "tv" : "movie"}/${tmdbId}`, {
    append_to_response: "external_ids",
  });
  const imdbId = details?.imdb_id || details?.external_ids?.imdb_id || null;
  const rawTitle = details?.title || details?.name || details?.original_title || details?.original_name || "";
  const year = String(details?.release_date || details?.first_air_date || "").split("-")[0] || "";
  const cleanTitle = sanitizeFolderTitle(rawTitle);

  const folderCandidates = [];
  if (type === "movie" && cleanTitle) {
    if (year) folderCandidates.push(`${DAHMER_ORIGIN}/movies/${encodeURIComponent(`${cleanTitle} (${year})`)}/`);
    if (rawTitle !== cleanTitle && year) {
      folderCandidates.push(`${DAHMER_ORIGIN}/movies/${encodeURIComponent(`${rawTitle} (${year})`)}/`);
    }
  } else if (type === "tv" && cleanTitle && season) {
    const s = Number(season);
    const sPad = String(s).padStart(2, "0");
    if (year) {
      folderCandidates.push(`${DAHMER_ORIGIN}/tvs/${encodeURIComponent(`${cleanTitle} (${year})`)}/Season%20${s}/`);
      folderCandidates.push(`${DAHMER_ORIGIN}/tvs/${encodeURIComponent(`${cleanTitle} (${year})`)}/Season%20${sPad}/`);
    }
    folderCandidates.push(`${DAHMER_ORIGIN}/tvs/${encodeURIComponent(cleanTitle)}/Season%20${s}/`);
    folderCandidates.push(`${DAHMER_ORIGIN}/tvs/${encodeURIComponent(cleanTitle)}/Season%20${sPad}/`);
  }

  const epFilter = type === "tv" ? { season, episode } : null;

  // Race direct a.111477.xyz folder listing in parallel with st.111477.xyz Stremio JSON fallback
  const [folderResults, stremioFiles] = await Promise.all([
    Promise.allSettled(folderCandidates.map((url) => fetchFolderEntries(url, epFilter))),
    fetchStremioFallback(type, imdbId, season, episode).catch(() => []),
  ]);

  let matchedFolder = null;
  const folderFiles = [];
  for (const r of folderResults) {
    if (r.status === "fulfilled" && r.value && r.value.files.length > 0) {
      matchedFolder = r.value.folder;
      folderFiles.push(...r.value.files);
      break;
    }
  }

  // Direct a.111477.xyz/movies/*.mkv links enforce strict 403 / concurrency-limit captchas,
  // whereas st.111477.xyz returns clean Cloudflare workers.dev/d/... direct download URLs (200 OK).
  // Use stremioFiles as the primary downloadable list, enriched with exact byte sizes from folderFiles.
  const folderSizeMap = new Map();
  for (const f of folderFiles) {
    if (f.filename && f.size_bytes) {
      folderSizeMap.set(f.filename.toLowerCase(), { size_bytes: f.size_bytes, sizeLabel: f.meta?.sizeLabel });
    }
  }

  const seen = new Set();
  const merged = [];
  for (const item of stremioFiles) {
    const dedupKey = (item.filename || item.url).toLowerCase();
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    const exact = folderSizeMap.get(dedupKey);
    merged.push({
      ...item,
      ...(exact?.size_bytes ? { size_bytes: exact.size_bytes } : {}),
      ...(exact?.sizeLabel && item.meta ? { meta: { ...item.meta, sizeLabel: exact.sizeLabel } } : {}),
    });
  }

  return {
    source: "a.111477.xyz",
    folder: matchedFolder,
    files: merged,
  };
}

export async function fetchDahmerDownloads(type, tmdbId, season, episode) {
  const key = [type, tmdbId, season ?? 0, episode ?? 0].join(":");
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  if (inFlight.has(key)) return inFlight.get(key);

  const job = fetchDahmerDownloadsUncached(type, tmdbId, season, episode).then((value) => {
    cache.set(key, { value, expires: Date.now() + (value.files.length ? CACHE_TTL : 5 * 60 * 1000) });
    if (cache.size > 300) cache.delete(cache.keys().next().value);
    return value;
  });
  inFlight.set(key, job);
  try {
    return await job;
  } finally {
    if (inFlight.get(key) === job) inFlight.delete(key);
  }
}
