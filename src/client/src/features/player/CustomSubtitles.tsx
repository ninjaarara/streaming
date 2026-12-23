import { useMemo } from "react"
import DOMPurify from "dompurify"
import type { parseVTT } from "./utils/subtitle"
import { useMediaWatchContext } from "./providers/MediaWatchProvider"

interface CustomSubtitlesProps {
    cues: ReturnType<typeof parseVTT>
    currentTime: number
    hidden?: boolean
}

export function CustomSubtitles({ cues, currentTime, hidden = false }: CustomSubtitlesProps) {
    const { subtitleOffset } = useMediaWatchContext()

    const activeHtml = useMemo(() => {
        if (hidden || !cues.length) return ""
        const adjusted = currentTime - subtitleOffset
        const matched: string[] = []
        const seen = new Set<string>()
        for (const cue of cues) {
            if (adjusted >= cue.start && adjusted <= cue.end) {
                const text = cue.text.trim()
                if (text && !seen.has(text)) {
                    seen.add(text)
                    matched.push(text)
                }
            }
        }
        if (!matched.length) return ""
        return DOMPurify.sanitize(matched.join("\n"), {
            ALLOWED_TAGS: ["b", "i", "u", "c", "font", "ruby", "rt", "v", "lang"],
            ALLOWED_ATTR: ["style"],
        })
    }, [cues, currentTime, subtitleOffset, hidden])

    if (!activeHtml) return null

    return (
        <div className="pointer-events-none absolute right-0 bottom-[15%] left-0 flex justify-center px-4">
            <div
                className="rounded bg-black/30 px-3 py-1 text-center text-lg whitespace-pre-wrap text-white shadow-lg backdrop-blur-sm md:text-2xl"
                dangerouslySetInnerHTML={{ __html: activeHtml }}
            />
        </div>
    )
}
