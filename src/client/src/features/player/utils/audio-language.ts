import type { NormalizedSource } from "../types/source.types"
import { isIndianAudioSource, isLk21SubIndoSource, isOriginalSource, qualityScore } from "./playback"

export const LANGUAGE_ALIASES: Record<string, string[]> = {
    ko: ["ko", "kor", "korean", "한국어"],
    ja: ["ja", "jpn", "japanese", "日本語"],
    en: ["en", "eng", "english"],
    id: ["id", "ind", "indonesian", "bahasa indonesia"],
    es: ["es", "spa", "spanish", "español", "espanol"],
    fr: ["fr", "fra", "fre", "french", "français"],
    de: ["de", "deu", "ger", "german", "deutsch"],
    it: ["it", "ita", "italian", "italiano"],
    pt: ["pt", "por", "portuguese", "português"],
    zh: ["zh", "zho", "chi", "chinese", "mandarin", "cantonese", "中文"],
    hi: ["hi", "hin", "hindi", "हिन्दी"],
    th: ["th", "tha", "thai", "ไทย"],
    vi: ["vi", "vie", "vietnamese"],
    ru: ["ru", "rus", "russian", "русский"],
    tr: ["tr", "tur", "turkish", "türkçe"],
    ar: ["ar", "ara", "arabic"],
    ta: ["ta", "tam", "tamil"],
    te: ["te", "tel", "telugu"],
}

export function matchesLanguage(lang?: string, name?: string, originalLanguage?: string): boolean {
    if (!originalLanguage) return false
    const code = originalLanguage.toLowerCase().split("-")[0]
    const aliases = LANGUAGE_ALIASES[code] ?? [code]

    const langToken = (lang || "").toLowerCase().split("-")[0]
    const nameLower = (name || "").toLowerCase()
    if (langToken && aliases.includes(langToken)) return true
    return aliases.some((alias) => alias.length >= 3 && nameLower.includes(alias))
}

export function findOriginalAudioTrackIndex(tracks: { lang?: string; name?: string }[], originalLanguage?: string): number {
    if (!originalLanguage || tracks.length === 0) return -1
    return tracks.findIndex((track) => matchesLanguage(track.lang, track.name, originalLanguage))
}

function manifestHasOriginalAudio(manifestText: string, originalLanguage: string): boolean {
    const lines = manifestText.split("\n")
    for (const line of lines) {
        if (!line.startsWith("#EXT-X-MEDIA:TYPE=AUDIO")) continue
        const lang = line.match(/LANGUAGE="([^"]+)"/i)?.[1]
        const name = line.match(/NAME="([^"]+)"/i)?.[1]
        if (matchesLanguage(lang, name, originalLanguage)) return true
    }
    return false
}

/**
 * For non-English titles, quickly inspect the top original HLS manifests in parallel
 * and prefer a source that actually embeds an audio track matching `originalLanguage`.
 */
export async function findSourceWithOriginalAudio(
    sources: NormalizedSource[],
    originalLanguage?: string
): Promise<NormalizedSource | undefined> {
    if (!originalLanguage) return undefined
    const code = originalLanguage.toLowerCase().split("-")[0]

    // 0. Prioritize LK21 (Original audio + Sub Indo) only when no higher-resolution (e.g. 1080p/4K)
    //    original stream is available, so we never downgrade 1080p/4K to 720p hardsub.
    if (code !== "ja") {
        const lk21 = sources.find(isLk21SubIndoSource)
        if (lk21) {
            const bestOriginalQuality = sources
                .filter((s) => isOriginalSource(s, originalLanguage))
                .reduce((max, s) => Math.max(max, qualityScore(s.quality)), 0)
            if (qualityScore(lk21.quality) >= bestOriginalQuality) {
                return lk21
            }
        }
    }

    if (code === "en") return undefined

    const isIndianTitle = ["hi", "ta", "te", "bn", "ml", "kn", "mr", "pa", "gu", "ur"].includes(code)
    const eligible = isIndianTitle ? sources : sources.filter((s) => !isIndianAudioSource(s))

    // 1. Prefer sources explicitly tagged with the original language (e.g. "Japanese" for "ja"),
    //    sorted by highest quality first so we immediately pick native Japanese/Korean/etc. audio
    //    instead of untagged English-dubbed streams.
    const explicitMatches = eligible
        .filter((s) => s.audioTracks?.some((t) => matchesLanguage(t.language, t.label, originalLanguage)))
        .sort((a, b) => {
            const qa = parseInt(a.quality || "0", 10) || (a.quality === "auto" ? 900 : 0)
            const qb = parseInt(b.quality || "0", 10) || (b.quality === "auto" ? 900 : 0)
            return qb - qa
        })

    if (explicitMatches.length > 0) {
        return explicitMatches[0]
    }

    // 2. Otherwise probe top untagged HLS manifests in parallel for embedded original-language audio tracks
    const hlsCandidates = eligible.filter((s) => s.type === "hls" && isOriginalSource(s)).slice(0, 5)
    if (hlsCandidates.length > 0) {
        const checks = await Promise.allSettled(
            hlsCandidates.map(async (source) => {
                const controller = new AbortController()
                const timer = window.setTimeout(() => controller.abort(), 2500)
                try {
                    const res = await fetch(source.url, { signal: controller.signal })
                    if (!res.ok) return null
                    const text = await res.text()
                    return manifestHasOriginalAudio(text, originalLanguage) ? source : null
                } catch {
                    return null
                } finally {
                    window.clearTimeout(timer)
                }
            })
        )

        for (const r of checks) {
            if (r.status === "fulfilled" && r.value) {
                return r.value
            }
        }
    }

    return undefined
}
