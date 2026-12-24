import { useEffect, useRef, useState, type RefObject } from "react"
import type Hls from "hls.js"
import type { UnifiedMedia } from "../types/media.types"
import type { NormalizedSource, NormalizedSubtitle } from "../types/source.types"
import { findOriginalAudioTrackIndex } from "../utils/audio-language"
import { getOrderedFallbackSources } from "../utils/playback"

export interface QualityOption {
    index: number
    height: number
    label: string
}

export interface HlsAudioTrackOption {
    index: number
    label: string
    lang?: string
}

interface UseHlsPlayerParams {
    videoRef: RefObject<HTMLVideoElement | null>
    media: UnifiedMedia | null
    selectedSource?: NormalizedSource
    selectedSubtitle?: NormalizedSubtitle
    isPlaying: boolean
    pendingResumeTimeRef: RefObject<number | null>
    thumbnailsRef: RefObject<Map<number, string>>
    lastThumbRef: RefObject<number>
    setIsLoading: (loading: boolean) => void
    setIsPlaying: (playing: boolean) => void
    setError: (error?: string) => void
    selectSource: (source: NormalizedSource, options?: { isAuto?: boolean }) => void
    setEmbedded: (tracks: NormalizedSubtitle[]) => void
    setBufferedPct: (pct: number) => void
}

function formatLevelLabel(level: { width?: number; height?: number; bitrate?: number }) {
    const w = level.width ?? 0
    const h = level.height ?? 0
    if (w >= 3200 || h >= 2000) return { height: 2160, label: "2160p" }
    if (w >= 2500 || h >= 1400) return { height: 1440, label: "1440p" }
    if (w >= 1920 || h >= 1080) return { height: 1080, label: "1080p" }
    if (w >= 1280 || h >= 720) return { height: 720, label: "720p" }
    if (w >= 854 || h >= 480) return { height: 480, label: "480p" }
    if (w >= 640 || h >= 360) return { height: 360, label: "360p" }
    if (h > 0) return { height: h, label: `${h}p` }
    if ((level.bitrate ?? 0) > 0) return { height: 0, label: `${Math.round((level.bitrate! / 1_000_000) * 10) / 10} Mbps` }
    return { height: 0, label: "" }
}

function formatSourceQualityFallback(quality?: string): { height: number; label: string } | null {
    if (!quality) return null
    const q = quality.trim().toLowerCase()
    if (!q || q === "auto" || q === "unknown") return null
    if (q.includes("2160") || q.includes("4k") || q.includes("uhd")) return { height: 2160, label: "2160p" }
    if (q.includes("1440") || q.includes("2k")) return { height: 1440, label: "1440p" }
    if (q.includes("1080") || q.includes("fhd")) return { height: 1080, label: "1080p" }
    if (q.includes("720") || q === "hd") return { height: 720, label: "720p" }
    if (q.includes("480") || q === "sd") return { height: 480, label: "480p" }
    if (q.includes("360")) return { height: 360, label: "360p" }
    const parsed = parseInt(q, 10)
    if (Number.isFinite(parsed) && parsed > 0) return { height: parsed, label: `${parsed}p` }
    return { height: 0, label: quality.trim() }
}

export function useHlsPlayer({
    videoRef,
    media,
    selectedSource,
    selectedSubtitle,
    isPlaying,
    pendingResumeTimeRef,
    thumbnailsRef,
    lastThumbRef,
    setIsLoading,
    setIsPlaying,
    setError,
    selectSource,
    setEmbedded,
    setBufferedPct,
}: UseHlsPlayerParams) {
    const hlsRef = useRef<Hls | null>(null)
    const mediaRef = useRef<UnifiedMedia | null>(media)
    mediaRef.current = media
    const userPickedAudioRef = useRef<boolean>(false)
    const cleanupVideoListenersRef = useRef<(() => void) | null>(null)

    const [qualities, setQualities] = useState<QualityOption[]>([])
    const [currentQuality, setCurrentQuality] = useState(-1)
    const [autoQualityLabel, setAutoQualityLabel] = useState("")
    const [hlsAudioTracks, setHlsAudioTracks] = useState<HlsAudioTrackOption[]>([])
    const [currentAudioTrack, setCurrentAudioTrack] = useState(-1)

    const embeddedIndex = selectedSubtitle?.url.startsWith("embedded:") ? Number(selectedSubtitle.url.slice(9)) : -1

    useEffect(() => {
        const hls = hlsRef.current
        if (hls) {
            hls.subtitleTrack = embeddedIndex
            hls.subtitleDisplay = embeddedIndex >= 0
        } else if (videoRef.current) {
            Array.from(videoRef.current.textTracks).forEach((track, i) => {
                if (track.kind === "subtitles" || track.kind === "captions") {
                    track.mode = i === embeddedIndex ? "showing" : "disabled"
                }
            })
        }
    }, [embeddedIndex, selectedSource, videoRef])

    useEffect(() => {
        const video = videoRef.current
        if (!video || !selectedSource) return

        if (video.currentTime > 1 && Number.isFinite(video.currentTime)) {
            pendingResumeTimeRef.current = video.currentTime
        }

        setIsLoading(true)
        setQualities([])
        setCurrentQuality(-1)
        setAutoQualityLabel("")
        setHlsAudioTracks([])
        setCurrentAudioTrack(-1)
        userPickedAudioRef.current = false

        let cancelled = false
        setEmbedded([])
        thumbnailsRef.current.clear()
        lastThumbRef.current = 0

        const nativeTracks = () => {
            if (cancelled || hlsRef.current) return
            setEmbedded(
                Array.from(video.textTracks).flatMap((track, i) => {
                    if (!["subtitles", "captions"].includes(track.kind)) return []
                    track.mode = "disabled"
                    return [{ url: "embedded:" + i, language: track.language, label: track.label || track.language, format: "vtt" as const }]
                })
            )
        }
        video.textTracks.addEventListener("addtrack", nativeTracks)
        nativeTracks()

        async function initializeSource(videoEl: HTMLVideoElement, source: NormalizedSource) {
            if (source.type === "hls") {
                const { default: HlsLib } = await import("hls.js")
                if (cancelled) return
                if (HlsLib.isSupported()) {
                    const hls = new HlsLib({
                        enableWorker: true,
                        lowLatencyMode: false,
                        startLevel: -1,
                        testBandwidth: false,
                        abrEwmaDefaultEstimate: 25_000_000,
                        abrBandWidthFactor: 0.9,
                        abrBandWidthUpFactor: 0.7,
                        capLevelToPlayerSize: false,
                        startFragPrefetch: true,
                        maxBufferLength: 180,
                        maxMaxBufferLength: 300,
                        maxBufferSize: 250 * 1000 * 1000,
                        backBufferLength: 30,
                        fragLoadingMaxRetry: 4,
                        fragLoadingRetryDelay: 500,
                        manifestLoadingMaxRetry: 2,
                        manifestLoadingRetryDelay: 600,
                        levelLoadingMaxRetry: 2,
                        levelLoadingRetryDelay: 600,
                    })
                    hls.loadSource(source.url)
                    hls.attachMedia(videoEl)
                    hlsRef.current = hls
                    hls.subtitleDisplay = false

                    hls.on(HlsLib.Events.SUBTITLE_TRACKS_UPDATED, () => {
                        if (cancelled) return
                        setEmbedded(
                            hls.subtitleTracks.map((track, index) => ({
                                url: "embedded:" + index,
                                label: track.name || track.lang || "Subtitle",
                                language: track.lang,
                                format: "vtt",
                            }))
                        )
                    })

                    const syncAudioTracks = () => {
                        const tracks = hls.audioTracks.map((track, index) => ({
                            index,
                            label: track.name || track.lang || `Audio ${index + 1}`,
                            lang: track.lang,
                        }))
                        setHlsAudioTracks(tracks)
                        if (!userPickedAudioRef.current && media?.originalLanguage) {
                            const preferredIdx = findOriginalAudioTrackIndex(hls.audioTracks, media.originalLanguage)
                            if (preferredIdx >= 0 && hls.audioTrack !== preferredIdx) {
                                hls.audioTrack = preferredIdx
                                setCurrentAudioTrack(preferredIdx)
                                return
                            }
                        }
                        setCurrentAudioTrack(hls.audioTrack)
                    }

                    const syncQualityLevels = () => {
                        const levels = hls.levels
                            .map((level, index) => {
                                const info = formatLevelLabel(level)
                                return { index, height: info.height, label: info.label }
                            })
                            .filter((level) => level.label !== "")
                        const seenLabels = new Set<string>()
                        const uniqueLevels = levels
                            .filter((level) => {
                                if (seenLabels.has(level.label)) return false
                                seenLabels.add(level.label)
                                return true
                            })
                            .sort((a, b) => b.height - a.height || b.index - a.index)
                        if (uniqueLevels.length === 0) {
                            const fallback = formatSourceQualityFallback(source.quality)
                            if (fallback) {
                                setQualities([{ index: 0, height: fallback.height, label: fallback.label }])
                                setAutoQualityLabel((prev) => prev || fallback.label)
                            } else {
                                setQualities([])
                            }
                        } else {
                            setQualities(uniqueLevels)
                        }
                    }

                    hls.on(HlsLib.Events.MANIFEST_PARSED, () => {
                        if (pendingResumeTimeRef.current !== null) {
                            const target =
                                Number.isFinite(videoEl.duration) && videoEl.duration > 0
                                    ? Math.min(pendingResumeTimeRef.current, Math.max(0, videoEl.duration - 10))
                                    : pendingResumeTimeRef.current
                            if (target > 1) videoEl.currentTime = target
                            pendingResumeTimeRef.current = null
                        }
                        if (isPlaying) videoEl.play().catch(() => setIsPlaying(false))
                        syncQualityLevels()
                        syncAudioTracks()
                        if (hls.levels.length > 1) {
                            let bestIdx = 0
                            let bestScore = -1
                            hls.levels.forEach((lvl, idx) => {
                                const info = formatLevelLabel(lvl)
                                const score = info.height * 1_000_000_000 + (lvl.bitrate ?? 0)
                                if (score > bestScore) {
                                    bestScore = score
                                    bestIdx = idx
                                }
                            })
                            hls.nextLoadLevel = bestIdx
                            setAutoQualityLabel(formatLevelLabel(hls.levels[bestIdx]).label)
                        } else if (hls.currentLevel >= 0 && hls.levels[hls.currentLevel]) {
                            setAutoQualityLabel(formatLevelLabel(hls.levels[hls.currentLevel]).label)
                        }
                        setIsLoading(false)
                    })

                    hls.on(HlsLib.Events.LEVEL_SWITCHED, (_, data) => {
                        if (cancelled) return
                        const lvl = hls.levels[data.level]
                        if (lvl) {
                            const label = formatLevelLabel(lvl).label
                            if (label) setAutoQualityLabel(label)
                        }
                    })

                    hls.on(HlsLib.Events.LEVELS_UPDATED, () => {
                        if (cancelled) return
                        syncQualityLevels()
                    })

                    hls.on(HlsLib.Events.AUDIO_TRACKS_UPDATED, syncAudioTracks)
                    hls.on(HlsLib.Events.AUDIO_TRACK_SWITCHED, (_, data) => {
                        setCurrentAudioTrack(data.id)
                    })

                    let stallNudge: number | undefined
                    const onWaiting = () => {
                        if (stallNudge) clearTimeout(stallNudge)
                        stallNudge = window.setTimeout(() => {
                            if (cancelled || videoEl.paused || videoEl.readyState >= 3) return
                            let bufferedAhead = 0
                            for (let i = 0; i < videoEl.buffered.length; i++) {
                                const start = videoEl.buffered.start(i)
                                const end = videoEl.buffered.end(i)
                                if (videoEl.currentTime >= start - 0.5 && videoEl.currentTime <= end) {
                                    bufferedAhead = Math.max(bufferedAhead, end - videoEl.currentTime)
                                }
                            }
                            if (bufferedAhead < 0.5) {
                                try {
                                    hls.startLoad()
                                } catch {
                                    /* already loading */
                                }
                            }
                        }, 10000)
                    }
                    const onPlaybackHealthy = () => {
                        if (stallNudge) {
                            clearTimeout(stallNudge)
                            stallNudge = undefined
                        }
                    }
                    const onMetadata = () => {
                        if (cancelled) return
                        if (videoEl.videoWidth > 0 && videoEl.videoHeight > 0 && hls.levels.length <= 1) {
                            const detected = formatLevelLabel({ width: videoEl.videoWidth, height: videoEl.videoHeight })
                            if (detected.label) {
                                setQualities([{ index: 0, height: detected.height, label: detected.label }])
                                setAutoQualityLabel(detected.label)
                            }
                        }
                    }
                    videoEl.addEventListener("loadedmetadata", onMetadata)
                    videoEl.addEventListener("waiting", onWaiting)
                    videoEl.addEventListener("playing", onPlaybackHealthy)
                    videoEl.addEventListener("timeupdate", onPlaybackHealthy)
                    cleanupVideoListenersRef.current = () => {
                        videoEl.removeEventListener("loadedmetadata", onMetadata)
                        videoEl.removeEventListener("waiting", onWaiting)
                        videoEl.removeEventListener("playing", onPlaybackHealthy)
                        videoEl.removeEventListener("timeupdate", onPlaybackHealthy)
                        if (stallNudge) clearTimeout(stallNudge)
                    }

                    let mediaRecoveries = 0
                    let networkRetries = 0
                    let retryTimer: number | undefined
                    let hasStartedPlaying = false
                    let needsReloadOnPlay = false
                    let parseErrors = 0
                    const onPlayResume = () => {
                        if (needsReloadOnPlay && hlsRef.current) {
                            needsReloadOnPlay = false
                            networkRetries = 0
                            hlsRef.current.startLoad()
                        }
                    }
                    const onPlayingStarted = () => {
                        hasStartedPlaying = true
                    }
                    videoEl.addEventListener("play", onPlayResume)
                    videoEl.addEventListener("playing", onPlayingStarted)
                    const prevCleanup = cleanupVideoListenersRef.current
                    cleanupVideoListenersRef.current = () => {
                        videoEl.removeEventListener("play", onPlayResume)
                        videoEl.removeEventListener("playing", onPlayingStarted)
                        if (retryTimer) clearTimeout(retryTimer)
                        prevCleanup?.()
                    }
                    const fallbackToNextSource = (reason: string) => {
                        const latestMedia = mediaRef.current
                        const ordered = getOrderedFallbackSources(latestMedia?.playback.sources ?? [], latestMedia?.originalLanguage)
                        const currentIdx = ordered.findIndex((s) => s.url === source.url)
                        const nextSource = currentIdx >= 0 ? ordered[currentIdx + 1] : ordered.find((s) => s.url !== source.url)
                        if (nextSource) {
                            selectSource(nextSource, { isAuto: true })
                            return
                        }
                        setError(reason)
                    }
                    hls.on(HlsLib.Events.FRAG_BUFFERED, () => {
                        parseErrors = 0
                        networkRetries = 0
                        mediaRecoveries = 0
                        needsReloadOnPlay = false
                        if (cancelled || !Number.isFinite(videoEl.duration) || videoEl.duration <= 0) return
                        const now = videoEl.currentTime
                        let maxEnd = now
                        for (let i = 0; i < videoEl.buffered.length; i++) {
                            const start = videoEl.buffered.start(i)
                            const end = videoEl.buffered.end(i)
                            if (end >= now && start <= maxEnd + 2) {
                                maxEnd = Math.max(maxEnd, end)
                            }
                        }
                        setBufferedPct(Math.min(100, (maxEnd / videoEl.duration) * 100))
                    })
                    hls.on(HlsLib.Events.ERROR, (_, data) => {
                        const isMidPlayback = hasStartedPlaying || videoEl.currentTime >= 3
                        if (data.details === HlsLib.ErrorDetails.FRAG_PARSING_ERROR) {
                            parseErrors += 1
                            // Only auto-failover on corrupt startup segments (before video actually plays)
                            if (parseErrors >= 2 && !isMidPlayback) {
                                fallbackToNextSource("HLS Fragment Parsing Error")
                                return
                            }
                        }
                        if (!data.fatal) return
                        if (videoEl.paused && videoEl.currentTime > 0 && data.type === HlsLib.ErrorTypes.NETWORK_ERROR) {
                            // Never switch servers while paused — resume loading on the same server when play resumes
                            needsReloadOnPlay = true
                            return
                        }
                        if (data.type === HlsLib.ErrorTypes.NETWORK_ERROR && isMidPlayback) {
                            // Once playback has started on a working server (e.g. Server A 4K), recover in-place
                            // with backoff instead of silently kicking the viewer to another server mid-movie.
                            if (networkRetries < 3) {
                                const delayMs = [1500, 3000, 5000][networkRetries] ?? 5000
                                networkRetries += 1
                                if (retryTimer) clearTimeout(retryTimer)
                                retryTimer = window.setTimeout(() => {
                                    if (!cancelled && hlsRef.current) {
                                        hlsRef.current.startLoad()
                                    }
                                }, delayMs)
                                return
                            }
                            needsReloadOnPlay = true
                            return
                        }
                        if (data.type === HlsLib.ErrorTypes.MEDIA_ERROR) {
                            if (mediaRecoveries < 2 || isMidPlayback) {
                                mediaRecoveries += 1
                                hls.recoverMediaError()
                                return
                            }
                        }
                        if (!isMidPlayback) {
                            fallbackToNextSource(`HLS Fatal Error: ${data.type}`)
                        }
                    })
                } else if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
                    const fallback = formatSourceQualityFallback(source.quality)
                    if (fallback) {
                        setQualities([{ index: 0, height: fallback.height, label: fallback.label }])
                        setAutoQualityLabel(fallback.label)
                    }
                    const onNativeMeta = () => {
                        if (cancelled || videoEl.videoWidth <= 0 || videoEl.videoHeight <= 0) return
                        const detected = formatLevelLabel({ width: videoEl.videoWidth, height: videoEl.videoHeight })
                        if (detected.label) {
                            setQualities([{ index: 0, height: detected.height, label: detected.label }])
                            setAutoQualityLabel(detected.label)
                        }
                    }
                    videoEl.addEventListener("loadedmetadata", onNativeMeta)
                    cleanupVideoListenersRef.current = () => {
                        videoEl.removeEventListener("loadedmetadata", onNativeMeta)
                    }
                    videoEl.src = source.url
                }
            } else {
                const fallback = formatSourceQualityFallback(source.quality)
                if (fallback) {
                    setQualities([{ index: 0, height: fallback.height, label: fallback.label }])
                    setAutoQualityLabel(fallback.label)
                }
                const onDirectMeta = () => {
                    if (cancelled || videoEl.videoWidth <= 0 || videoEl.videoHeight <= 0) return
                    const detected = formatLevelLabel({ width: videoEl.videoWidth, height: videoEl.videoHeight })
                    if (detected.label) {
                        setQualities([{ index: 0, height: detected.height, label: detected.label }])
                        setAutoQualityLabel(detected.label)
                    }
                }
                videoEl.addEventListener("loadedmetadata", onDirectMeta)
                cleanupVideoListenersRef.current = () => {
                    videoEl.removeEventListener("loadedmetadata", onDirectMeta)
                }
                videoEl.src = source.url
            }
        }

        void initializeSource(video, selectedSource).catch(() => {
            if (!cancelled) {
                setIsLoading(false)
                setError("Unable to initialize video player")
            }
        })

        return () => {
            cancelled = true
            video.textTracks.removeEventListener("addtrack", nativeTracks)
            cleanupVideoListenersRef.current?.()
            cleanupVideoListenersRef.current = null
            if (video.currentTime > 1 && Number.isFinite(video.currentTime)) {
                pendingResumeTimeRef.current = video.currentTime
            }
            if (hlsRef.current) {
                hlsRef.current.destroy()
                hlsRef.current = null
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedSource, setError, setIsLoading, setIsPlaying, setEmbedded])

    const handleQualityChange = (level: number) => {
        if (hlsRef.current) {
            hlsRef.current.currentLevel = level
        }
        setCurrentQuality(level)
    }

    const handleAudioTrackChange = (trackIndex: number) => {
        if (!hlsRef.current) return
        userPickedAudioRef.current = true
        hlsRef.current.audioTrack = trackIndex
        setCurrentAudioTrack(trackIndex)
    }

    return {
        qualities,
        currentQuality,
        autoQualityLabel,
        hlsAudioTracks,
        currentAudioTrack,
        handleQualityChange,
        handleAudioTrackChange,
    }
}
