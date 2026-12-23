import { tmdb } from "../../core/tmdb.js";

const PLATFORM_ORDER = ["netflix", "primevideo", "hotstar"];
const PLATFORM_MAP = {
  netflix: { ott: "nf", label: "Netflix" },
  primevideo: { ott: "pv", label: "Prime Video" },
  hotstar: { ott: "hs", label: "Hotstar" },
};

const NEW_TV_DOMAINS = [
  "aHR0cHM6Ly9tb2JpbGVkZXRlY3RzLmNvbQ==",
  "aHR0cHM6Ly9tb2JpbGVkZXRlY3QuYXBw",
  "aHR0cHM6Ly9tb2JpZGV0ZWN0LmFydA==",
  "aHR0cHM6Ly9tb2JpZGV0ZWN0LmNj",
  "aHR0cHM6Ly9tb2JpZGV0ZWN0LmxpdmU=",
];

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

let resolvedApiUrl = "";
let resolvedAt = 0;

function newTvHeaders(ott, extra = {}) {
  return {
    "Cache-Control": "no-cache, no-store, must-revalidate",
    "X-Requested-With": "NetmirrorNewTV v1.0",
    Accept: "application/json, text/plain, */*",
    Ott: ott,
    "User-Agent": UA,
    "Accept-Language": "en-US,en;q=0.9",
    ...extra,
  };
}

async function resolveNewTvApi() {
  if (resolvedApiUrl && Date.now() - resolvedAt < 10 * 60 * 1000) return resolvedApiUrl;
  const domains = NEW_TV_DOMAINS.map((v) => Buffer.from(v, "base64").toString("utf8"));
  for (const domain of domains) {
    try {
      const res = await fetch(`${domain}/checknewtv.php`, {
        headers: newTvHeaders("nf"),
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) continue;
      const data = await res.json();
      if (data?.token_hash) {
        resolvedApiUrl = Buffer.from(data.token_hash, "base64").toString("utf8").replace(/\/$/, "");
        resolvedAt = Date.now();
        return resolvedApiUrl;
      }
    } catch {
      // try next domain
    }
  }
  throw new Error("NetMirror discovery failed");
}

function parseNum(v) {
  if (!v) return null;
  const n = parseInt(String(v).replace(/[^\d]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
}

async function fetchPlatform(api, platform, title, isTv, season, episode) {
  try {
    const cfg = PLATFORM_MAP[platform];
    const searchRes = await fetch(`${api}/newtv/search.php?s=${encodeURIComponent(title)}`, {
      headers: newTvHeaders(cfg.ott),
      signal: AbortSignal.timeout(8000),
    });
    if (!searchRes.ok) return [];
    const searchData = await searchRes.json();
    const list = searchData?.searchResult || [];
    const titleLc = title.toLowerCase();
    const first =
      list.find((item) => String(item.t || "").toLowerCase() === titleLc) ||
      list.find((item) => String(item.t || "").toLowerCase().includes(titleLc)) ||
      list[0];
    if (!first?.id) return [];

    const postRes = await fetch(`${api}/newtv/post.php?id=${encodeURIComponent(first.id)}`, {
      headers: newTvHeaders(cfg.ott, { Lastep: "", Usertoken: "" }),
      signal: AbortSignal.timeout(8000),
    });
    if (!postRes.ok) return [];
    const postData = await postRes.json();

    let targetId = first.id;
    if (isTv) {
      const selectedSeasonIdx = Array.isArray(postData.season)
        ? postData.season.findIndex((item) => item.selected)
        : -1;
      const eps = (postData.episodes || [])
        .filter(Boolean)
        .map((ep) => ({
          id: ep.id,
          s: selectedSeasonIdx >= 0 ? selectedSeasonIdx + 1 : parseNum(ep.sNum),
          ep: parseNum(ep.ep) || parseNum(ep.epNum),
        }));
      const target = eps.find((x) => x.s === Number(season ?? 1) && x.ep === Number(episode ?? 1));
      if (!target?.id) return [];
      targetId = target.id;
    } else if (postData.type === "t" || (postData.episodes || []).filter(Boolean).length > 0) {
      return [];
    } else {
      targetId = postData.main_id || first.id;
    }

    const playerRes = await fetch(`${api}/newtv/player.php?id=${encodeURIComponent(targetId)}`, {
      headers: newTvHeaders(cfg.ott, { Usertoken: "" }),
      signal: AbortSignal.timeout(8000),
    });
    if (!playerRes.ok) return [];
    const player = await playerRes.json();
    if (!player?.video_link) return [];

    return [
      {
        url: player.video_link,
        type: /\.(mp4|webm)(\?|$)/i.test(player.video_link) ? "file" : "hls",
        quality: "auto",
        language: "India / Hindi",
        provider: "netmirror",
        providerName: `NetMirror ${cfg.label}`,
        headers: {
          Referer: player.referer || `${api}/`,
          "User-Agent": UA,
        },
      },
    ];
  } catch {
    return [];
  }
}

export async function netmirrorExtract(type, tmdbId, season, episode) {
  try {
    const isTv = type === "tv";
    const meta = await tmdb(`/${isTv ? "tv" : "movie"}/${tmdbId}`);
    const title = meta?.title || meta?.name || "";
    if (!title) return [];

    const api = await resolveNewTvApi();
    const settled = await Promise.allSettled(
      PLATFORM_ORDER.map((p) => fetchPlatform(api, p, title, isTv, season, episode)),
    );
    const seen = new Set();
    const out = [];
    for (const r of settled) {
      if (r.status !== "fulfilled") continue;
      for (const s of r.value) {
        if (!seen.has(s.url)) {
          seen.add(s.url);
          out.push(s);
        }
      }
    }
    return out;
  } catch (err) {
    console.log("[netmirror] error:", err?.message || err);
    return [];
  }
}
