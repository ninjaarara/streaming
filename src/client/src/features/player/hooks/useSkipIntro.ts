import { useEffect, useState } from "react"
import type { UnifiedMedia } from "../types/media.types"

export interface IntroSegment {
    start: number
    end: number
}

export function useSkipIntro(media: UnifiedMedia | null, duration: number, currentTime: number): IntroSegment | undefined {
    const [intro, setIntro] = useState<IntroSegment[]>([])
    const episodeKey =
        media?.type === "tv"
            ? [media.id, media.seasonNumber, media.episodeNumber, Math.round(duration), media.playback.selectedSource?.url].join(":")
            : ""

    useEffect(() => {
        setIntro([])
        if (
            !media ||
            media.type !== "tv" ||
            !/^\d+$/.test(media.id) ||
            media.seasonNumber === undefined ||
            media.episodeNumber === undefined ||
            !Number.isFinite(duration) ||
            duration <= 0
        ) {
            return
        }
        const controller = new AbortController()
        const params = new URLSearchParams({
            tmdb_id: media.id,
            season: String(media.seasonNumber),
            episode: String(media.episodeNumber),
            duration_ms: String(Math.round(duration * 1000)),
        })
        fetch("https://api.theintrodb.org/v4/media?" + params, { signal: controller.signal })
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
                if (controller.signal.aborted || !Array.isArray(data?.intro)) return
                setIntro(
                    data.intro.flatMap((segment: { start_ms?: unknown; end_ms?: unknown }) => {
                        const start = segment.start_ms === null ? 0 : segment.start_ms
                        const end = segment.end_ms
                        return typeof start === "number" &&
                            typeof end === "number" &&
                            Number.isFinite(start) &&
                            Number.isFinite(end) &&
                            start >= 0 &&
                            end > start &&
                            end <= duration * 1000
                            ? [{ start: start / 1000, end: end / 1000 }]
                            : []
                    })
                )
            })
            .catch(() => {})
        return () => controller.abort()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [episodeKey])

    return intro.find((segment) => currentTime >= segment.start && currentTime < segment.end)
}
