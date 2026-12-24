import type { Source, SourceResponse, SourceType, StreamMeta, Subtitle, SubtitleFormat } from "../types/streaming.types"

type LightweightSubtitle = {
    url: string
    language?: string
    label?: string
    format?: string
    releases?: string[]
    fps?: number | null
    match?: Subtitle["match"]
}

type LightweightStream = {
    provider?: string
    providerName?: string
    type?: string
    url: string
    language?: string | null
    quality?: string | null
    qualities?: Array<{ label?: string; resolution?: string | null } | string>
    subtitles?: LightweightSubtitle[]
    subtitles_status?: string
    size_bytes?: number
    meta?: StreamMeta
}

type LightweightStreamPayload = {
    success?: boolean
    error?: string
    data?: {
        streams?: LightweightStream[]
        sources?: LightweightStream[]
        subtitles?: LightweightSubtitle[]
        sources_status?: string
        subtitles_status?: string
    }
}

const STREAMING_API_BASE = (import.meta.env?.VITE_LIGHTWEIGHT_API_URL as string | undefined)?.replace(/\/$/, "") ?? ""

// Country flag per audio language so viewers can tell dubs apart (US, India, etc.).
const LANGUAGE_FLAGS: Record<string, string> = {
    en: "🇺🇸", hi: "🇮🇳", ta: "🇮🇳", te: "🇮🇳", ml: "🇮🇳", kn: "🇮🇳", bn: "🇧🇩",
    ja: "🇯🇵", ko: "🇰🇷", zh: "🇨🇳", id: "🇮🇩", ms: "🇲🇾", es: "🇪🇸", fr: "🇫🇷",
    de: "🇩🇪", pt: "🇧🇷", ru: "🇷🇺", ar: "🇸🇦", th: "🇹🇭", tr: "🇹🇷", vi: "🇻🇳",
    fil: "🇵🇭", tl: "🇵🇭", it: "🇮🇹",
}

// Country flags for KNOWN provider origins (the provider name itself stays hidden —
// viewers only see "Server X 🇯🇵"). Providers we can't attribute confidently get no flag.
const PROVIDER_COUNTRY: Array<[RegExp, string]> = [
    [/otakudesu/i, "🇮🇩"],
    [/lk21|layarkaca|indoxii|indoxxi/i, "🇮🇩"],
    [/pusatfilm/i, "🇮🇩"],
    [/fsharetv|phim/i, "🇻🇳"],
    [/cuevana/i, "🇲🇽"],
    [/vidzee|netmirror|castletv|primewire/i, "🇮🇳"],
    [/vidlink|vidrock|vidsrc|superembed|2embed|vidjoy/i, "🇺🇸"],
    [/animeonsen|zawa|zunime/i, "🇯🇵"],
]

function providerFlag(stream: LightweightStream): string {
    const name = `${stream.providerName || ""} ${stream.provider || ""}`
    for (const [pattern, flag] of PROVIDER_COUNTRY) {
        if (pattern.test(name)) return flag
    }
    return ""
}

function languageFlag(stream: LightweightStream): string {
    const direct = stream.language ? LANGUAGE_FLAGS[stream.language.toLowerCase().split("-")[0]] : undefined
    if (direct) return direct
    // Fall back to hints inside the upstream provider name ("Acme Hindi", "castellano").
    const name = (stream.providerName || stream.provider || "").toLowerCase()
    for (const [hint, flag] of [["hindi", "🇮🇳"], ["tamil", "🇮🇳"], ["telugu", "🇮🇳"], ["castellano", "🇪🇸"], ["español", "🇪🇸"], ["spanish", "🇪🇸"], ["japanese", "🇯🇵"], ["korean", "🇰🇷"], ["mandarin", "🇨🇳"], ["portug", "🇧🇷"], ["russian", "🇷🇺"], ["indonesia", "🇮🇩"], ["bahasa", "🇮🇩"], ["malay", "🇲🇾"], ["thai", "🇹🇭"], ["turkish", "🇹🇷"], ["arabic", "🇸🇦"]] as const) {
        if (name.includes(hint)) return flag
    }
    return ""
}

function resolveMediaUrl(url: string): string {
    if (!url) return url
    if (/^https?:\/\//i.test(url)) return url
    return `${STREAMING_API_BASE}${url.startsWith("/") ? url : `/${url}`}`
}

function normalizeSourceType(type?: string, url?: string): SourceType {
    const lower = (type ?? "").toLowerCase()
    if (lower === "mkv" || /\.mkv(\?|$)/i.test(url ?? "")) return "mkv" as SourceType
    if (lower === "mp4" || lower === "file") return "mp4" as SourceType
    if (lower === "hls" || lower === "m3u8" || url?.includes(".m3u8")) return "hls" as SourceType
    return "hls" as SourceType
}

function extractQuality(stream: LightweightStream): string {
    let bestHeight = 0
    let bestLabel = ""
    const consider = (raw?: string | null) => {
        if (!raw || raw === "auto") return
        const lower = raw.toLowerCase()
        if (lower === "4k" || lower.includes("2160") || lower.includes("3840")) {
            if (2160 > bestHeight) { bestHeight = 2160; bestLabel = "2160p" }
            return
        }
        const parsed = parseInt(lower, 10)
        if (Number.isFinite(parsed) && parsed > bestHeight) {
            bestHeight = parsed
            bestLabel = `${parsed}p`
        }
    }
    consider(stream.quality)
    if (Array.isArray(stream.qualities)) {
        for (const q of stream.qualities) {
            consider(typeof q === "string" ? q : q?.label || q?.resolution)
        }
    }
    if (bestLabel) return bestLabel
    if (stream.quality && stream.quality !== "auto") return stream.quality
    return "auto"
}

function mapPayloadToSourceResponse(payload: LightweightStreamPayload): SourceResponse {
    const rawStreams = payload.data?.streams ?? payload.data?.sources ?? []
    const mapSubtitle = (sub: LightweightSubtitle): Subtitle => {
        // Drop low-quality release tokens from subtitle labels (e.g. " - HDCAM", "HQCAM", "HDTS") — noise only.
        const release = sub.releases?.[0]?.replace(/\b(HQ|HD)?CAM(rip)?\b|\bHDTS\b|\bTS\b|\bCAM\b/gi, "").replace(/\s*[-–|/]\s*/g, " ").trim()
        return {
            url: resolveMediaUrl(sub.url),
            label: `${sub.label || sub.language || "Subtitle"}${release ? ` - ${release}` : ""}`,
            format: ((sub.format || "vtt").toLowerCase() as SubtitleFormat),
            language: sub.language,
            match: sub.match,
        }
    }
    const allMapped: Source[] = rawStreams
        .filter((s) => Boolean(s?.url))
        .map((stream, index) => ({
            url: resolveMediaUrl(stream.url),
            type: normalizeSourceType(stream.type, stream.url),
            quality: extractQuality(stream),
            provider: {
                id: "lightweight",
                // Hide upstream provider names — generic labels only. Flag = the
                // provider's country of origin when known, else the audio language.
                name: `Server ${String.fromCharCode(65 + (index % 26))} ${providerFlag(stream) || languageFlag(stream)}`.trimEnd(),
            },
            audioTracks: stream.language ? [{ language: stream.language, label: stream.language }] : [],
            subtitles: (stream.subtitles ?? payload.data?.subtitles ?? []).filter((sub) => Boolean(sub?.url)).map(mapSubtitle),
            ...(typeof stream.size_bytes === "number" && stream.size_bytes > 0 ? { sizeBytes: stream.size_bytes } : {}),
            ...(stream.meta ? { meta: stream.meta } : {}),
        }))

    // Keep browser streaming strictly playable (no raw MKV), while Downloads ONLY lists
    // direct downloadable video files (.mkv / .mp4) — never .m3u8 playlists.
    const sources = allMapped.filter((s) => s.type !== "mkv")
    const downloads = allMapped.filter((s) => s.type === "mp4" || s.type === "mkv")

    const seenSubUrls = new Set<string>()
    const subtitles: Subtitle[] = []
    const collectSubs = (list?: LightweightSubtitle[]) => {
        if (!Array.isArray(list)) return
        for (const sub of list) {
            if (!sub?.url) continue
            const resolved = resolveMediaUrl(sub.url)
            if (seenSubUrls.has(resolved)) continue
            seenSubUrls.add(resolved)
            subtitles.push(mapSubtitle(sub))
        }
    }

    for (const stream of rawStreams) {
        collectSubs(stream.subtitles)
    }
    collectSubs(payload.data?.subtitles)

    return {
        sources,
        downloads,
        subtitles,
        sourcesStatus: payload.data?.sources_status === "collecting" ? "collecting" : "complete",
    } as SourceResponse
}

async function fetchStreamOnce(path: string, signal?: AbortSignal): Promise<SourceResponse> {
    const response = await fetch(`${STREAMING_API_BASE}${path}`, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal,
    })

    let payload: LightweightStreamPayload | null = null
    try {
        payload = (await response.json()) as LightweightStreamPayload
    } catch {
        payload = null
    }

    if (!response.ok) {
        throw new Error(payload?.error || `Streaming API error (${response.status})`)
    }

    if (!payload?.data || payload.error) {
        throw new Error(payload?.error || "Invalid streaming response")
    }

    return mapPayloadToSourceResponse(payload)
}

async function fetchStreamWithPolling(path: string, signal?: AbortSignal): Promise<SourceResponse> {
    // The engine can collect providers for up to 60 seconds.
    const maxAttempts = 45
    let lastMapped: SourceResponse = { sources: [], subtitles: [] } as SourceResponse

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const response = await fetch(`${STREAMING_API_BASE}${path}`, {
            method: "GET",
            headers: { Accept: "application/json" },
            signal,
        })

        if (response.status === 503 && attempt < 4) {
            const seconds = Math.min(10, Math.max(2, Number(response.headers.get("Retry-After")) || 5))
            await new Promise<void>((resolve, reject) => {
                if (signal?.aborted) { reject(signal.reason); return }
                const onAbort = () => { clearTimeout(timer); reject(signal?.reason) }
                const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve() }, seconds * 1000 + Math.random() * 500)
                signal?.addEventListener("abort", onAbort, { once: true })
            })
            continue
        }

        let payload: LightweightStreamPayload | null = null
        try {
            payload = (await response.json()) as LightweightStreamPayload
        } catch {
            payload = null
        }

        if (!response.ok) {
            throw new Error(payload?.error || `Streaming API error (${response.status})`)
        }

        if (!payload?.data || payload.error) throw new Error(payload?.error || "Invalid streaming response")
        const mapped = mapPayloadToSourceResponse(payload)
        lastMapped = mapped

        const isCollecting = payload?.data?.sources_status === "collecting"
        // If backend is still collecting and we only have 0-1 sources (often a fast English dub),
        // wait one short cycle so native-language anime/Asian providers can finish arriving.
        if (!isCollecting || mapped.sources.length >= 2 || (mapped.sources.length > 0 && attempt >= 2)) {
            break
        }

        if (attempt + 1 < maxAttempts) await new Promise((resolve) => setTimeout(resolve, 1500))
    }

    return lastMapped
}

type DedicatedDownloadsPayload = {
    source?: string
    folder?: string | null
    files?: Array<LightweightStream & { filename?: string }>
}

async function fetchDedicatedDownloads(path: string, signal?: AbortSignal): Promise<{ folder: string | null; files: Source[] }> {
    const response = await fetch(`${STREAMING_API_BASE}${path}`, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal,
    })
    if (!response.ok) return { folder: null, files: [] }
    const payload = (await response.json()) as DedicatedDownloadsPayload
    const rawFiles = Array.isArray(payload?.files) ? payload.files : []
    const files: Source[] = rawFiles
        .filter((f) => Boolean(f?.url))
        .map((file, index) => ({
            url: file.url,
            type: normalizeSourceType(file.type, file.url),
            quality: extractQuality(file),
            provider: {
                id: "dahmermovies",
                name: `Mirror ${index + 1}`,
            },
            audioTracks: file.language ? [{ language: file.language, label: file.language }] : [],
            subtitles: [],
            ...(typeof file.size_bytes === "number" && file.size_bytes > 0 ? { sizeBytes: file.size_bytes } : {}),
            ...(file.meta ? { meta: file.meta } : {}),
        }))
    return {
        folder: typeof payload?.folder === "string" && payload.folder ? payload.folder : null,
        files,
    }
}

export const lightweightStreamingService = {
    getMovieSources: async (id: string, signal?: AbortSignal): Promise<SourceResponse> => {
        return fetchStreamWithPolling(`/api/v1/streaming/movie/${encodeURIComponent(id)}/stream`, signal)
    },

    getTvSources: async (id: string, season: number, episode: number, signal?: AbortSignal): Promise<SourceResponse> => {
        return fetchStreamWithPolling(`/api/v1/streaming/tv/${encodeURIComponent(id)}/season/${season}/episode/${episode}/stream`, signal)
    },

    refreshMovieSources: async (id: string, signal?: AbortSignal): Promise<SourceResponse> => {
        return fetchStreamOnce(`/api/v1/streaming/movie/${encodeURIComponent(id)}/stream`, signal)
    },

    refreshTvSources: async (id: string, season: number, episode: number, signal?: AbortSignal): Promise<SourceResponse> => {
        return fetchStreamOnce(`/api/v1/streaming/tv/${encodeURIComponent(id)}/season/${season}/episode/${episode}/stream`, signal)
    },

    getMovieDownloads: async (id: string, signal?: AbortSignal): Promise<{ folder: string | null; files: Source[] }> => {
        return fetchDedicatedDownloads(`/api/v1/downloads/movie/${encodeURIComponent(id)}`, signal)
    },

    getTvDownloads: async (id: string, season: number, episode: number, signal?: AbortSignal): Promise<{ folder: string | null; files: Source[] }> => {
        return fetchDedicatedDownloads(`/api/v1/downloads/tv/${encodeURIComponent(id)}/${season}/${episode}`, signal)
    },
}
