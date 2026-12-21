import { useTranslation } from "react-i18next"
import { useEffect, useMemo, useState } from "react"
import type { NormalizedSubtitle } from "../types/source.types"
import { applySegments, type Segment } from "../utils/subtitle-segments"
import { languageKey } from "../utils/subtitle-selection"
import type { useSubtitleDurations } from "./useSubtitleDurations"

type JobResult = { segments?: Segment[]; transcription?: boolean; offset?: number; verified?: boolean; cues?: [number, number, string][] }
async function run(video: string, target: string, signal: AbortSignal, track?: string): Promise<JobResult> {
    for (let i = 0; i < 180; i++) {
        signal.throwIfAborted()
        const response = await fetch("/api/v1/subtitle-jobs", {
            method: "POST", signal, headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ video, target, track }),
        })
        if (response.status === 202) {
            await new Promise(resolve => setTimeout(resolve, Math.min(10000, 2500 + i * 500)))
            continue
        }
        if (!response.ok) throw Error("Subtitle worker unavailable")
        const data = await response.json()
        if (data.unavailable) throw Error("No reliable result")
        return data
    }
    throw Error("Subtitle preparation timed out")
}

export function useSubtitleTools(video: string | undefined, duration: number, preferred: NormalizedSubtitle | undefined,
    base: ReturnType<typeof useSubtitleDurations>) {
    const [embedded, setEmbedded] = useState<NormalizedSubtitle[]>([])
    const [opened, setOpened] = useState(false)
    const { t } = useTranslation("player")
    const [canTranscribe, setCanTranscribe] = useState(false)
    const [prepared, setPrepared] = useState<{ video: string; target: string; data?: JobResult }>()
    const [audio, setAudio] = useState<{ video: string; master: string; offset: number; segments?: Segment[] }>()
    const english = base.subtitles.find(sub => base.subtitleEndTimes.has(sub.url) && languageKey(sub) === "en")?.url
    const target = preferred?.url === "generate:transcribe" ? "transcribe" : undefined
    const activeUrl = base.cues?.length ? base.selectedSubtitle?.url : undefined
    const reference = !activeUrl || !base.corrections.has(activeUrl) ? activeUrl :
        base.subtitles.find(sub => base.aligned.has(sub.url) && !base.corrections.has(sub.url))?.url ?? activeUrl

    useEffect(() => {
        if (!opened || !video?.startsWith("/media?token=")) return
        const controller = new AbortController()
        run(video, "capabilities", controller.signal).then(data => setCanTranscribe(!!data.transcription)).catch(() => {})
        return () => controller.abort()
    }, [opened, video])

    useEffect(() => {
        if (!video?.startsWith("/media?token=") || !reference || !opened) return
        const controller = new AbortController()
        const timer = setTimeout(() => {
            run(video, "audio", controller.signal, reference).then(data => {
                if (data.verified && Number.isFinite(data.offset) && Math.abs(data.offset!) <= 8)
                    setAudio({ video, master: reference, offset: data.offset!, segments: data.segments })
            }).catch(() => {})
        }, 2500)
        return () => { clearTimeout(timer); controller.abort() }
    }, [video, reference, opened])

    useEffect(() => {
        if (!video || !target) return
        const controller = new AbortController()
        run(video, target, controller.signal)
            .then(data => { if (!controller.signal.aborted) setPrepared({video, target, data}) })
            .catch(() => { if (!controller.signal.aborted) setPrepared({video, target}) })
        return () => controller.abort()
    }, [video, target])

    const segments = audio && audio.video === video && audio.master === reference &&
        activeUrl && (activeUrl === reference || (reference && base.aligned.has(reference) && base.aligned.has(activeUrl)))
        ? audio.segments : undefined
    const adjusted = useMemo(() => segments && base.cues ? applySegments(base.cues, segments) : undefined,
        [base.cues, segments])

    return useMemo(() => {
        const subtitles = [...embedded, ...base.subtitles]
        const existing = new Set(subtitles.map(languageKey))
        if (canTranscribe && ((!english && !base.checking) || target))
            subtitles.push({ language: "und", label: t("selectors.transcription"), format: "vtt", url: "generate:transcribe" })
        const native = embedded.find(item => item.url === preferred?.url)
        const selectedSubtitle = target ? preferred : native ?? base.selectedSubtitle
        const current = prepared && prepared.video === video && prepared.target === target ? prepared : undefined
        const shift = audio && audio.video === video && audio.master === reference ? audio.offset : 0
        const correction = reference && base.corrections.get(reference)
        const active = target ? undefined : selectedSubtitle?.url
        const audioShift = !correction && active && (active === reference ||
            (reference && base.aligned.has(reference) && base.aligned.has(active))) ? shift : 0
        const generated = current?.data?.cues?.map(([a,b,text]) => ({
            start: a, end: b, text,
        })).filter(c => c.end > c.start && c.start < duration)
        return { ...base, subtitles, selectedSubtitle, languageCount: existing.size,
            cues: target ? generated : native ? undefined : adjusted ?? base.cues, audioShift: adjusted ? 0 : audioShift,
            generating: !!target && !current, failed: !!target && !!current && !generated?.length,
            setEmbedded, requestLanguages: () => { setOpened(true) } }
    }, [video, adjusted, base, embedded, preferred, prepared, canTranscribe, audio, t, duration, english, reference, target])
}
