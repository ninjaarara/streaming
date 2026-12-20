import { useEffect, useMemo, useState } from "react"
import type { NormalizedSource, NormalizedSubtitle } from "../types/source.types"
import { parseVTT } from "../utils/subtitle"
import { chooseByDuration, isTrailerSubtitle, subtitlesForSource } from "../utils/subtitle-selection"

const endTimeCache = new Map<string, number>()
const MAX_CANDIDATES = 20
const MAX_CONCURRENT = 5

export function useSubtitleDurations(
    source: NormalizedSource | undefined,
    fallback: NormalizedSubtitle[],
    selected: NormalizedSubtitle | undefined,
    duration: number,
    suggest: (sourceUrl: string, duration: number, previousUrl: string, subtitle: NormalizedSubtitle) => void,
) {
    const [endTimes, setEndTimes] = useState<ReadonlyMap<string, number>>(new Map())
    const subtitles = useMemo(() => subtitlesForSource(source, fallback), [source, fallback])
    const language = (selected?.language || (/\bindonesian\b/i.test(selected?.label || "") ? "id" : "")).toLowerCase().split("-")[0]

    useEffect(() => {
        if (!source || !selected || !language || !Number.isFinite(duration) || duration <= 0) return
        const candidates = subtitles.filter((sub) => sub.language?.toLowerCase().split("-")[0] === language && !isTrailerSubtitle(sub) && sub.match !== "fps_mismatch")
            .filter((sub, index, all) => all.findIndex((other) => other.url === sub.url) === index)
            .slice(0, MAX_CANDIDATES)
        if (!candidates.length) return

        const controller = new AbortController()
        const found = new Map<string, number>()
        let cursor = 0
        const run = async () => {
            await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT, candidates.length) }, async () => {
                while (!controller.signal.aborted && cursor < candidates.length) {
                    const item = candidates[cursor++]
                    const cached = endTimeCache.get(item.url)
                    if (cached !== undefined) { found.set(item.url, cached); continue }
                    const request = new AbortController()
                    const abort = () => request.abort()
                    controller.signal.addEventListener("abort", abort, { once: true })
                    const timer = window.setTimeout(abort, 12000)
                    try {
                        const response = await fetch(item.url, { signal: request.signal })
                        if (!response.ok || Number(response.headers.get("content-length")) > 2 * 1024 * 1024) continue
                        const text = await response.text()
                        if (text.length > 2 * 1024 * 1024) continue
                        const cues = parseVTT(text)
                        const end = cues.reduce((latest, cue) => Number.isFinite(cue.end) ? Math.max(latest, cue.end) : latest, 0)
                        if (end > 0) {
                            if (endTimeCache.size >= 200) endTimeCache.delete(endTimeCache.keys().next().value!)
                            endTimeCache.set(item.url, end)
                            found.set(item.url, end)
                        }
                    } catch {
                        // A failed subtitle should not prevent checking other candidates.
                    } finally {
                        window.clearTimeout(timer)
                        controller.signal.removeEventListener("abort", abort)
                    }
                }
            }))
            if (controller.signal.aborted) return
            setEndTimes(found)
            const best = chooseByDuration(candidates, found, duration, language)
            const matchRank = (item: NormalizedSubtitle) => item.match === "release_match" ? 0 : item.match === "fps_match" ? 1 : 2
            if (best && best.url !== selected.url && matchRank(best) <= matchRank(selected)) suggest(source.url, duration, selected.url, best)
        }
        void run()
        return () => controller.abort()
    }, [source, selected, subtitles, duration, language, suggest])

    return endTimes
}
