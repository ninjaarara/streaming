import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";
import CryptoJS from "crypto-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CB_DIR = path.join(__dirname, "cb-providers");

const loadedProviders = new Map();

function createAxiosShim() {
  async function request(config) {
    const url = typeof config === "string" ? config : config.url;
    const method = (config.method || "GET").toUpperCase();
    const headers = { ...(config.headers || {}) };
    const timeout = Math.min(Number(config.timeout) || 10000, 12000);
    let body;
    if (config.data !== undefined && config.data !== null) {
      if (typeof config.data === "string" || config.data instanceof URLSearchParams || Buffer.isBuffer(config.data)) {
        body = config.data;
      } else {
        body = JSON.stringify(config.data);
        if (!Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) {
          headers["Content-Type"] = "application/json";
        }
      }
    }
    const res = await fetch(url, {
      method,
      headers,
      body,
      redirect: config.maxRedirects === 0 ? "manual" : "follow",
      signal: AbortSignal.timeout(timeout),
    });
    const ct = res.headers.get("content-type") || "";
    const text = await res.text();
    let data = text;
    if (ct.includes("json") || config.responseType === "json") {
      try { data = JSON.parse(text); } catch { data = text; }
    }
    return {
      status: res.status,
      statusText: res.statusText,
      headers: Object.fromEntries(res.headers.entries()),
      data,
      config,
    };
  }
  request.get = (url, cfg = {}) => request({ ...cfg, url, method: "GET" });
  request.post = (url, data, cfg = {}) => request({ ...cfg, url, data, method: "POST" });
  request.head = (url, cfg = {}) => request({ ...cfg, url, method: "HEAD" });
  request.create = (defaults = {}) => {
    const inst = (cfg) => request({ ...defaults, ...(typeof cfg === "string" ? { url: cfg } : cfg), headers: { ...(defaults.headers || {}), ...(cfg?.headers || {}) } });
    inst.get = (url, cfg = {}) => inst({ ...cfg, url, method: "GET" });
    inst.post = (url, data, cfg = {}) => inst({ ...cfg, url, data, method: "POST" });
    inst.head = (url, cfg = {}) => inst({ ...cfg, url, method: "HEAD" });
    return inst;
  };
  return request;
}

const axiosShim = createAxiosShim();

function loadCbProvider(filename) {
  if (loadedProviders.has(filename)) return loadedProviders.get(filename);
  const fullPath = path.join(CB_DIR, filename);
  const code = fs.readFileSync(fullPath, "utf8");
  const mod = { exports: {} };
  const customRequire = (name) => {
    if (name === "cheerio-without-node-native" || name === "cheerio") return cheerio;
    if (name === "axios") return axiosShim;
    if (name === "crypto-js" || name.endsWith("/crypto-js")) return CryptoJS;
    throw new Error(`Unsupported require in cb-provider ${filename}: ${name}`);
  };
  const noop = () => {};
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: customRequire,
    console: { log: noop, warn: noop, error: noop, info: noop, debug: noop },
    fetch,
    URL,
    URLSearchParams,
    Headers,
    AbortController,
    AbortSignal,
    setTimeout,
    clearTimeout,
    Buffer,
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
    process,
    crypto,
  };
  sandbox.globalThis = sandbox;
  sandbox.global = sandbox;
  vm.runInNewContext(code, sandbox, { filename });
  const fn = mod.exports?.getStreams || sandbox.getStreams;
  if (typeof fn !== "function") {
    throw new Error(`cb-provider ${filename} did not export getStreams`);
  }
  loadedProviders.set(filename, fn);
  return fn;
}

function parseQuality(rawQuality, title) {
  const combined = `${rawQuality || ""} ${title || ""}`;
  if (/\b(2160p?|4k|uhd)\b/i.test(combined)) return "2160p";
  if (/\b1440p?\b/i.test(combined)) return "1440p";
  if (/\b1080p?\b/i.test(combined)) return "1080p";
  if (/\b720p?\b/i.test(combined)) return "720p";
  if (/\b480p?\b/i.test(combined)) return "480p";
  if (/\b360p?\b/i.test(combined)) return "360p";
  return "";
}

function parseLanguage(title) {
  const text = String(title || "");
  if (/\b(dual\s*audio|multi\s*audio)\b/i.test(text) && /\b(eng|english)\b/i.test(text)) return "English";
  const match = text.match(/\b(Hindi|Tamil|Telugu|Bengali|Malayalam|Kannada|Marathi|Punjabi|Indonesian|Japanese|Korean|Spanish|French)\b/i);
  if (match) {
    const lang = match[1];
    return lang.charAt(0).toUpperCase() + lang.slice(1).toLowerCase();
  }
  return "";
}

function parseStreamMeta(title, url, rawSize) {
  const text = `${title || ""} ${url || ""}`;
  const meta = {};
  if (/\bREMUX\b/i.test(text)) meta.releaseType = "REMUX";
  else if (/\bBlu-?Ray|BDRip|BRRip\b/i.test(text)) meta.releaseType = "BluRay";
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
  else if (/\b(H\.?264|x264|AVC)\b/i.test(text)) meta.codec = "H.264";

  if (/\bAtmos\b/i.test(text)) meta.audio = "Dolby Atmos";
  else if (/\b(DDP|DD\+|EAC3)[\s._-]*(5\.1|7\.1)?\b/i.test(text)) meta.audio = /\b7\.1\b/.test(text) ? "Dolby Digital+ 7.1" : "Dolby Digital+ 5.1";
  else if (/\b(DD5\.1|AC3|Dolby[\s._-]*Digital)\b/i.test(text)) meta.audio = "Dolby Digital 5.1";
  else if (/\bDTS-?HD\b/i.test(text)) meta.audio = "DTS-HD";
  else if (/\bDTS\b/i.test(text)) meta.audio = "DTS";
  else if (/\b5\.1\b/.test(text)) meta.audio = "5.1";

  const sizeMatch = String(rawSize || title || "").match(/(\d+(?:\.\d+)?)\s*(GB|MB)/i);
  if (sizeMatch) meta.sizeLabel = `${sizeMatch[1]} ${sizeMatch[2].toUpperCase()}`;

  return Object.keys(meta).length ? meta : undefined;
}

function normalizeCbStreams(rawList, options = {}) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const out = [];
  for (const item of rawList) {
    const url = typeof item?.url === "string" ? item.url.trim() : "";
    if (!url || !/^https?:\/\//i.test(url)) continue;
    // Skip torrents/magnets and known promo/ad video paths
    if (/^magnet:/i.test(url) || /aoneroom\.com\/other\//i.test(url)) continue;
    if (seen.has(url)) continue;
    seen.add(url);

    const isHls = /\.m3u8(\?|$)/i.test(url) || item.type === "hls";
    const isMkv = !isHls && (/\.mkv(\?|$)/i.test(url) || item.type === "mkv");
    const title = `${item.name || ""} ${item.title || ""}`.trim();
    const quality = parseQuality(item.quality, title);
    const language = parseLanguage(title) || options.defaultLanguage || "";
    const meta = parseStreamMeta(title, url, item.size);
    const headers = item.headers && typeof item.headers === "object" ? item.headers : undefined;

    out.push({
      ...(options.providerId ? { provider: options.providerId } : {}),
      url,
      type: isHls ? "hls" : isMkv ? "mkv" : "file",
      ...(quality ? { quality } : {}),
      ...(language ? { language } : {}),
      ...(meta ? { meta } : {}),
      ...(headers && Object.keys(headers).length ? { headers } : {}),
    });
  }
  return out;
}

export function createCbExtractor(filename, supportedTypes = ["movie", "tv"], options = {}) {
  const providerId = options.providerId || path.basename(filename, ".js");
  return async function cbExtract(type, tmdbId, season, episode) {
    if (!supportedTypes.includes(type)) return [];
    const getStreams = loadCbProvider(filename);
    const mediaType = type === "tv" ? "tv" : "movie";
    const result = await getStreams(String(tmdbId), mediaType, season, episode);
    return normalizeCbStreams(result, { ...options, providerId });
  };
}
