import { useEffect, useMemo, useState } from "react"
import type { UnifiedMedia } from "../types/media.types"
import { isLk21SubIndoSource } from "../utils/playback"
import { parseVTT } from "../utils/subtitle"
import { eligibleSubtitle, orderOriginals, probeOrder, subtitleLanguage, subtitlesForSource } from "../utils/subtitle-selection"

import { matchTracks, type Track } from "../utils/subtitle-alignment"
const MAX_BYTES = 2 * 1024 * 1024

async function readTrack(url: string, signal: AbortSignal): Promise<Track | undefined> {
    const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) })
    if (response.status === 429) {
        await response.body?.cancel()
        throw new Error("rate limited")
    }
    if (!response.ok && response.status !== 404 && response.status !== 410) {
        await response.body?.cancel()
        throw new Error("Subtitle temporarily unavailable")
    }
    if (!response.ok || !response.body || Number(response.headers.get("content-length")) > MAX_BYTES) {
        await response.body?.cancel()
        return
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let size = 0
    let text = ""
    for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > MAX_BYTES) {
            await reader.cancel()
            return
        }
        text += decoder.decode(value, { stream: true })
    }
    const cues = parseVTT(text + decoder.decode()).sort((a, b) => a.start - b.start)
    if (!cues.length) return
    return { cues, end: cues.reduce((last, cue) => Math.max(last, cue.end), 0) }
}

export function useSubtitleDurations(media: UnifiedMedia | null, duration: number, manual: boolean) {
    const source = media?.playback.selectedSource
    const fallback = media?.playback.subtitles
    const preferred = media?.playback.selectedSubtitle
    const season = media?.seasonNumber
    const episode = media?.episodeNumber
    const ready = Number.isFinite(duration) && duration > 0
    const burnedIn = !!source && isLk21SubIndoSource(source)
    const seconds = ready ? Math.round(duration) : 0
    const candidates = useMemo(() => {
        if (!source) return []
        const tracks = subtitlesForSource(source, fallback ?? []).filter(sub => eligibleSubtitle(sub, season, episode, true))
        return probeOrder(tracks, seconds)
    }, [source, fallback, ready, season, episode, seconds])

    // Keep a small reference set and at most one extra file for manual selection.
    const probes = useMemo(() => candidates.filter(item => item.match !== "fps_mismatch").slice(0, 12), [candidates])
    const requested = manual && preferred
        ? candidates.find(item => item.url === preferred.url && !probes.some(p => p.url === item.url)) : undefined
    const [broken, setBroken] = useState<{ candidates: typeof candidates; urls: Set<string> }>()
    const [extra, setExtra] = useState<{ item: typeof requested; track?: Track }>()
    useEffect(() => {
        setExtra(undefined)
        if (!requested) return
        const controller = new AbortController()
        readTrack(requested.url, controller.signal).then(track => {
            if (controller.signal.aborted) return
            if (!track) setBroken(prev => ({ candidates, urls: new Set(prev?.candidates === candidates ? prev.urls : []).add(requested.url) }))
            setExtra({ item: requested, track })
        }).catch(() => {
            if (!controller.signal.aborted) setExtra({ item: requested })
        })
        return () => controller.abort()
    }, [requested, candidates])

    const [batch, setBatch] = useState<{ candidates: typeof candidates; tracks: Map<string, Track>; done: boolean }>()
    useEffect(() => {
        if (!ready || !probes.length) {
            setBatch(undefined)
            return
        }
        const controller = new AbortController()
        const tracks = new Map<string, Track>()
        const queue = [...probes]
        const retry = new Set<string>()
        let pauseUntil = 0
        let cursor = 0
        async function probe() {
            while (!controller.signal.aborted && cursor < queue.length) {
                const item = queue[cursor++]
                const delay = pauseUntil - Date.now()
                if (delay > 0) await new Promise(resolve => window.setTimeout(resolve, delay))
                if (controller.signal.aborted) return
                try {
                    const track = await readTrack(item.url, controller.signal)
                    if (controller.signal.aborted) return
                    if (!track) {
                        setBroken(prev => ({ candidates, urls: new Set(prev?.candidates === candidates ? prev.urls : []).add(item.url) }))
                        continue
                    }
                    tracks.set(item.url, track)
                    setBatch({ candidates, tracks: new Map(tracks), done: false })
                } catch (err) {
                    if (err instanceof Error && err.message === "rate limited" && !retry.has(item.url)) {
                        retry.add(item.url)
                        queue.push(item)
                        pauseUntil = Date.now() + 5000
                    }
                }
            }
        }
        void Promise.all(Array.from({ length: Math.min(probes.length, 2) }, probe)).then(() => {
            if (!controller.signal.aborted) setBatch({ candidates, tracks, done: true })
        })
        return () => controller.abort()
    }, [candidates, probes, ready])

    return useMemo(() => {
        const tracks = new Map(batch?.candidates === candidates ? batch.tracks : undefined)
        const loaded = extra?.item === requested ? extra : undefined
        if (requested && loaded?.track) tracks.set(requested.url, loaded.track)
        const { ends: subtitleEndTimes, corrections, aligned } = matchTracks(candidates, tracks, duration, manual ? preferred?.url : undefined)
        const originals = broken?.candidates === candidates ? candidates.filter(item => !broken.urls.has(item.url)) : candidates
        const subtitles = orderOriginals(originals, subtitleEndTimes, aligned, duration)
        const selectedSubtitle = !preferred || (burnedIn && !manual) ? undefined : manual
            ? subtitles.find(item => item.url === preferred.url)
            : subtitles.find(item => subtitleEndTimes.has(item.url) && subtitleLanguage(item) === subtitleLanguage(preferred))
                // Never fall back to an arbitrary first track (surfaced Arabic/Thai);
                // acceptable fallbacks are Indonesian or English tracks — with verified
                // timing first, then unverified (user can adjust with Sync) rather than Off.
                ?? subtitles.find(item => subtitleEndTimes.has(item.url) && ["id", "en"].includes(subtitleLanguage(item)))
                ?? subtitles.find(item => ["id", "en"].includes(subtitleLanguage(item)))
        const original = selectedSubtitle ? tracks?.get(selectedSubtitle.url)?.cues : undefined
        const timing = selectedSubtitle && corrections.get(selectedSubtitle.url)
        const cues = timing ? original?.map(cue => ({
            ...cue,
            start: Math.max(0, cue.start * timing.scale + timing.offset),
            end: cue.end * timing.scale + timing.offset,
        })) : original
        const checking = (!!requested && !loaded) || (probes.length > 0 && ready && (batch?.candidates !== candidates || !batch.done))
        return { subtitles, selectedSubtitle, subtitleEndTimes, cues, burnedIn, checking, ready, corrections, aligned }
    }, [batch, broken, extra, requested, probes, candidates, duration, preferred, manual, burnedIn, ready])
}
