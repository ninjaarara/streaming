import { tmdb } from "../../core/tmdb.js";

const BASE = "https://www.subtitlecat.com";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const LANG_MAP = {
  id: "id",
  en: "en",
  ms: "ms",
  ar: "ar",
  zh: "zh",
  "zh-cn": "zh",
  "zh-tw": "zh",
  nl: "nl",
  fr: "fr",
  de: "de",
  el: "el",
  he: "he",
  iw: "he",
  hi: "hi",
  it: "it",
  ja: "ja",
  ko: "ko",
  pl: "pl",
  pt: "pt",
  "pt-br": "pt-BR",
  ru: "ru",
  es: "es",
  "es-419": "es",
  th: "th",
  tr: "tr",
  vi: "vi",
  tl: "fil",
  hr: "hr",
};

const displayNames = new Intl.DisplayNames(["en"], { type: "language" });
const cache = new Map();
const inFlight = new Map();

const normalize = (s) =>
  String(s || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function scoreCandidate(releaseName, title, year, type, season, episode) {
  const normRel = normalize(releaseName);
  const normTitle = normalize(title);
  if (!normRel || !normTitle) return -1;

  // All significant title tokens must appear in the release name
  const tokens = normTitle.split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length > 0 && !tokens.every((tok) => normRel.includes(tok))) return -1;

  let score = 50;

  if (type === "tv") {
    const s = Number(season);
    const e = Number(episode);
    const marker = releaseName.match(/(?:s(\d{1,2})[ ._-]*e(\d{1,3})|\b(\d{1,2})x(\d{1,3})\b)/i);
    if (!marker) return -1;
    const ms = Number(marker[1] || marker[3]);
    const me = Number(marker[2] || marker[4]);
    if (ms !== s || me !== e) return -1;
    score += 40;

    // Penalize spinoffs if extra words appear between title and SxxExx (e.g. "Ben 10 Alien Force" for "Ben 10")
    const beforeEp = normalize(releaseName.slice(0, marker.index));
    const withoutYear = year ? beforeEp.replace(new RegExp(`\\b${year}\\b`, "g"), "").trim() : beforeEp;
    if (withoutYear === normTitle) score += 30;
    else if (withoutYear.length > normTitle.length + 2) score -= 45;
  } else if (year) {
    if (normRel.includes(String(year))) score += 30;
    else score -= 15;
  }

  if (year && normRel.includes(String(year))) score += 25;
  return score;
}

async function searchSubtitleCat(query) {
  const res = await fetch(`${BASE}/index.php?search=${encodeURIComponent(query)}`, {
    headers: { "User-Agent": UA, Accept: "text/html" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];
  const html = await res.text();
  const out = [];
  for (const m of html.matchAll(/href="(subs\/[^"]+\.html)"[^>]*>([^<]+)</gi)) {
    out.push({ path: m[1], name: m[2].trim() });
  }
  return out;
}

async function fetchSubtitleCatUncached(type, tmdbId, season, episode) {
  const meta = await tmdb(`/${type}/${tmdbId}`);
  const title = type === "movie" ? meta?.title : meta?.name;
  const year = (type === "movie" ? meta?.release_date : meta?.first_air_date)?.slice(0, 4) || "";
  if (!title) return [];

  const epTag =
    type === "tv"
      ? `S${String(season ?? 1).padStart(2, "0")}E${String(episode ?? 1).padStart(2, "0")}`
      : "";

  const queries =
    type === "tv"
      ? year
        ? [`${title} ${year} ${epTag}`, `${title} ${epTag}`]
        : [`${title} ${epTag}`]
      : year
        ? [`${title} ${year}`, title]
        : [title];

  let best = null;
  let bestScore = 0;

  for (const q of queries) {
    const candidates = await searchSubtitleCat(q);
    for (const c of candidates) {
      const sc = scoreCandidate(c.name, title, year, type, season, episode);
      if (sc > bestScore) {
        bestScore = sc;
        best = c;
      }
    }
    if (best && bestScore >= 95) break;
  }

  if (!best || bestScore < 60) return [];

  const detailRes = await fetch(`${BASE}/${best.path}`, {
    headers: { "User-Agent": UA, Accept: "text/html" },
    signal: AbortSignal.timeout(8000),
  });
  if (!detailRes.ok) return [];
  const detailHtml = await detailRes.text();

  const seenLang = new Set();
  const items = [];
  for (const m of detailHtml.matchAll(/href="(\/subs\/[^"]+-([a-z]{2,3}(?:-[A-Za-z0-9]{2,4})?)\.srt)"/gi)) {
    const relUrl = m[1];
    const rawCode = m[2].toLowerCase();
    const lang = LANG_MAP[rawCode] || rawCode.split("-")[0];
    if (seenLang.has(lang)) continue;
    seenLang.add(lang);

    let label = lang;
    try {
      label = displayNames.of(lang) || lang;
    } catch {
      // keep raw code
    }

    items.push({
      url: `${BASE}${relUrl}`,
      language: lang,
      label,
      encoding: "UTF-8",
      releases: [best.name],
    });
  }

  // Sort Indonesian first, then English, then Malay, then alphabetical
  const rank = (lang) => (lang === "id" ? 0 : lang === "en" ? 1 : lang === "ms" ? 2 : 3);
  return items.sort((a, b) => rank(a.language) - rank(b.language) || a.label.localeCompare(b.label));
}

export async function fetchSubtitleCat(type, tmdbId, season, episode) {
  const key = [type, tmdbId, season, episode].join(":");
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  if (inFlight.has(key)) return inFlight.get(key);
  const job = fetchSubtitleCatUncached(type, tmdbId, season, episode)
    .then((value) => {
      if (value.length) {
        cache.set(key, { value, expires: Date.now() + 20 * 60 * 1000 });
        if (cache.size > 100) cache.delete(cache.keys().next().value);
      }
      return value;
    })
    .finally(() => {
      if (inFlight.get(key) === job) inFlight.delete(key);
    });
  inFlight.set(key, job);
  return job;
}
