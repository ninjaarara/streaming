import type { NormalizedSource, NormalizedSubtitle } from "../types/source.types"

const TRAILER = /(?:^|[^a-z0-9])(trailer|teaser|tv[ ._-]*spot|special[ ._-]*look)(?=$|[^a-z0-9])/i

export function isTrailerSubtitle(subtitle: NormalizedSubtitle): boolean {
    return TRAILER.test(subtitle.label)
}

export function eligibleSubtitle(sub: NormalizedSubtitle, season?: number, episode?: number, manual = false) {
    if (!sub.url || isTrailerSubtitle(sub) || (!manual && sub.match === "fps_mismatch")) return false
    const tag = sub.label.match(/(?:^|[^a-z0-9])(?:s(\d{1,3})[ ._-]*e|(\d{1,2})x)(\d{1,3})(?!\d)/i)
    if (!tag) return true
    return Number(tag[1] ?? tag[2]) === season && Number(tag[3]) === episode
}

export function subtitleLanguage(sub: NormalizedSubtitle) {
    const language = sub.language?.toLowerCase().split(/[-_]/)[0]
    if (language === "in") return "id" // legacy ISO 639-1 code for Indonesian
    if (language && language !== "und") return language
    return /\b(indo(nesia|nesian)?|bahasa)\b/i.test(sub.label) ? "id" : "und"
}

export function languageKey(sub: NormalizedSubtitle) {
    const tag = sub.language?.toLowerCase().replaceAll("_", "-")
    return tag && tag !== "und" ? tag : sub.label.split(" - ")[0].trim().toLowerCase()
}

export function declaredDuration(sub: NormalizedSubtitle) {
    const time = sub.label.normalize("NFKC").match(/\b(?:duration|runtime|running[ ._-]*time)\s*[:=-]?\s*(\d{1,2}):([0-5]\d):([0-5]\d)\b/i)
    return time ? Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]) : undefined
}

export function probeOrder(items: NormalizedSubtitle[], duration: number) {
    const seen = new Set<string>()
    const languages = new Set<string>()
    const exact: NormalizedSubtitle[] = []
    const first: NormalizedSubtitle[] = []
    const rest: NormalizedSubtitle[] = []
    for (const track of rankSubtitles(items, new Map(), 0)) {
        if (seen.has(track.url)) continue
        seen.add(track.url)
        const lang = languageKey(track)
        const declared = declaredDuration(track)
        if (declared !== undefined && Math.abs(declared - duration) <= 2) exact.push(track)
        else if (!languages.has(lang)) first.push(track)
        else rest.push(track)
        languages.add(lang)
    }
    return [...exact, ...first, ...rest]
}

// Last dialogue can precede credits. Tighten the window on short episodes.
export function durationMatches(end: number | undefined, duration: number, match?: NormalizedSubtitle["match"]) {
    const tolerance = match === "release_match" ? 90 : match === "fps_match" ? 60 : 30
    return Number.isFinite(duration) && duration > 0 && end !== undefined && end > 0 &&
        end >= duration - Math.min(tolerance, duration * 0.05) && end <= duration + Math.min(10, duration * 0.01)
}

export function rankSubtitles(items: NormalizedSubtitle[], ends: ReadonlyMap<string, number>, duration: number, preferred = "id") {
    const lang = (s: NormalizedSubtitle) => subtitleLanguage(s) === preferred ? 0 : subtitleLanguage(s) === "id" ? 1 : subtitleLanguage(s) === "en" ? 2 : 3
    const match = (s: NormalizedSubtitle) => s.match === "release_match" ? 0 : s.match === "fps_match" ? 1 : 2
    const diff = (s: NormalizedSubtitle) => Math.abs(duration - (ends.get(s.url) ?? 0))
    return [...items].sort((a, b) => lang(a) - lang(b) || match(a) - match(b) || diff(a) - diff(b))
}

export function orderOriginals(items: NormalizedSubtitle[], ends: ReadonlyMap<string, number>, aligned: ReadonlySet<string>, duration: number) {
    const tier = (item: NormalizedSubtitle) => aligned.has(item.url) ? 0 : ends.has(item.url) ? 1 : 2
    return rankSubtitles(items, ends, duration).sort((a, b) => tier(a) - tier(b))
}

export function chooseByDuration(subtitles: NormalizedSubtitle[], endTimes: ReadonlyMap<string, number>, duration: number, language: string): NormalizedSubtitle | undefined {
    const lang = language.toLowerCase().split("-")[0]
    return rankSubtitles(subtitles.filter(sub => subtitleLanguage(sub) === lang && !isTrailerSubtitle(sub) &&
        sub.match !== "fps_mismatch" && durationMatches(endTimes.get(sub.url), duration, sub.match)), endTimes, duration, lang)[0]
}

export function subtitlesForSource(source: NormalizedSource | undefined, fallback: NormalizedSubtitle[]): NormalizedSubtitle[] {
    return source?.subtitles ?? fallback
}

export function chooseSubtitle(source: NormalizedSource | undefined, fallback: NormalizedSubtitle[], preferredLanguage = "id"): NormalizedSubtitle | undefined {
    const candidates = subtitlesForSource(source, fallback).filter((sub) => !isTrailerSubtitle(sub) && sub.match !== "fps_mismatch")
    const preferred = preferredLanguage.toLowerCase().split("-")[0]
    // Only default to a track the viewer can actually be expected to read:
    // their preferred language, then Indonesian, then English. Never fall back
    // to an arbitrary language (the old behavior surfaced Arabic/Malay first).
    const acceptable = new Set([preferred, "id", "en"])
    return rankSubtitles(candidates.filter((sub) => acceptable.has(subtitleLanguage(sub))), new Map(), 0, preferred)[0]
}
