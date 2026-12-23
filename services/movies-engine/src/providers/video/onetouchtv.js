import { createDecipheriv } from "node:crypto";
import { tmdb } from "../../core/tmdb.js";

const MAIN_URL = "https://api3.devcorp.me";
const AES_KEY = Buffer.from("im72charPasswordofdInitVectorStm", "utf8");
const AES_IV = Buffer.from("im72charPassword", "utf8");
const FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Referer: "https://onetouchtv.xyz/",
};

function decrypt(encoded) {
  let s = encoded.replace(/-_\./g, "/").replace(/@/g, "+").replace(/\s+/g, "");
  const pad = s.length % 4;
  if (pad !== 0) s += "=".repeat(4 - pad);
  const buf = Buffer.from(s, "base64");
  const decipher = createDecipheriv("aes-256-cbc", AES_KEY, AES_IV);
  const dec = Buffer.concat([decipher.update(buf), decipher.final()]);
  return JSON.parse(dec.toString("utf8"));
}

async function fetchEncrypted(path) {
  const url = path.startsWith("https://") ? path : `${MAIN_URL}${path}`;
  const res = await fetch(url, {
    headers: FETCH_HEADERS,
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const parsed = decrypt(await res.text());
  return parsed?.result ?? null;
}

const TYPE_MAP = {
  movie: new Set(["movie"]),
  tv: new Set(["drama", "variety", "anime"]),
};

function resolveQuality(quality) {
  if (!quality) return "auto";
  const q = String(quality).toLowerCase();
  if (q.includes("1080")) return "1080p";
  if (q.includes("720")) return "720p";
  if (q.includes("480")) return "480p";
  if (q.includes("360")) return "360p";
  return q === "auto" ? "auto" : String(quality);
}

export async function onetouchtvExtract(type, tmdbId, season, episode) {
  try {
    const isTv = type === "tv";
    const meta = await tmdb(`/${isTv ? "tv" : "movie"}/${tmdbId}`);
    const title = meta?.title || meta?.name || "";
    const year = (meta?.release_date || meta?.first_air_date || "").slice(0, 4);
    if (!title) return [];

    const s = season ?? 1;
    const e = episode ?? 1;
    const keywords = isTv && s > 1 ? [`${title} Season ${s}`, title] : [title];
    const allowedTypes = TYPE_MAP[isTv ? "tv" : "movie"];
    const titleLc = title.toLowerCase();

    let match = null;
    for (const kw of keywords) {
      const results = await fetchEncrypted(`/vod/search?keyword=${encodeURIComponent(kw)}`).catch(() => []);
      if (!Array.isArray(results) || results.length === 0) continue;
      const compat = results.filter((r) => allowedTypes.has(String(r.type || "").toLowerCase()));
      if (!compat.length) continue;

      match =
        compat.find((r) => {
          const rTitle = String(r.title || "").toLowerCase();
          const yearOk = !year || !r.year || String(r.year) === year || (isTv && s > 1);
          return (rTitle === titleLc || rTitle.startsWith(titleLc)) && yearOk;
        }) ||
        compat.find((r) => String(r.title || "").toLowerCase().includes(titleLc));
      if (match) break;
    }
    if (!match?.id) return [];

    const detail = await fetchEncrypted(`/vod/${match.id}/detail`).catch(() => null);
    if (!detail?.episodes?.length) return [];

    const targetEp = isTv
      ? detail.episodes.find((ep) => parseInt(ep.episode, 10) === Number(e))
      : detail.episodes[0];
    if (!targetEp?.playId) return [];

    const streamData = await fetchEncrypted(`/vod/${match.id}/episode/${targetEp.playId}`).catch(() => null);
    const sources = streamData?.sources || [];
    if (!sources.length) return [];

    const seen = new Set();
    return sources
      .filter((src) => typeof src?.url === "string" && src.url.startsWith("http"))
      .filter((src) => {
        if (seen.has(src.url)) return false;
        seen.add(src.url);
        return true;
      })
      .slice(0, 4)
      .map((src) => ({
        url: src.url,
        type:
          (src.type || "").toLowerCase() === "mp4" || /\.(mp4|webm)(\?|$)/i.test(src.url)
            ? "file"
            : "hls",
        quality: resolveQuality(src.quality),
        provider: "onetouchtv",
        providerName: "OneTouchTV",
        headers: {
          "User-Agent": FETCH_HEADERS["User-Agent"],
          Referer: `${MAIN_URL}/`,
        },
      }));
  } catch (err) {
    console.log("[onetouchtv] error:", err?.message || err);
    return [];
  }
}
