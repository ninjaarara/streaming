import { tmdb } from "../../core/tmdb.js";

const LK21_BASE = "https://tv13.lk21official.cc";
const NONTONDRAMA_BASE = "https://tv1.nontondrama.vip";
const VIDEONODE_API = "https://videonode.de/api.php";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function slugify(str) {
  return String(str || "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function fetchHtml(url, timeoutMs = 8000) {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA },
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function resolvePlaycdnFromHtml(html) {
  if (!html) return [];
  const p2pMatch = html.match(/https?:\/\/videonode\.de\/iframe3\/p2p\/([A-Za-z0-9_-]+)/i);
  if (!p2pMatch) return [];
  const p2pId = p2pMatch[1];

  const apiRes = await fetch(VIDEONODE_API, {
    method: "POST",
    headers: {
      "User-Agent": UA,
      "Content-Type": "application/x-www-form-urlencoded",
      Origin: "https://videonode.de",
      Referer: `https://videonode.de/iframe3/p2p/${p2pId}`,
    },
    body: `host=p2p&id=${encodeURIComponent(p2pId)}`,
    signal: AbortSignal.timeout(8000),
  });
  if (!apiRes.ok) return [];
  const apiJson = await apiRes.json();
  const embedUrl = apiJson?.embedUrl;
  if (!embedUrl || !embedUrl.includes("playcdn.de")) return [];

  const parsed = new URL(embedUrl);
  const slug = parsed.pathname.split("/").filter(Boolean).pop();
  if (!slug) return [];

  const verifyOrigin = parsed.origin;
  const verifyRes = await fetch(`${verifyOrigin}/verify/${encodeURIComponent(slug)}`, {
    headers: {
      "User-Agent": UA,
      Referer: embedUrl,
      Origin: verifyOrigin,
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!verifyRes.ok) return [];
  const verifyJson = await verifyRes.json();
  if (verifyJson?.status !== "success" || !verifyJson?.fileUrl) return [];

  const qMatch = String(verifyJson.fileUrl).match(/\/(360|480|720|1080)\.m3u8/i);
  const quality = qMatch ? `${qMatch[1]}p` : "720p";

  return [
    {
      url: verifyJson.fileUrl,
      type: "hls",
      quality,
      language: "Original · Sub Indo",
      provider: "lk21",
      providerName: "LK21 Sub Indo",
      headers: {
        Referer: `${verifyOrigin}/`,
        Origin: verifyOrigin,
        "User-Agent": UA,
      },
    },
  ];
}

async function findMovieHtml(title, year) {
  const slug = slugify(title);
  const candidates = year
    ? [`${LK21_BASE}/${slug}-${year}`, `${LK21_BASE}/${slug}`]
    : [`${LK21_BASE}/${slug}`];

  for (const url of candidates) {
    const html = await fetchHtml(url);
    if (html && html.includes("videonode.de/iframe3/p2p/")) return html;
  }

  // Fallback to search page
  const searchHtml = await fetchHtml(`${LK21_BASE}/search/?s=${encodeURIComponent(title)}`);
  if (!searchHtml) return null;
  const hrefs = [...new Set([...searchHtml.matchAll(/<article[\s\S]{0,600}?href="([^"]+)"/gi)].map((m) => m[1]))];
  const bestHref =
    hrefs.find((h) => year && h.includes(slug) && h.includes(year)) ||
    hrefs.find((h) => h.includes(slug)) ||
    hrefs[0];
  if (!bestHref) return null;
  return fetchHtml(new URL(bestHref, LK21_BASE).href);
}

async function findTvEpisodeHtml(title, year, season, episode) {
  const slug = slugify(title);
  const s = Number(season ?? 1);
  const e = Number(episode ?? 1);
  const directCandidates = year
    ? [
        `${NONTONDRAMA_BASE}/${slug}-season-${s}-episode-${e}-${year}`,
        `${NONTONDRAMA_BASE}/${slug}-season-${s}-episode-${e}`,
      ]
    : [`${NONTONDRAMA_BASE}/${slug}-season-${s}-episode-${e}`];

  for (const url of directCandidates) {
    const html = await fetchHtml(url);
    if (html && html.includes("videonode.de/iframe3/p2p/")) return html;
  }

  // Fallback: fetch series page and locate episode link
  const seriesUrls = year
    ? [`${NONTONDRAMA_BASE}/${slug}-${year}`, `${NONTONDRAMA_BASE}/${slug}`]
    : [`${NONTONDRAMA_BASE}/${slug}`];
  for (const sUrl of seriesUrls) {
    const seriesHtml = await fetchHtml(sUrl);
    if (!seriesHtml) continue;
    const epRe = new RegExp(`href="([^"]*season-${s}-episode-${e}(?:[^0-9"][^"]*)?)"`, "i");
    const epMatch = seriesHtml.match(epRe);
    if (epMatch?.[1]) {
      const epHtml = await fetchHtml(new URL(epMatch[1], NONTONDRAMA_BASE).href);
      if (epHtml && epHtml.includes("videonode.de/iframe3/p2p/")) return epHtml;
    }
  }
  return null;
}

export async function lk21Extract(type, tmdbId, season, episode) {
  try {
    const isTv = type === "tv";
    const meta = await tmdb(`/${isTv ? "tv" : "movie"}/${tmdbId}`);
    const title = meta?.title || meta?.name || "";
    const year = (meta?.release_date || meta?.first_air_date || "").slice(0, 4);
    if (!title) return [];

    const html = isTv
      ? await findTvEpisodeHtml(title, year, season, episode)
      : await findMovieHtml(title, year);
    if (!html) return [];

    return await resolvePlaycdnFromHtml(html);
  } catch (err) {
    console.log("[lk21] error:", err?.message || err);
    return [];
  }
}
