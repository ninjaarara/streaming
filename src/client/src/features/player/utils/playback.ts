import type { NormalizedSource } from "../types/source.types"

function qualityScore(quality: string): number {
    const lower = (quality || "").toLowerCase()
    if (lower === "4k" || lower.includes("2160")) return 2160
    const parsed = parseInt(lower, 10)
    if (Number.isFinite(parsed) && parsed > 0) return parsed
    // Adaptive HLS "auto" streams typically include 720p/1080p variants
    if (lower === "auto") return 900
    return 0
}

const INDIAN_LANG_RE = /\b(india|hindi|tamil|telugu|bengali|malayalam|kannada|marathi|punjabi|gujarati|urdu|bhojpuri)\b/i
const INDIAN_ISO_CODES = new Set(["hi", "ta", "te", "bn", "ml", "kn", "mr", "pa", "gu", "ur"])

export function isLk21SubIndoSource(source: NormalizedSource): boolean {
    return (
        source.audioTracks?.some((t) => /sub\s*indo|lk21/i.test(`${t.label || ""} ${t.language || ""}`)) ?? false
    )
}

export function isIndianAudioSource(source: NormalizedSource): boolean {
    return (
        source.audioTracks?.some((t) => INDIAN_LANG_RE.test(`${t.label || ""} ${t.language || ""}`)) ?? false
    )
}

export function isOriginalSource(source: NormalizedSource): boolean {
    if (isLk21SubIndoSource(source)) return true
    if (isIndianAudioSource(source)) return false
    return !source.audioTracks || source.audioTracks.length === 0
}

export function isDubbedSource(source: NormalizedSource): boolean {
    return !isOriginalSource(source) && Boolean(source.audioTracks?.[0]?.label?.trim())
}

export function getPreferredSource(sources: NormalizedSource[], originalLanguage?: string): NormalizedSource | undefined {
    if (sources.length === 0) return undefined

    const origCode = (originalLanguage || "").toLowerCase().split("-")[0]
    const isIndianTitle = INDIAN_ISO_CODES.has(origCode)

    // 0. If a healthy 4K (2160p) Original stream is available, prefer it immediately
    const fourKOriginals = sources.filter((s) => isOriginalSource(s) && qualityScore(s.quality) >= 2160)
    if (fourKOriginals.length > 0) {
        return fourKOriginals.find((s) => s.type === "hls") ?? fourKOriginals[0]
    }

    // 1. LK21 (Original audio + synced Sub Indo) is preferred only when its own
    //    quality is decent — its streams are often low-res CAM rips that stall;
    //    otherwise the viewer starts on a dead/bad server while a healthy 1080p
    //    source exists.
    if (origCode !== "ja") {
        const lk21 = sources.find(isLk21SubIndoSource)
        if (lk21 && qualityScore(lk21.quality) >= 720) return lk21
    }

    // 2. For non-Indian titles, never start with Indian-dubbed streams if any other stream exists
    const nonIndianPool = !isIndianTitle ? sources.filter((s) => !isIndianAudioSource(s)) : sources
    const safePool = nonIndianPool.length > 0 ? nonIndianPool : sources

    // 3. Always prefer Original audio streams over dubbed streams by default
    const originals = safePool.filter(isOriginalSource)
    const pool = originals.length > 0 ? originals : safePool

    const sorted = [...pool].sort((a, b) => qualityScore(b.quality) - qualityScore(a.quality))

    // Prefer HLS for adaptive streaming if available
    const hls = sorted.find((s) => s.type === "hls")
    if (hls) return hls

    return sorted[0]
}

export function isHls(url: string): boolean {
    return url.includes(".m3u8")
}

export function isDash(url: string): boolean {
    return url.includes(".mpd")
}
