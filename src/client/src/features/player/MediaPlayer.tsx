import React, { useEffect, useRef, useState } from "react"
import { Play, Lock, LockOpen } from "lucide-react"
import type Hls from "hls.js"
import type { NormalizedSource } from "./types/source.types"
import { useTranslation } from "react-i18next"
import { usePlayerState } from "./hooks/usePlayerState"
import { PlayerControls } from "./PlayerControls"
import { LoadingState } from "./LoadingState"
import { useEpisodeAutoplay } from "./hooks/useEpisodeAutoplay"
import { EpisodeAutoplayOverlay } from "./EpisodeAutoplayOverlay"
import { useSubtitles } from "@/features/player/hooks/useSubtitles.ts"
import { CustomSubtitles } from "@/features/player/CustomSubtitles"
import { useHistory } from "@/hooks/use-history"
import { findOriginalAudioTrackIndex } from "./utils/audio-language"
import { remember4kTitle } from "@/lib/quality-badge"

export function MediaPlayer() {
    const videoRef = useRef<HTMLVideoElement>(null)
    const containerRef = useRef<HTMLDivElement>(null)
    const settingsRef = useRef<HTMLDivElement>(null)
    const hlsRef = useRef<Hls | null>(null)

    const { media, isPlaying, isLoading, currentTime, duration, volume, isMuted, setIsPlaying, setIsLoading, setCurrentTime, setDuration, setVolume, setIsMuted, setError, selectSource } = usePlayerState()
    const { t } = useTranslation("player")

    const { handleEpisodeEnded } = useEpisodeAutoplay()
    const { cues, audioShift, selectedSubtitle, setEmbedded } = useSubtitles()
    const { getProgress, updateProgress } = useHistory()
    const [intro, setIntro] = useState<{ start: number; end: number }[]>([])
    const episodeKey = media?.type === "tv" ? [media.id, media.seasonNumber, media.episodeNumber, Math.round(duration), media.playback.selectedSource?.url].join(":") : ""

    useEffect(() => {
        setIntro([])
        setAutoLetterbox(false)
        setVideoFitMode("auto")
        letterboxCheckedForRef.current = null
        if (!media || media.type !== "tv" || !/^\d+$/.test(media.id) || media.seasonNumber === undefined || media.episodeNumber === undefined || !Number.isFinite(duration) || duration <= 0) return
        const controller = new AbortController()
        const params = new URLSearchParams({ tmdb_id: media.id, season: String(media.seasonNumber), episode: String(media.episodeNumber), duration_ms: String(Math.round(duration * 1000)) })
        fetch("https://api.theintrodb.org/v4/media?" + params, { signal: controller.signal })
            .then(response => response.ok ? response.json() : null)
            .then(data => {
                if (controller.signal.aborted || !Array.isArray(data?.intro)) return
                setIntro(data.intro.flatMap((segment: { start_ms?: unknown; end_ms?: unknown }) => {
                    const start = segment.start_ms === null ? 0 : segment.start_ms
                    const end = segment.end_ms
                    return typeof start === "number" && typeof end === "number" && Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start && end <= duration * 1000
                        ? [{ start: start / 1000, end: end / 1000 }] : []
                }))
            })
            .catch(() => {})
        return () => controller.abort()
    // The key includes episode identity and the selected video's duration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [episodeKey])
    const activeIntro = intro.find(segment => currentTime >= segment.start && currentTime < segment.end)

    const [showControls, setShowControls] = useState(true)
    const [screenLocked, setScreenLocked] = useState(false)
    const [isSeeking, setIsSeeking] = useState(false)
    const [bufferedPct, setBufferedPct] = useState(0)
    const [videoFitMode, setVideoFitMode] = useState<"auto" | "contain" | "cover">("auto")
    const [autoLetterbox, setAutoLetterbox] = useState(false)
    const letterboxCheckedForRef = useRef<string | null>(null)
    // Pre-warm the pause-overlay logo as soon as media is known — otherwise the
    // <img> mounts only on first pause and visibly loads over the paused frame.
    useEffect(() => {
        if (!media?.logoUrl) return
        const src = media.logoUrl.startsWith("http") ? media.logoUrl : `https://image.tmdb.org/t/p/w500${media.logoUrl}`
        const img = new Image()
        img.src = src
    }, [media?.logoUrl])
    const thumbnailsRef = useRef<Map<number, string>>(new Map())
    const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null)
    const lastThumbRef = useRef(0)
    const [isFullscreen, setIsFullscreen] = useState(false)
    useEffect(() => {
        const syncFullscreen = () => setIsFullscreen(document.fullscreenElement === containerRef.current)
        document.addEventListener("fullscreenchange", syncFullscreen)
        return () => document.removeEventListener("fullscreenchange", syncFullscreen)
    }, [])
    const [showAutoplay, setShowAutoplay] = useState(false)
    const [isPiP, setIsPiP] = useState(false)
    const [playbackRate, setPlaybackRate] = useState(1)
    const [qualities, setQualities] = useState<
        {
            index: number
            height: number
            label: string
        }[]
    >([])

    const [currentQuality, setCurrentQuality] = useState(-1)
    const [autoQualityLabel, setAutoQualityLabel] = useState("")
    const [hlsAudioTracks, setHlsAudioTracks] = useState<{ index: number; label: string; lang?: string }[]>([])
    const [currentAudioTrack, setCurrentAudioTrack] = useState(-1)
    const pendingResumeTimeRef = useRef<number | null>(null)
    const lastSavedTimeRef = useRef<number>(0)
    const resumedMediaKeyRef = useRef<string>("")
    const userPickedAudioRef = useRef<boolean>(false)

    const historyKey = media
        ? media.type === "movie"
            ? `movie:${media.id}`
            : `episode:${media.id}:${media.seasonNumber ?? 1}:${media.episodeNumber ?? 1}`
        : ""

    // Auto-resume from saved watch history once per media item
    useEffect(() => {
        if (!historyKey || resumedMediaKeyRef.current === historyKey) return
        resumedMediaKeyRef.current = historyKey
        const saved = getProgress(historyKey)
        if (saved && saved.progress > 5 && saved.progress < saved.duration - 15) {
            pendingResumeTimeRef.current = saved.progress
        }
    }, [historyKey, getProgress])

    const controlsTimeoutRef = useRef<number | null>(null)
    const cleanupVideoListenersRef = useRef<(() => void) | null>(null)

    const selectedSource = media?.playback.selectedSource
    const embeddedIndex = selectedSubtitle?.url.startsWith("embedded:") ? Number(selectedSubtitle.url.slice(9)) : -1
    useEffect(() => {
        const hls = hlsRef.current
        if (hls) {
            hls.subtitleTrack = embeddedIndex
            hls.subtitleDisplay = embeddedIndex >= 0
        } else if (videoRef.current) {
            Array.from(videoRef.current.textTracks).forEach((track, i) => {
                if (track.kind === "subtitles" || track.kind === "captions")
                    track.mode = i === embeddedIndex ? "showing" : "disabled"
            })
        }
    }, [embeddedIndex, selectedSource])

    // Initialize HLS or Native Video
    useEffect(() => {
        const video = videoRef.current
        if (!video || !selectedSource) return

        // Preserve timestamp when switching sources (e.g. changing dubbing)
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
            setEmbedded(Array.from(video.textTracks).flatMap((track, i) => {
                if (!["subtitles", "captions"].includes(track.kind)) return []
                track.mode = "disabled"
                return [{url: "embedded:" + i, language: track.language, label: track.label || track.language, format: "vtt" as const}]
            }))
        }
        video.textTracks.addEventListener("addtrack", nativeTracks)
        // Tracks can already exist before the listener attaches (e.g. some mp4
        // containers load caption tracks with the manifest) — disable those too,
        // otherwise browsers auto-show the first embedded track (Persian/English).
        nativeTracks()
        async function initializeSource(video: HTMLVideoElement, source: NormalizedSource) {
            if (source.type === "hls") {
                const { default: Hls } = await import("hls.js")
                if (cancelled) return
                if (Hls.isSupported()) {
                    const hls = new Hls({
                        enableWorker: true,
                        lowLatencyMode: false,
                        // Start directly on 4K (2160p) when available while staying in Auto ABR mode:
                        // disable testBandwidth so hls.js doesn't waste a 720p probe fragment and
                        // downgrade initial resolution before 4K even starts.
                        startLevel: -1,
                        testBandwidth: false,
                        abrEwmaDefaultEstimate: 25_000_000,
                        abrBandWidthFactor: 0.9,
                        abrBandWidthUpFactor: 0.7,
                        capLevelToPlayerSize: false,
                        // Smooth playback buffer + next-segment prefetching to eliminate micro-stutters
                        startFragPrefetch: true,
                        maxBufferLength: 60,
                        maxMaxBufferLength: 120,
                        backBufferLength: 30,
                        fragLoadingMaxRetry: 4,
                        fragLoadingRetryDelay: 500,
                        manifestLoadingMaxRetry: 3,
                        levelLoadingMaxRetry: 3,
                    })
                    hls.loadSource(source.url)
                    hls.attachMedia(video)
                    hlsRef.current = hls
                    hls.subtitleDisplay = false
                    hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
                        if (cancelled) return
                        setEmbedded(hls.subtitleTracks.map((track, index) => ({
                            url: "embedded:" + index, label: track.name || track.lang || "Subtitle",
                            language: track.lang, format: "vtt",
                        })))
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

                    const formatLevelLabel = (level: { width?: number; height?: number; bitrate?: number }) => {
                        const w = level.width ?? 0
                        const h = level.height ?? 0
                        if (w >= 3840 || h >= 2160) return { height: 2160, label: "2160p" }
                        if (w >= 1920 || h >= 1080) return { height: 1080, label: "1080p" }
                        if (w >= 1280 || h >= 720) return { height: 720, label: "720p" }
                        if (w >= 854 || h >= 480) return { height: 480, label: "480p" }
                        if (w >= 640 || h >= 360) return { height: 360, label: "360p" }
                        if (h > 0) return { height: h, label: `${h}p` }
                        if ((level.bitrate ?? 0) > 0) return { height: 0, label: `${Math.round((level.bitrate! / 1_000_000) * 10) / 10} Mbps` }
                        return { height: 0, label: "" }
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
                        if (uniqueLevels.length === 0 && source.quality && source.quality !== "auto") {
                            const h = parseInt(source.quality, 10)
                            setQualities([{ index: 0, height: Number.isFinite(h) ? h : 0, label: source.quality }])
                        } else {
                            setQualities(uniqueLevels)
                        }
                    }

                    hls.on(Hls.Events.MANIFEST_PARSED, () => {
                        if (pendingResumeTimeRef.current !== null) {
                            // Clamp to the new source's duration — providers report
                            // inconsistent runtimes, so resuming past the end resets to 00:00.
                            // Note: many HLS manifests still report duration 0/NaN here —
                            // only clamp when a real duration is known.
                            const target = Number.isFinite(video.duration) && video.duration > 0
                                ? Math.min(pendingResumeTimeRef.current, Math.max(0, video.duration - 10))
                                : pendingResumeTimeRef.current
                            if (target > 1) video.currentTime = target
                            pendingResumeTimeRef.current = null
                        }
                        if (isPlaying) video.play().catch(() => setIsPlaying(false))
                        syncQualityLevels()
                        syncAudioTracks()
                        // In Auto mode, start loading from the highest resolution (e.g. 2160p)
                        // while keeping ABR adaptive if bandwidth later drops.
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

                    hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
                        if (cancelled) return
                        const lvl = hls.levels[data.level]
                        if (lvl) {
                            const label = formatLevelLabel(lvl).label
                            if (label) setAutoQualityLabel(label)
                        }
                    })

                    // Some manifests report levels only after details load — refresh.
                    hls.on(Hls.Events.LEVELS_UPDATED, () => {
                        if (cancelled) return
                        syncQualityLevels()
                    })

                    hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, syncAudioTracks)
                    hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_, data) => {
                        setCurrentAudioTrack(data.id)
                    })

                    // Gentle stall watchdog: only nudge the loader if genuinely stuck for >10s
                    // with <0.5s buffered ahead — never switch servers mid-playback (which causes skips).
                    let stallNudge: number | undefined
                    const onWaiting = () => {
                        if (stallNudge) clearTimeout(stallNudge)
                        stallNudge = window.setTimeout(() => {
                            if (cancelled || video.paused || video.readyState >= 3) return
                            let bufferedAhead = 0
                            for (let i = 0; i < video.buffered.length; i++) {
                                const start = video.buffered.start(i)
                                const end = video.buffered.end(i)
                                if (video.currentTime >= start - 0.5 && video.currentTime <= end) {
                                    bufferedAhead = Math.max(bufferedAhead, end - video.currentTime)
                                }
                            }
                            if (bufferedAhead < 0.5) {
                                try { hls.startLoad() } catch { /* already loading */ }
                            }
                        }, 10000)
                    }
                    const onPlaybackHealthy = () => {
                        if (stallNudge) { clearTimeout(stallNudge); stallNudge = undefined }
                    }
                    video.addEventListener("waiting", onWaiting)
                    video.addEventListener("playing", onPlaybackHealthy)
                    video.addEventListener("timeupdate", onPlaybackHealthy)
                    cleanupVideoListenersRef.current = () => {
                        video.removeEventListener("waiting", onWaiting)
                        video.removeEventListener("playing", onPlaybackHealthy)
                        video.removeEventListener("timeupdate", onPlaybackHealthy)
                        if (stallNudge) clearTimeout(stallNudge)
                    }

                    let recovered = false
                    let parseErrors = 0
                    const fallbackToNextSource = (reason: string) => {
                        const allSources = media?.playback.sources ?? []
                        const currentIdx = allSources.findIndex((s) => s.url === source.url)
                        const nextSource = currentIdx >= 0 ? allSources[currentIdx + 1] : undefined
                        if (nextSource) {
                            selectSource(nextSource)
                            return
                        }
                        setError(reason)
                    }
                    hls.on(Hls.Events.FRAG_BUFFERED, () => {
                        parseErrors = 0
                    })
                    hls.on(Hls.Events.ERROR, (_, data) => {
                        // Some upstream CDNs serve PNG-obfuscated or corrupt segments that trigger
                        // non-fatal FRAG_PARSING_ERROR loops forever without becoming fatal.
                        if (data.details === Hls.ErrorDetails.FRAG_PARSING_ERROR) {
                            parseErrors += 1
                            if (parseErrors >= 2) {
                                fallbackToNextSource("HLS Fragment Parsing Error")
                                return
                            }
                        }
                        if (!data.fatal) return
                        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) {
                            recovered = true
                            hls.recoverMediaError()
                            return
                        }
                        fallbackToNextSource(`HLS Fatal Error: ${data.type}`)
                    })
                } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
                    video.src = source.url
                }
            } else {
                video.src = source.url
            }
        }
        void initializeSource(video, selectedSource).catch(() => {
            if (!cancelled) { setIsLoading(false); setError("Unable to initialize video player") }
        })

        return () => {
            cancelled = true
            video.textTracks.removeEventListener("addtrack", nativeTracks)
            cleanupVideoListenersRef.current?.()
            cleanupVideoListenersRef.current = null
            // Capture BEFORE destroying HLS — detachMedia resets video.currentTime
            // to 0, so capturing in the next effect run always saw 0 (resume lost).
            if (video.currentTime > 1 && Number.isFinite(video.currentTime)) {
                pendingResumeTimeRef.current = video.currentTime
            }
            if (hlsRef.current) {
                hlsRef.current.destroy()
                hlsRef.current = null
            }
        }
    }, [selectedSource, setError, setIsLoading, setIsPlaying, setEmbedded])

    useEffect(() => {
        if (videoRef.current) {
            videoRef.current.playbackRate = playbackRate
        }
    }, [playbackRate])

    // Sync isPlaying state
    useEffect(() => {
        const video = videoRef.current
        if (!video) return

        if (isPlaying) {
            video.play().catch(() => setIsPlaying(false))
        } else {
            video.pause()
        }
    }, [isPlaying, setIsPlaying])

    // Sync volume/mute to video element
    useEffect(() => {
        if (videoRef.current) {
            videoRef.current.volume = isMuted ? 0 : volume
            videoRef.current.muted = isMuted
        }
    }, [volume, isMuted])

    useEffect(() => {
        const video = videoRef.current

        if (!video) return

        const handleEnterPiP = () => setIsPiP(true)
        const handleLeavePiP = () => setIsPiP(false)

        video.addEventListener("enterpictureinpicture", handleEnterPiP)
        video.addEventListener("leavepictureinpicture", handleLeavePiP)

        return () => {
            video.removeEventListener("enterpictureinpicture", handleEnterPiP)
            video.removeEventListener("leavepictureinpicture", handleLeavePiP)
        }
    }, [])

    const handleTimeUpdate = () => {
        if (videoRef.current) {
            const now = videoRef.current.currentTime
            const dur = videoRef.current.duration
            setCurrentTime(now)
            if (historyKey && Number.isFinite(dur) && dur > 0 && Math.abs(now - lastSavedTimeRef.current) >= 5) {
                lastSavedTimeRef.current = now
                updateProgress(historyKey, now, dur)
            }
            // One-shot lightweight letterbox detector (<0.5ms on a 64x36 canvas):
            // If a 16:9 encode has baked-in top/bottom black bars (like cinema 2.39:1 in 16:9),
            // automatically switch to object-cover so it fills wide viewports cleanly like 1080p cropped encodes.
            const srcKey = selectedSource?.url ?? null
            if (srcKey && letterboxCheckedForRef.current !== srcKey && now >= 2 && videoRef.current.readyState >= 2 && videoRef.current.videoWidth > 0) {
                const vw = videoRef.current.videoWidth
                const vh = videoRef.current.videoHeight
                const aspect = vw / vh
                if (aspect >= 1.65 && aspect <= 1.85) {
                    try {
                        const c = document.createElement("canvas")
                        c.width = 64
                        c.height = 36
                        const ctx = c.getContext("2d", { willReadFrequently: true })
                        if (ctx) {
                            ctx.drawImage(videoRef.current, 0, 0, 64, 36)
                            const { data } = ctx.getImageData(0, 0, 64, 36)
                            const bandLuma = (yStart: number, yEnd: number) => {
                                let sum = 0
                                let count = 0
                                for (let y = yStart; y < yEnd; y++) {
                                    for (let x = 4; x < 60; x += 2) {
                                        const idx = (y * 64 + x) * 4
                                        sum += 0.299 * data[idx]! + 0.587 * data[idx + 1]! + 0.114 * data[idx + 2]!
                                        count++
                                    }
                                }
                                return count ? sum / count : 0
                            }
                            const midLuma = bandLuma(11, 25)
                            // Only decide once a non-black scene frame is visible (skip dark studio intros)
                            if (midLuma > 18) {
                                letterboxCheckedForRef.current = srcKey
                                const topLuma = bandLuma(0, 4)
                                const botLuma = bandLuma(32, 36)
                                setAutoLetterbox(topLuma < 12 && botLuma < 12)
                            }
                        }
                    } catch {
                        letterboxCheckedForRef.current = srcKey
                    }
                } else {
                    letterboxCheckedForRef.current = srcKey
                }
            }

            // Client-side thumbnail cache: grab a small frame from the main video
            // every ~15s — already decoded, zero extra bandwidth. Hover previews
            // use these instantly; untouched regions fall back to live-seek/backdrop.
            const video = videoRef.current
            if (video.readyState >= 2 && video.videoWidth > 0 && now - lastThumbRef.current >= 15) {
                lastThumbRef.current = now
                const thumbCanvas = thumbCanvasRef.current ??= document.createElement("canvas")
                thumbCanvas.width = 160
                thumbCanvas.height = Math.round((160 * video.videoHeight) / video.videoWidth)
                const ctx = thumbCanvas.getContext("2d")
                if (ctx) {
                    try {
                        ctx.drawImage(video, 0, 0, thumbCanvas.width, thumbCanvas.height)
                        thumbnailsRef.current.set(now, thumbCanvas.toDataURL("image/jpeg", 0.5))
                        // Keep memory bounded (~2h movie at 15s ≈ 480 frames).
                        if (thumbnailsRef.current.size > 600) {
                            const firstKey = thumbnailsRef.current.keys().next().value
                            if (firstKey !== undefined) thumbnailsRef.current.delete(firstKey)
                        }
                    } catch { /* frame not paintable yet */ }
                }
            }
        }
    }

    const handleLoadedMetadata = () => {
        if (videoRef.current) {
            if (pendingResumeTimeRef.current !== null && Number.isFinite(videoRef.current.duration) && pendingResumeTimeRef.current < videoRef.current.duration) {
                videoRef.current.currentTime = pendingResumeTimeRef.current
                pendingResumeTimeRef.current = null
            }
            setDuration(videoRef.current.duration)
            setIsLoading(false)
        }
    }

    const handleEnded = () => {
        setIsPlaying(false)
        if (media?.type === "tv" && media.episodeNumber !== undefined) {
            setShowAutoplay(true)
        }
    }

    const handleMouseMove = () => {
        setShowControls(true)
        if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current)
        controlsTimeoutRef.current = window.setTimeout(() => setShowControls(false), 5000)
    }

    const togglePlay = () => setIsPlaying(!isPlaying)

    const handleSeek = (val: number[]) => {
        if (videoRef.current) {
            videoRef.current.currentTime = val[0]
            setCurrentTime(val[0])
        }
    }

    const togglePictureInPicture = async () => {
        const video = videoRef.current

        if (!video) return

        try {
            if (document.pictureInPictureElement) {
                await document.exitPictureInPicture()
                setIsPiP(false)
            } else {
                await video.requestPictureInPicture()
                setIsPiP(true)
            }
        } catch (err) {
            console.error("PiP failed:", err)
        }
    }

    const handleQualityChange = (level: number) => {
        if (!hlsRef.current) return

        hlsRef.current.currentLevel = level
        setCurrentQuality(level)
    }

    const handleAudioTrackChange = (trackIndex: number) => {
        if (!hlsRef.current) return
        userPickedAudioRef.current = true
        hlsRef.current.audioTrack = trackIndex
        setCurrentAudioTrack(trackIndex)
    }

    const toggleMute = () => setIsMuted(!isMuted)

    const handleVolumeChange = (val: number[]) => {
        setVolume(val[0])
        if (val[0] === 0) {
            setIsMuted(true)
        } else if (isMuted) {
            setIsMuted(false)
        }
    }

    const toggleFullscreen = async () => {
        if (!containerRef.current) return
        try {
            if (!document.fullscreenElement) await containerRef.current.requestFullscreen()
            else await document.exitFullscreen()
        } catch (error) {
            console.error("Fullscreen failed:", error)
        }
    }

    const has4kSupport = Boolean(
        media?.playback?.sources?.some((s) => /2160|4k/i.test(s.quality || "")) ||
            qualities.some((q) => q.height >= 2160 || /2160|4k/i.test(q.label))
    )

    useEffect(() => {
        if (has4kSupport && media?.id && media?.type) {
            remember4kTitle(media.type, media.id)
        }
    }, [has4kSupport, media?.id, media?.type])

    if (!selectedSource)
        return (
            <LoadingState
                message={
                    <div className={"flex flex-col items-center justify-center"}>
                        <span className={"text-lg"}>{t("states.resolving")}</span>
                        <span>{t("states.resolvingSub")}</span>
                    </div>
                }
            />
        )

    const syncBuffered = () => {
        const video = videoRef.current
        if (!video || !Number.isFinite(video.duration) || video.duration <= 0) {
            setBufferedPct(0)
            return
        }
        const now = video.currentTime
        let endPct = 0
        for (let i = 0; i < video.buffered.length; i++) {
            const start = video.buffered.start(i)
            const end = video.buffered.end(i)
            if (now >= start - 1 && end >= now) {
                endPct = Math.min(100, (end / video.duration) * 100)
                break
            }
        }
        setBufferedPct(endPct)
    }

    const isFilled = videoFitMode === "cover" || (videoFitMode === "auto" && autoLetterbox)
    const toggleVideoFit = () => setVideoFitMode(isFilled ? "contain" : "cover")

    return (
        <div ref={containerRef} className="group relative h-dvh w-full overflow-hidden bg-black" onMouseMove={handleMouseMove} onMouseLeave={() => setShowControls(false)}>
            {/* Screen lock: swallow every interaction while locked */}
            {screenLocked && (
                <div
                    className="absolute inset-0 z-30"
                    onMouseDown={e => e.stopPropagation()}
                    onMouseUp={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                    onDoubleClick={e => e.stopPropagation()}
                    onWheel={e => e.stopPropagation()}
                    onTouchStart={e => e.stopPropagation()}
                    onTouchEnd={e => e.stopPropagation()}
                    onContextMenu={e => e.preventDefault()}
                />
            )}

            {/* Padlock toggle — top-right corner, always reachable */}
            <button
                type="button"
                onClick={() => setScreenLocked(v => !v)}
                aria-label={screenLocked ? "Unlock screen" : "Lock screen"}
                title={screenLocked ? "Unlock screen" : "Lock screen"}
                className={`absolute top-3 right-3 z-40 flex h-9 w-9 items-center justify-center rounded-full text-white transition-opacity sm:top-4 sm:right-4 ${
                    screenLocked ? "bg-white/25 hover:bg-white/40" : "bg-black/45 backdrop-blur-sm hover:bg-white/20"
                } ${showControls || !isPlaying || screenLocked ? "opacity-100" : "opacity-0"}`}
            >
                {screenLocked ? <LockOpen className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            </button>

            <video
                ref={videoRef}
                className={`absolute inset-0 h-full w-full ${isFilled ? "object-cover" : "object-contain"}`}
                onTimeUpdate={() => {
                    handleTimeUpdate()
                    syncBuffered()
                }}
                onProgress={syncBuffered}
                onLoadedMetadata={handleLoadedMetadata}
                onDurationChange={event => {
                    setDuration(event.currentTarget.duration)
                    syncBuffered()
                }}
                onEnded={handleEnded}
                onSeeking={() => setIsSeeking(true)}
                onSeeked={(event) => {
                    setIsSeeking(false)
                    setCurrentTime(event.currentTarget.currentTime)
                    syncBuffered()
                }}
                onWaiting={() => setIsLoading(true)}
                onPlaying={() => {
                    setIsLoading(false)
                    setIsSeeking(false)
                }}
                onClick={togglePlay}
                preload="auto"
                crossOrigin="anonymous"
                poster={media?.backdropUrl.replace("w300", "original")}
                playsInline
            />

            {cues && <CustomSubtitles cues={cues} currentTime={currentTime - audioShift} hidden={isSeeking} />}

            {/* Centered play button while paused */}
            {!isPlaying && !isLoading && media && duration > 0 && (
                <button
                    type="button"
                    onClick={togglePlay}
                    aria-label="Play"
                    className="absolute left-1/2 top-1/2 z-20 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white shadow-lg backdrop-blur-sm transition-transform hover:scale-110 hover:bg-black/75"
                >
                    <Play className="h-8 w-8 fill-current pl-0.5" />
                </button>
            )}

            {/* Pause info overlay: kept mounted so the title logo stays decoded in GPU memory
                and shows instantaneously (0ms, no reload/flicker) on every pause */}
            {media && (
                <div
                    aria-hidden={isPlaying || isLoading || duration <= 0}
                    className={`pointer-events-none absolute bottom-16 left-0 z-20 max-w-[92%] px-4 pb-1 transition-opacity duration-200 sm:bottom-20 sm:max-w-2xl sm:px-6 ${
                        !isPlaying && !isLoading && duration > 0 ? "opacity-100 visible" : "opacity-0 invisible"
                    }`}
                >
                    <div className="relative">
                        {media.logoUrl ? (
                            <img
                                src={media.logoUrl.startsWith("http") ? media.logoUrl : `https://image.tmdb.org/t/p/w500${media.logoUrl}`}
                                alt={media.title}
                                loading="eager"
                                decoding="sync"
                                fetchPriority="high"
                                className="max-h-24 max-w-[320px] object-contain object-left drop-shadow-lg"
                            />
                        ) : (
                            <h2 className="text-2xl font-bold text-white drop-shadow-lg sm:text-3xl">
                                {media.title}
                                {media.type === "tv" && media.seasonNumber != null && (
                                    <span className="ml-2 align-middle text-base font-medium text-zinc-300">
                                        S{media.seasonNumber}·E{media.episodeNumber}
                                    </span>
                                )}
                            </h2>
                        )}
                        <div className="mt-1.5 flex items-center gap-2 text-sm text-zinc-300 drop-shadow">
                            {media.releaseDate && <span>{new Date(media.releaseDate).getFullYear()}</span>}
                            {media.runtime ? <span>· {Math.floor(media.runtime / 60)}h {media.runtime % 60}m</span> : null}
                            {media.rating ? <span>· ★ {media.rating.toFixed(1)}</span> : null}
                        </div>
                        {media.overview && (
                            <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-zinc-100 drop-shadow-md">{media.overview}</p>
                        )}
                    </div>
                </div>
            )}

            {activeIntro && (
                <button type="button" onClick={() => handleSeek([activeIntro.end])} className="absolute right-6 bottom-28 z-30 rounded-md border border-white/70 bg-black/75 px-5 py-3 text-sm font-semibold text-white hover:bg-white hover:text-black focus-visible:outline-2 focus-visible:outline-white">
                    {t("controls.skipIntro", { defaultValue: "Skip Intro" })}
                </button>
            )}

            {isLoading && !isPlaying && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/20 backdrop-blur-[2px]">
                    <LoadingState message={t("states.buffering")} />
                </div>
            )}

            <PlayerControls
                isPlaying={isPlaying}
                previewSourceUrl={media?.playback?.selectedSource?.url}
                thumbnails={thumbnailsRef}
                warmTime={Math.floor(currentTime / 10) * 10}
                buffered={bufferedPct}
                onDoubleClick={toggleFullscreen}
                onWheel={(e: React.WheelEvent<HTMLDivElement>) => {
                    // scroll up = increase volume
                    const delta = -e.deltaY * 0.001

                    const newVolume = Math.max(0, Math.min(1, volume + delta))

                    setVolume(newVolume)

                    if (newVolume === 0) {
                        setIsMuted(true)
                    } else if (isMuted) {
                        setIsMuted(false)
                    }
                }}
                currentTime={currentTime}
                onDivClick={togglePlay}
                duration={duration}
                volume={volume}
                isMuted={isMuted}
                isFullscreen={isFullscreen}
                isFilled={isFilled}
                onToggleVideoFit={toggleVideoFit}
                onTogglePlay={togglePlay}
                onSeek={handleSeek}
                onToggleMute={toggleMute}
                onVolumeChange={handleVolumeChange}
                onToggleFullscreen={toggleFullscreen}
                show={(showControls || !isPlaying) && !screenLocked}
                ref={settingsRef}
                isPiP={isPiP}
                onTogglePiP={togglePictureInPicture}
                playbackRate={playbackRate}
                onPlaybackRateChange={setPlaybackRate}
                qualities={qualities}
                currentQuality={currentQuality}
                autoQualityLabel={autoQualityLabel}
                onQualityChange={handleQualityChange}
                hlsAudioTracks={hlsAudioTracks}
                currentAudioTrack={currentAudioTrack}
                onAudioTrackChange={handleAudioTrackChange}
            />

            <EpisodeAutoplayOverlay
                show={showAutoplay}
                onNext={() => {
                    setShowAutoplay(false)
                    handleEpisodeEnded()
                }}
                onCancel={() => setShowAutoplay(false)}
            />
        </div>
    )
}
