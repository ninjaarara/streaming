import { useMemo } from "react"
import DOMPurify from "dompurify"
import type { parseVTT } from "./utils/subtitle"
import { useMediaWatchContext } from "./providers/MediaWatchProvider"

interface CustomSubtitlesProps {
    cues: ReturnType<typeof parseVTT>
    currentTime: number
    hidden?: boolean
}

const FONT_SIZE_CLASS = {
    sm: "text-sm md:text-base",
    md: "text-lg md:text-2xl",
    lg: "text-xl md:text-3xl",
    xl: "text-2xl md:text-4xl",
} as const

export function CustomSubtitles({ cues, currentTime, hidden = false }: CustomSubtitlesProps) {
    const { subtitleOffset, subtitleSpeed, subtitleStyle, uploadedCues } = useMediaWatchContext()
    const effectiveCues = uploadedCues ?? cues

    const activeHtml = useMemo(() => {
        if (hidden || !effectiveCues.length) return ""
        const adjusted = currentTime * subtitleSpeed - subtitleOffset
        const matched: string[] = []
        const seen = new Set<string>()
        for (const cue of effectiveCues) {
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
    }, [effectiveCues, currentTime, subtitleOffset, subtitleSpeed, hidden])

    if (!activeHtml) return null

    const alpha = Math.max(0, Math.min(1, subtitleStyle.bgOpacity / 100))

    return (
        <div className="pointer-events-none absolute right-0 bottom-[15%] left-0 flex justify-center px-4">
            <div
                className={`rounded px-3 py-1 text-center whitespace-pre-wrap shadow-lg ${alpha > 0 ? "backdrop-blur-sm" : ""} ${FONT_SIZE_CLASS[subtitleStyle.fontSize]}`}
                style={{
                    color: subtitleStyle.color,
                    backgroundColor: `rgba(0, 0, 0, ${alpha})`,
                    textShadow: alpha < 0.2 ? "0 2px 6px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,1)" : undefined,
                }}
                dangerouslySetInnerHTML={{ __html: activeHtml }}
            />
        </div>
    )
}
