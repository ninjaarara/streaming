import { useMemo } from "react"
import DOMPurify from "dompurify"
import type { parseVTT } from "./utils/subtitle"
import { useMediaWatchContext } from "./providers/MediaWatchProvider"

interface CustomSubtitlesProps {
    cues: ReturnType<typeof parseVTT>
    currentTime: number
}

export function CustomSubtitles({ cues, currentTime }: CustomSubtitlesProps) {
    const { subtitleOffset } = useMediaWatchContext()
    const activeCue = useMemo(() => {
        const adjusted = currentTime - subtitleOffset
        return cues.find((cue) => adjusted >= cue.start && adjusted <= cue.end)
    }, [cues, currentTime, subtitleOffset])

    if (!activeCue) return null

    const safeHtml = DOMPurify.sanitize(activeCue.text, {
        ALLOWED_TAGS: ["b", "i", "u", "c", "font", "ruby", "rt", "v", "lang"],
        ALLOWED_ATTR: ["style"],
    })

    return (
        <div className="pointer-events-none absolute right-0 bottom-[15%] left-0 flex justify-center px-4">
            <div className="rounded bg-black/30 px-3 py-1 text-center text-lg whitespace-pre-wrap text-white shadow-lg backdrop-blur-sm md:text-2xl" dangerouslySetInnerHTML={{ __html: safeHtml }} />
        </div>
    )
}
