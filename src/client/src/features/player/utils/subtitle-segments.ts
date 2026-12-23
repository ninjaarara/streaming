import type { parseVTT } from "./subtitle"

export type Segment = [time: number, offset: number]

// Anchor positions are on the video clock. Invert them once when loading a
// track, then interpolate on the original subtitle clock, never on each frame.
export function applySegments(cues: ReturnType<typeof parseVTT>, anchors: Segment[]) {
    if (anchors.length < 2 || anchors.length > 21) return
    const points: Segment[] = []
    for (const [at, shift] of anchors) {
        const previous = points.at(-1)
        if (!Number.isFinite(at) || !Number.isFinite(shift) || Math.abs(shift) > 8 ||
            (previous && (at - shift <= previous[0] || at <= previous[0] + previous[1]))) return
        points.push([at - shift, shift])
    }
    function adjusted(t: number) {
        const i = points.findIndex(([start]) => t <= start)
        if (i === -1) return t + points[points.length - 1][1]
        if (i === 0) return t + points[0][1]
        const [a, x] = points[i - 1]
        const [b, y] = points[i]
        return t + x + (y - x) * (t - a) / (b - a)
    }
    return cues.map(cue => ({
        ...cue, start: Math.max(0, adjusted(cue.start)), end: adjusted(cue.end),
    })).filter(cue => cue.end > cue.start)
}
