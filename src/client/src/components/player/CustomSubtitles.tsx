import { useEffect, useState, useMemo } from "react"
import DOMPurify from "dompurify"
import { parseVTT } from "./utils/subtitle"
import { useMediaWatchContext } from "./providers/MediaWatchProvider"

interface CustomSubtitlesProps {
    url: string
    currentTime: number
}

export function CustomSubtitles({ url, currentTime }: CustomSubtitlesProps) {
    const { subtitleOffset } = useMediaWatchContext()
    const [cues, setCues] = useState<{ start: number; end: number; text: string }[]>([])

    useEffect(() => {
        if (!url) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setCues([])
            return
        }

        fetch(url)
            .then((res) => res.text())
            .then((text) => {
                const parsed = parseVTT(text)
                setCues(parsed)
            })
            .catch((err) => {
                console.error("Failed to load subtitles:", err)
                setCues([])
            })
    }, [url])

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
