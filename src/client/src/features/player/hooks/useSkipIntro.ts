import { useEffect, useState } from "react"
import type { UnifiedMedia } from "../types/media.types"

export type SkipSegmentType = "intro" | "recap" | "credits" | "preview"

export interface SkipSegment {
    type: SkipSegmentType
    start: number
    end: number
}

interface RawSegment {
    start_ms?: unknown
    end_ms?: unknown
}

function parseSegments(raw: unknown, type: SkipSegmentType, duration: number): SkipSegment[] {
    if (!Array.isArray(raw)) return []
    const durationMs = duration * 1000
    return raw.flatMap((segment: RawSegment) => {
        const start = segment?.start_ms === null ? 0 : segment?.start_ms
        const end = segment?.end_ms === null ? durationMs : segment?.end_ms
        if (
            typeof start === "number" &&
            typeof end === "number" &&
            Number.isFinite(start) &&
            Number.isFinite(end) &&
            start >= 0 &&
            end > start &&
            start < durationMs
        ) {
            return [{ type, start: start / 1000, end: Math.min(duration, end / 1000) }]
        }
        return []
    })
}

export function useSkipIntro(
    media: UnifiedMedia | null,
    duration: number,
    currentTime: number
): { segments: SkipSegment[]; activeSegment?: SkipSegment } {
    const [segments, setSegments] = useState<SkipSegment[]>([])
    const mediaKey = media
        ? media.type === "tv"
            ? ["tv", media.id, media.seasonNumber, media.episodeNumber, Math.round(duration), media.playback.selectedSource?.url].join(":")
            : ["movie", media.id, Math.round(duration), media.playback.selectedSource?.url].join(":")
        : ""

    useEffect(() => {
        setSegments([])
        if (!media || !/^\d+$/.test(media.id) || !Number.isFinite(duration) || duration <= 0) {
            return
        }
        if (media.type === "tv" && (media.seasonNumber === undefined || media.episodeNumber === undefined)) {
            return
        }
        const controller = new AbortController()
        const params = new URLSearchParams({
            tmdb_id: media.id,
            duration_ms: String(Math.round(duration * 1000)),
        })
        if (media.type === "tv") {
            params.set("season", String(media.seasonNumber))
            params.set("episode", String(media.episodeNumber))
        }
        fetch("https://api.theintrodb.org/v4/media?" + params, { signal: controller.signal })
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
                if (controller.signal.aborted || !data || typeof data !== "object") return
                const parsed: SkipSegment[] = [
                    ...parseSegments(data.recap, "recap", duration),
                    ...parseSegments(data.intro, "intro", duration),
                    ...parseSegments(data.credits, "credits", duration),
                    ...parseSegments(data.preview, "preview", duration),
                ].sort((a, b) => a.start - b.start)
                setSegments(parsed)
            })
            .catch(() => {})
        return () => controller.abort()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mediaKey])

    const activeSegment = segments.find((segment) => currentTime >= segment.start && currentTime < segment.end - 0.5)
    return { segments, activeSegment }
}
