import type { NormalizedSource } from "../types/source.types"

export function qualityScore(quality: string): number {
    const lower = (quality || "").toLowerCase()
    if (lower === "4k" || lower.includes("2160")) return 2160
    const parsed = parseInt(lower, 10)
    if (Number.isFinite(parsed) && parsed > 0) return parsed
    // Unknown adaptive HLS "auto" ranks below confirmed 720p/1080p/2160p streams
    if (lower === "auto") return 600
    return 0
}

const INDIAN_LANG_RE = /\b(india|hindi|tamil|telugu|bengali|malayalam|kannada|marathi|punjabi|gujarati|urdu|bhojpuri)\b/i
const INDIAN_ISO_CODES = new Set(["hi", "ta", "te", "bn", "ml", "kn", "mr", "pa", "gu", "ur"])
const ORIG_LANG_PATTERNS: Record<string, RegExp> = {
    en: /\b(en|eng|english)\b/i,
    ja: /\b(ja|jp|jpn|japanese)\b/i,
    ko: /\b(ko|kr|kor|korean)\b/i,
    id: /\b(id|ind|indonesia|indonesian)\b/i,
    zh: /\b(zh|cn|chinese|mandarin|cantonese)\b/i,
    es: /\b(es|spa|spanish|español|castellano)\b/i,
    fr: /\b(fr|fra|french)\b/i,
    de: /\b(de|ger|german)\b/i,
    it: /\b(it|ita|italian)\b/i,
    pt: /\b(pt|por|portuguese)\b/i,
    ru: /\b(ru|rus|russian)\b/i,
    th: /\b(th|tha|thai)\b/i,
    vi: /\b(vi|vie|vietnamese)\b/i,
    hi: /\b(hi|hin|hindi)\b/i,
    ta: /\b(ta|tam|tamil)\b/i,
    te: /\b(te|tel|telugu)\b/i,
}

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

function matchesOriginalLanguage(source: NormalizedSource, originalLanguage?: string): boolean {
    if (!originalLanguage || !source.audioTracks?.length) return false
    const code = originalLanguage.toLowerCase().split("-")[0]
    const pattern = ORIG_LANG_PATTERNS[code]
    if (!pattern) return false
    return source.audioTracks.some((t) => pattern.test(`${t.label || ""} ${t.language || ""}`))
}

export function isOriginalSource(source: NormalizedSource, originalLanguage?: string): boolean {
    if (isLk21SubIndoSource(source)) return true
    if (matchesOriginalLanguage(source, originalLanguage)) return true
    if (isIndianAudioSource(source)) return false
    return !source.audioTracks || source.audioTracks.length === 0
}

export function isDubbedSource(source: NormalizedSource, originalLanguage?: string): boolean {
    return !isOriginalSource(source, originalLanguage) && Boolean(source.audioTracks?.[0]?.label?.trim())
}

export function getOrderedFallbackSources(sources: NormalizedSource[], originalLanguage?: string): NormalizedSource[] {
    if (sources.length <= 1) return [...sources]

    const origCode = (originalLanguage || "").toLowerCase().split("-")[0]
    const isIndianTitle = INDIAN_ISO_CODES.has(origCode)

    const sortByBest = (list: NormalizedSource[]) =>
        [...list].sort((a, b) => {
            const diff = qualityScore(b.quality) - qualityScore(a.quality)
            if (diff !== 0) return diff
            return Number(b.type === "hls") - Number(a.type === "hls")
        })

    const pureOriginals: NormalizedSource[] = []
    const subIndos: NormalizedSource[] = []
    const dubs: NormalizedSource[] = []

    for (const s of sources) {
        if (isDubbedSource(s, originalLanguage)) {
            dubs.push(s)
        } else if (isLk21SubIndoSource(s)) {
            subIndos.push(s)
        } else {
            pureOriginals.push(s)
        }
    }

    const nonIndianDubs = !isIndianTitle ? dubs.filter((s) => !isIndianAudioSource(s)) : dubs
    const indianDubs = !isIndianTitle ? dubs.filter((s) => isIndianAudioSource(s)) : []

    return [
        ...sortByBest(pureOriginals),
        ...sortByBest(subIndos),
        ...sortByBest(nonIndianDubs),
        ...sortByBest(indianDubs),
    ]
}

export function getPreferredSource(sources: NormalizedSource[], originalLanguage?: string): NormalizedSource | undefined {
    if (sources.length === 0) return undefined
    // Always aligned with Server A in PlayerSettings: pure Original (4K HLS > 4K file > 1080p HLS > ...),
    // falling back to Sub Indo and then non-Indian dubs only if no pure Original stream exists.
    return getOrderedFallbackSources(sources, originalLanguage)[0]
}

export function isHls(url: string): boolean {
    return url.includes(".m3u8")
}

export function isDash(url: string): boolean {
    return url.includes(".mpd")
}
