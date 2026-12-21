import type { parseVTT } from "./subtitle"
import type { NormalizedSubtitle } from "../types/source.types"
import { declaredDuration, durationMatches, languageKey } from "./subtitle-selection"

export type Track = { end: number; cues: ReturnType<typeof parseVTT> }
type Timing = { scale: number; offset: number }
const identity = { scale: 1, offset: 0 }

function lowerBound(cues: Track["cues"], time: number) {
    let lo = 0, hi = cues.length
    while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (cues[mid].start < time) lo = mid + 1
        else hi = mid
    }
    return lo
}

// Different translations can split or omit lines. Compare timestamps rather than
// line numbers and require agreement in the beginning, middle and final third.
export function alignTiming(track: Track, reference: Track): Timing | undefined {
    if (track.cues.length < 18 || reference.cues.length < 18 || track.end < reference.end * 0.9) return
    const samples = Array.from({ length: Math.min(90, track.cues.length) }, (_, i) =>
        track.cues[Math.floor(i * track.cues.length / Math.min(90, track.cues.length))])
    const target = reference.cues
    const groups = [0, 0, 0]
    const zone = (time: number) => Math.min(2, Math.floor(3 * time / reference.end))
    for (const cue of samples) groups[zone(cue.start)]++
    if (groups.some(n => n < 5)) return

    function score({ scale, offset }: Timing) {
        const hits = [0, 0, 0]
        let previous = -1
        for (const cue of samples) {
            const start = cue.start * scale + offset
            const j = lowerBound(target, start - 0.35)
            if (j > previous && j < target.length && target[j].start <= start + 0.35 &&
                Math.abs(target[j].end - (cue.end * scale + offset)) <= 0.85) {
                hits[zone(cue.start)]++
                previous = j
            }
        }
        return Math.min(...hits.map((count, i) => count / groups[i]))
    }

    // Never stretch dialogue already in sync just because one file lacks credits.
    const baseline = score(identity)
    if (baseline >= 0.65) return identity
    let best: Timing | undefined
    let bestScore = Math.max(0.65, baseline + 0.2)
    const first = track.cues[0].start
    const gap = reference.end - track.end
    const scales = new Set([1, reference.end / track.end, 1.001, 1 / 1.001])
    // Estimate drift from paired endpoints, then independently validate it.
    if (track.end > first) scales.add((reference.end - target[0].start) / (track.end - first))
    for (const scale of scales) {
        if (!Number.isFinite(scale) || Math.abs(scale - 1) > 0.05) continue
        const offsets = new Set([0, target[0].start - first * scale, gap - (scale - 1) * track.end])
        for (const offset of offsets) {
            if (Math.abs(offset) > 30 || first * scale + offset < -0.35 || track.end * scale + offset > reference.end + 1) continue
            const quality = score({ scale, offset })
            if (quality >= bestScore && (!best || quality > bestScore)) {
                best = { scale, offset }
                bestScore = quality
            }
        }
    }
    return best
}

export function matchTracks(items: NormalizedSubtitle[], tracks: ReadonlyMap<string, Track>, duration: number, selected?: string) {
    const ends = new Map<string, number>()
    const corrections = new Map<string, Timing>()
    const aligned = new Set<string>()
    const available = items.filter(item => {
        const track = tracks.get(item.url)
        if (item.match === "fps_mismatch" || !track || !Number.isFinite(duration) || duration <= 0 || track.end > duration + Math.min(10, duration * 0.01)) return false
        if (durationMatches(track.end, duration, item.match)) ends.set(item.url, track.end)
        return track.end >= duration - Math.min(360, duration * 0.08)
    }).sort((a, b) => tracks.get(b.url)!.end - tracks.get(a.url)!.end)
    const exact = available.find(item => Math.abs((declaredDuration(item) ?? Infinity) - duration) <= 2)
    const anchor = exact ?? available.find(item => ends.has(item.url) || item.match === "release_match" ||
        available.some(other => languageKey(other) !== languageKey(item) &&
            Math.abs(tracks.get(other.url)!.end - tracks.get(item.url)!.end) <= 30 &&
            alignTiming(tracks.get(other.url)!, tracks.get(item.url)!)))
    if (!anchor) return { ends, corrections, aligned }
    const reference = tracks.get(anchor.url)!
    ends.set(anchor.url, reference.end)
    if (exact) aligned.add(anchor.url)
    for (const item of available) {
        const track = tracks.get(item.url)!
        if (track === reference || (!exact && track.end > reference.end)) continue
        const timing = alignTiming(track, reference)
        if (!timing) continue
        const end = track.end * timing.scale + timing.offset
        if (reference.end - end > 30) continue
        ends.set(item.url, end)
        aligned.add(anchor.url)
        aligned.add(item.url)
        if (timing !== identity) corrections.set(item.url, timing)
    }
    // A different frame rate or shorter cut needs independent timing evidence.
    const chosen = selected && tracks.get(selected)
    if (selected && chosen && chosen !== reference && !aligned.has(selected)) {
        const timing = alignTiming(chosen, reference)
        if (timing && chosen.end * timing.scale + timing.offset <= duration + 1) {
            aligned.add(selected)
            aligned.add(anchor.url)
            ends.set(selected, chosen.end * timing.scale + timing.offset)
            if (timing !== identity) corrections.set(selected, timing)
        }
    }
    return { ends, corrections, aligned }
}
