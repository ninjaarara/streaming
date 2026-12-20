const API_BASE = "https://api.subdl.com/api/v1/subtitles";
const DL_BASE = "https://dl.subdl.com";

const LANG_CODE_MAP = {
  indonesian: "id",
  english: "en",
  malay: "ms",
  arabic: "ar",
  chinese: "zh",
  dutch: "nl",
  french: "fr",
  german: "de",
  hindi: "hi",
  italian: "it",
  japanese: "ja",
  korean: "ko",
  portuguese: "pt",
  russian: "ru",
  spanish: "es",
  thai: "th",
  turkish: "tr",
  vietnamese: "vi",
};

const cache = new Map();
const inFlight = new Map();

function normalizeLang(raw) {
  const clean = String(raw || "").trim();
  const lower = clean.toLowerCase();
  const code = LANG_CODE_MAP[lower] || (lower.length === 2 ? lower : "und");
  const label = clean || (code === "id" ? "Indonesian" : code === "en" ? "English" : code);
  return { code, label };
}

function qualityRank(releaseName) {
  const s = String(releaseName || "").toLowerCase();
  if (/web[\s.-]?dl|webrip/i.test(s)) return 0;
  if (/bluray|bdrip|brrip/i.test(s)) return 1;
  if (/hdtv/i.test(s)) return 2;
  return 3;
}

async function fetchSubdlUncached(type, tmdbId, season, episode) {
  const apiKey = process.env.SUBDL_API_KEY || "";
  if (!apiKey) return [];

  const url = new URL(API_BASE);
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("tmdb_id", String(tmdbId));
  url.searchParams.set("type", type === "tv" ? "tv" : "movie");
  url.searchParams.set("languages", "ID,EN");
  url.searchParams.set("subs_per_page", "20");
  if (type === "tv") {
    url.searchParams.set("season_number", String(season ?? 1));
    url.searchParams.set("episode_number", String(episode ?? 1));
  }

  const res = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`SubDL HTTP ${res.status}`);
  const data = await res.json();
  if (!data?.status || !Array.isArray(data.subtitles)) return [];

  const epSuffix =
    type === "tv"
      ? `-s${String(season ?? 1).padStart(2, "0")}e${String(episode ?? 1).padStart(2, "0")}`
      : "";

  const seenUrls = new Set();
  const items = [];

  for (const sub of data.subtitles) {
    if (typeof sub?.url !== "string" || !sub.url.startsWith("/subtitle/")) continue;
    const cleanPath = sub.url.split("?")[0];
    if (!cleanPath.endsWith(".zip")) continue;
    const downloadUrl = `${DL_BASE}${cleanPath}?api_key=${encodeURIComponent(apiKey)}`;
    if (seenUrls.has(downloadUrl)) continue;
    seenUrls.add(downloadUrl);

    const { code, label } = normalizeLang(sub.lang);
    const release = typeof sub.release_name === "string" && sub.release_name.trim() ? sub.release_name.trim() : null;

    items.push({
      url: downloadUrl,
      language: code,
      label,
      encoding: `direct-zip${epSuffix}`,
      releases: release ? [release] : [],
      fps: null,
      _qrank: qualityRank(release),
      _hi: sub.hi ? 1 : 0,
    });
  }

  // Prioritize Indonesian first, then English; prefer non-HI WEB-DL/BluRay releases
  items.sort((a, b) => {
    const langDiff = (a.language === "id" ? 0 : a.language === "en" ? 1 : 2) - (b.language === "id" ? 0 : b.language === "en" ? 1 : 2);
    if (langDiff !== 0) return langDiff;
    if (a._hi !== b._hi) return a._hi - b._hi;
    return a._qrank - b._qrank;
  });

  // Cap to top 8 Indonesian + top 6 English so the subtitle list stays clean and fast
  const idSubs = items.filter((i) => i.language === "id").slice(0, 8);
  const enSubs = items.filter((i) => i.language === "en").slice(0, 6);
  return [...idSubs, ...enSubs].map(({ _qrank, _hi, ...item }) => item);
}

export async function fetchSubdl(type, tmdbId, season, episode) {
  const key = [type, tmdbId, season, episode].join(":");
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  if (inFlight.has(key)) return inFlight.get(key);

  const job = fetchSubdlUncached(type, tmdbId, season, episode)
    .then((value) => {
      if (value.length) {
        cache.set(key, { value, expires: Date.now() + 20 * 60 * 1000 });
        if (cache.size > 150) cache.delete(cache.keys().next().value);
      }
      return value;
    })
    .finally(() => {
      if (inFlight.get(key) === job) inFlight.delete(key);
    });
  inFlight.set(key, job);
  return job;
}
