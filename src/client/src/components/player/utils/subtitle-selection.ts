import type { NormalizedSource, NormalizedSubtitle } from "../types/source.types"

const TRAILER = /\b(trailer|teaser|tv[ ._-]*spot|special[ ._-]*look)\b/i

export function isTrailerSubtitle(subtitle: NormalizedSubtitle): boolean {
    return TRAILER.test(subtitle.label)
}

/** The final cue is only an estimate; credits and extra scenes may have no dialogue. */
export function chooseByDuration(subtitles: NormalizedSubtitle[], endTimes: ReadonlyMap<string, number>, duration: number, language: string): NormalizedSubtitle | undefined {
    if (!Number.isFinite(duration) || duration <= 0) return undefined
    const candidates = subtitles.filter((sub) => {
        const end = endTimes.get(sub.url)
        const sameLanguage = (sub.language || "").toLowerCase().split("-")[0] === language.toLowerCase().split("-")[0]
        return sameLanguage && !isTrailerSubtitle(sub) && sub.match !== "fps_mismatch" && end !== undefined && end >= duration - 90 && end <= duration + 10
    })
    const matchScore = (sub: NormalizedSubtitle) => sub.match === "release_match" ? 0 : sub.match === "fps_match" ? 1 : 2
    return candidates.reduce<NormalizedSubtitle | undefined>((best, sub) => {
        if (!best || matchScore(sub) < matchScore(best)) return sub
        if (matchScore(sub) > matchScore(best)) return best
        return Math.abs(duration - endTimes.get(sub.url)!) < Math.abs(duration - endTimes.get(best.url)!) ? sub : best
    }, undefined)
}

export function subtitlesForSource(source: NormalizedSource | undefined, fallback: NormalizedSubtitle[]): NormalizedSubtitle[] {
    return source?.subtitles ?? fallback
}

export function chooseSubtitle(source: NormalizedSource | undefined, fallback: NormalizedSubtitle[], preferredLanguage = "id"): NormalizedSubtitle | undefined {
    const candidates = subtitlesForSource(source, fallback).filter((sub) => !isTrailerSubtitle(sub) && sub.match !== "fps_mismatch")
    const score = (sub: NormalizedSubtitle) => {
        const language = (sub.language || "").toLowerCase().split("-")[0]
        const preferred = language === preferredLanguage || (!language && preferredLanguage === "id" && /\bindonesian\b/i.test(sub.label))
        const match = sub.match === "release_match" ? 0 : sub.match === "fps_match" ? 1 : 2
        return (preferred ? 0 : 10) + match
    }
    return candidates.reduce<NormalizedSubtitle | undefined>((best, sub) => !best || score(sub) < score(best) ? sub : best, undefined)
}
