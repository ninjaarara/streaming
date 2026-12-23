import { createDecipheriv } from "node:crypto";
import { tmdb } from "../../core/tmdb.js";

const CASTLE_BASE = "https://api.hlowb.com";
const PKG = "com.external.castle";
const CHANNEL = "IndiaA";
const CLIENT = "1";
const LANG = "en-US";

const API_HEADERS = {
  "User-Agent": "okhttp/4.9.3",
  Accept: "application/json",
  "Accept-Language": "en-US,en;q=0.9",
  Referer: CASTLE_BASE,
};

const PLAYBACK_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36",
  Accept: "video/webm,video/ogg,video/*;q=0.9,application/ogg;q=0.7,audio/*;q=0.6,*/*;q=0.5",
  "Accept-Language": "en-US,en;q=0.9",
};

function castleSafeParse(text) {
  const safe = text.replace(/([:{[,]\s*)(\d{16,})/g, '$1"$2"');
  return JSON.parse(safe);
}

function deriveKey(securityKey) {
  const keyBytes = Buffer.from(securityKey, "base64");
  const suffix = Buffer.from("T!BgJB", "utf8");
  const combined = Buffer.concat([keyBytes, suffix]);
  if (combined.length < 16) {
    return Buffer.concat([combined, Buffer.alloc(16 - combined.length, 0)]);
  }
  return combined.subarray(0, 16);
}

function decryptCastle(cipherText, securityKey) {
  const key = deriveKey(securityKey);
  const decipher = createDecipheriv("aes-128-cbc", key, key);
  decipher.setAutoPadding(true);
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(cipherText, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

async function castleRequest(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { ...API_HEADERS, ...(options.headers || {}) },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`CastleTV HTTP ${res.status}`);
  return res;
}

async function extractCipher(res) {
  const trimmed = (await res.text()).trim();
  if (!trimmed) throw new Error("Empty body");
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed?.data === "string") return parsed.data.trim();
  } catch {
    // raw cipher text
  }
  return trimmed;
}

const unwrap = (obj) =>
  obj && obj.data && typeof obj.data === "object" && !Array.isArray(obj.data) ? obj.data : obj;

async function getSecurityKey() {
  const url = `${CASTLE_BASE}/v0.1/system/getSecurityKey/1?channel=${CHANNEL}&clientType=${CLIENT}&lang=${LANG}`;
  const json = await (await castleRequest(url)).json();
  if (json.code !== 200 || !json.data) throw new Error("Security key failed");
  return json.data;
}

async function searchCastle(secKey, keyword) {
  const params = new URLSearchParams({
    channel: CHANNEL,
    clientType: CLIENT,
    keyword,
    lang: LANG,
    mode: "1",
    packageName: PKG,
    page: "1",
    size: "20",
  });
  const res = await castleRequest(`${CASTLE_BASE}/film-api/v1.1.0/movie/searchByKeyword?${params}`);
  return castleSafeParse(decryptCastle(await extractCipher(res), secKey));
}

async function getCastleDetails(secKey, movieId) {
  const url = `${CASTLE_BASE}/film-api/v1.9.9/movie?channel=${CHANNEL}&clientType=${CLIENT}&lang=${LANG}&movieId=${movieId}&packageName=${PKG}`;
  const res = await castleRequest(url);
  return castleSafeParse(decryptCastle(await extractCipher(res), secKey));
}

async function getVideo(secKey, movieId, episodeId, resolution, languageId) {
  const body = {
    mode: "1",
    appMarket: "GuanWang",
    clientType: CLIENT,
    woolUser: "false",
    apkSignKey: "ED0955EB04E67A1D9F3305B95454FED485261475",
    androidVersion: "13",
    movieId,
    episodeId,
    ...(languageId ? { languageId } : {}),
    isNewUser: "true",
    resolution: String(resolution),
    packageName: PKG,
  };
  const url = `${CASTLE_BASE}/film-api/v2.0.1/movie/getVideo2?clientType=${CLIENT}&packageName=${PKG}&channel=${CHANNEL}&lang=${LANG}`;
  const res = await castleRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return castleSafeParse(decryptCastle(await extractCipher(res), secKey));
}

const RES_LABEL = { 1: "480p", 2: "720p", 3: "1080p", 4: "4K" };

function extractStreamsFromRaw(raw, resolution, language) {
  const data = unwrap(raw);
  if (!data?.videoUrl && !data?.videos?.length) return [];
  const list = data.videos?.length ? data.videos : [{ url: data.videoUrl, resolution }];
  const out = [];
  for (const v of list) {
    const url = v.url || data.videoUrl;
    if (!url) continue;
    const qual = RES_LABEL[Number(v.resolution)] || RES_LABEL[resolution] || "720p";
    out.push({
      url,
      type: /\.m3u8(\?|$)/i.test(url) ? "hls" : "file",
      quality: qual,
      ...(language ? { language } : {}),
      provider: "castletv",
      providerName: "CastleTV",
      headers: PLAYBACK_HEADERS,
    });
  }
  return out;
}

export async function castletvExtract(type, tmdbId, season, episode) {
  try {
    const isTv = type === "tv";
    const meta = await tmdb(`/${isTv ? "tv" : "movie"}/${tmdbId}`);
    const title = meta?.title || meta?.name || "";
    const year = (meta?.release_date || meta?.first_air_date || "").slice(0, 4);
    if (!title) return [];

    const secKey = await getSecurityKey();
    const keyword = year ? `${title} ${year}` : title;
    const searchResult = await searchCastle(secKey, keyword);
    const rows = unwrap(searchResult)?.rows || [];
    if (!rows.length) return [];

    const titleLc = title.toLowerCase();
    const match =
      rows.find((r) => {
        const name = (r.title || r.name || "").toLowerCase();
        return name.includes(titleLc) || titleLc.includes(name);
      }) || rows[0];

    const castleId = String(match.id || match.redirectId || match.redirectIdStr || "");
    if (!castleId) return [];

    let details = await getCastleDetails(secKey, castleId);
    let activeId = castleId;
    if (isTv && season != null) {
      const seasons = unwrap(details)?.seasons || [];
      const seasonEntry = seasons.find((s) => Number(s.number) === Number(season));
      if (seasonEntry?.movieId && String(seasonEntry.movieId) !== castleId) {
        details = await getCastleDetails(secKey, String(seasonEntry.movieId));
        activeId = String(seasonEntry.movieId);
      }
    }

    const episodes = unwrap(details)?.episodes || [];
    const epEntry =
      isTv && episode != null
        ? episodes.find((e) => Number(e.number) === Number(episode))
        : episodes[0];
    const episodeId = epEntry?.id ? String(epEntry.id) : null;
    if (!episodeId) return [];

    const allTracks = epEntry.tracks || [];
    const withVideo = allTracks.filter((t) => t.existIndividualVideo === true);
    const tracks = withVideo.length > 0 ? withVideo : allTracks;
    // Prioritize English / Original tracks first
    tracks.sort((a, b) => {
      const score = (t) => (/eng/i.test(`${t.languageName || ""} ${t.abbreviate || ""}`) ? 0 : 1);
      return score(a) - score(b);
    });

    const seen = new Set();
    const streams = [];
    const pushUnique = (items) => {
      for (const s of items) {
        if (!seen.has(s.url)) {
          seen.add(s.url);
          streams.push(s);
        }
      }
    };

    const formatCastleLang = (rawLang) => {
      const clean = (rawLang || "").trim();
      if (!clean) return "India / Hindi";
      if (/^(hi|hindi|tamil|telugu|bengali|malayalam|kannada|marathi|punjabi|gujarati|urdu|bhojpuri)$/i.test(clean)) {
        return `${clean} (India)`;
      }
      return clean;
    };

    if (tracks.length > 0) {
      const topTracks = tracks.slice(0, 4);
      const jobs = topTracks.flatMap((t) => {
        const langName = formatCastleLang(t.languageName || t.abbreviate);
        return [3, 2].map((res) =>
          getVideo(secKey, activeId, episodeId, res, String(t.languageId)).then((raw) =>
            extractStreamsFromRaw(raw, res, langName),
          ),
        );
      });
      const settled = await Promise.allSettled(jobs);
      for (const r of settled) {
        if (r.status === "fulfilled") pushUnique(r.value);
      }
    }

    if (streams.length === 0) {
      const settled = await Promise.allSettled(
        [3, 2].map((res) =>
          getVideo(secKey, activeId, episodeId, res).then((raw) =>
            extractStreamsFromRaw(raw, res, "India / Hindi"),
          ),
        ),
      );
      for (const r of settled) {
        if (r.status === "fulfilled") pushUnique(r.value);
      }
    }

    return streams.slice(0, 8);
  } catch (err) {
    console.log("[castletv] error:", err?.message || err);
    return [];
  }
}
