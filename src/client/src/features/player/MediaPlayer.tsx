import React, { useEffect, useRef, useState } from "react"
import { Play, Lock, LockOpen } from "lucide-react"
import { useTranslation } from "react-i18next"
import { usePlayerState } from "./hooks/usePlayerState"
import { PlayerControls } from "./PlayerControls"
import { LoadingState } from "./LoadingState"
import { PauseOverlay } from "./PauseOverlay"
import { useEpisodeAutoplay } from "./hooks/useEpisodeAutoplay"
import { useSkipIntro } from "./hooks/useSkipIntro"
import { useHlsPlayer } from "./hooks/useHlsPlayer"
import { EpisodeAutoplayOverlay } from "./EpisodeAutoplayOverlay"
import { useSubtitles } from "@/features/player/hooks/useSubtitles.ts"
import { CustomSubtitles } from "@/features/player/CustomSubtitles"
import { useHistory } from "@/hooks/use-history"

export function MediaPlayer() {
    const videoRef = useRef<HTMLVideoElement>(null)
    const containerRef = useRef<HTMLDivElement>(null)
    const settingsRef = useRef<HTMLDivElement>(null)

    const { media, isPlaying, isLoading, currentTime, duration, volume, isMuted, setIsPlaying, setIsLoading, setCurrentTime, setDuration, setVolume, setIsMuted, setError, selectSource } = usePlayerState()
    const { t } = useTranslation("player")

    const { handleEpisodeEnded } = useEpisodeAutoplay()
    const { cues, audioShift, selectedSubtitle, setEmbedded } = useSubtitles()
    const { getProgress, updateProgress } = useHistory()
    const { segments: skipSegments, activeSegment } = useSkipIntro(media, duration, currentTime)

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

    const selectedSource = media?.playback.selectedSource

    // Reset auto-letterbox whenever the selected source changes
    useEffect(() => {
        setAutoLetterbox(false)
        setVideoFitMode("auto")
        letterboxCheckedForRef.current = null
    }, [selectedSource?.url])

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
    const [brightness, setBrightness] = useState(100)
    const [dimOnPause, setDimOnPause] = useState<boolean>(() => {
        try {
            return localStorage.getItem("sura:player:dimOnPause") !== "false"
        } catch {
            return true
        }
    })
    const [autoSkipIntro, setAutoSkipIntro] = useState<boolean>(() => {
        try {
            return localStorage.getItem("sura:player:autoSkipIntro") === "true"
        } catch {
            return false
        }
    })
    const [autoSkipRecap, setAutoSkipRecap] = useState<boolean>(() => {
        try {
            return localStorage.getItem("sura:player:autoSkipRecap") === "true"
        } catch {
            return false
        }
    })
    const [autoSkipCredits, setAutoSkipCredits] = useState<boolean>(() => {
        try {
            return localStorage.getItem("sura:player:autoSkipCredits") === "true"
        } catch {
            return false
        }
    })
    const [sleepTimer, setSleepTimer] = useState<number | "end" | null>(null)
    const autoSkippedKeyRef = useRef<string>("")

    useEffect(() => {
        try { localStorage.setItem("sura:player:dimOnPause", String(dimOnPause)) } catch {}
    }, [dimOnPause])
    useEffect(() => {
        try { localStorage.setItem("sura:player:autoSkipIntro", String(autoSkipIntro)) } catch {}
    }, [autoSkipIntro])
    useEffect(() => {
        try { localStorage.setItem("sura:player:autoSkipRecap", String(autoSkipRecap)) } catch {}
    }, [autoSkipRecap])
    useEffect(() => {
        try { localStorage.setItem("sura:player:autoSkipCredits", String(autoSkipCredits)) } catch {}
    }, [autoSkipCredits])

    useEffect(() => {
        if (typeof sleepTimer !== "number") return
        const timer = window.setTimeout(() => {
            setIsPlaying(false)
            setSleepTimer(null)
        }, sleepTimer * 60_000)
        return () => clearTimeout(timer)
    }, [sleepTimer, setIsPlaying])

    useEffect(() => {
        if (!activeSegment || !isPlaying) return
        const shouldSkip =
            (activeSegment.type === "intro" && autoSkipIntro) ||
            (activeSegment.type === "recap" && autoSkipRecap) ||
            (activeSegment.type === "credits" && autoSkipCredits)
        if (!shouldSkip) return
        const segKey = `${selectedSource?.url ?? ""}:${activeSegment.type}:${Math.round(activeSegment.start)}`
        if (autoSkippedKeyRef.current === segKey) return
        autoSkippedKeyRef.current = segKey
        if (videoRef.current) {
            videoRef.current.currentTime = activeSegment.end
            setCurrentTime(activeSegment.end)
        }
    }, [activeSegment, isPlaying, autoSkipIntro, autoSkipRecap, autoSkipCredits, selectedSource?.url, setCurrentTime])

    const handleScreenshot = () => {
        const video = videoRef.current
        if (!video || video.videoWidth === 0 || video.videoHeight === 0) return
        try {
            const canvas = document.createElement("canvas")
            canvas.width = video.videoWidth
            canvas.height = video.videoHeight
            const ctx = canvas.getContext("2d")
            if (!ctx) return
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
            const a = document.createElement("a")
            const safeTitle = (media?.title || "suraweb").replace(/[^a-z0-9-_]+/gi, "_")
            a.download = `${safeTitle}_${Math.floor(video.currentTime)}s.png`
            a.href = canvas.toDataURL("image/png")
            a.click()
        } catch {
            // Ignore cross-origin canvas taint
        }
    }
    const pendingResumeTimeRef = useRef<number | null>(null)
    const lastSavedTimeRef = useRef<number>(0)
    const resumedMediaKeyRef = useRef<string>("")
    const controlsTimeoutRef = useRef<number | null>(null)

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

    const {
        qualities,
        currentQuality,
        autoQualityLabel,
        hlsAudioTracks,
        currentAudioTrack,
        handleQualityChange,
        handleAudioTrackChange,
    } = useHlsPlayer({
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
    })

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

    const syncBuffered = () => {
        const video = videoRef.current
        if (!video || !Number.isFinite(video.duration) || video.duration <= 0) {
            setBufferedPct(0)
            return
        }
        const now = video.currentTime
        let maxEnd = now
        for (let i = 0; i < video.buffered.length; i++) {
            const start = video.buffered.start(i)
            const end = video.buffered.end(i)
            if (end >= now && start <= maxEnd + 2) {
                maxEnd = Math.max(maxEnd, end)
            }
        }
        setBufferedPct(maxEnd > now ? Math.min(100, (maxEnd / video.duration) * 100) : 0)
    }

    // Keep the buffer strip fresh even while paused (timeupdate/progress
    // don't fire reliably when the video isn't playing).
    useEffect(() => {
        const id = setInterval(syncBuffered, 1000)
        return () => clearInterval(id)
    }, [])

    if (!selectedSource)
        return (
            <LoadingState
                message={
                    <div className="flex flex-col items-center justify-center gap-1.5 text-center">
                        <span className="text-base font-medium text-foreground/90 sm:text-lg">{t("states.resolving")}</span>
                        <span className="text-xs leading-relaxed text-muted-foreground sm:text-sm">{t("states.resolvingSub")}</span>
                    </div>
                }
            />
        )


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
                {screenLocked ? <Lock className="h-5 w-5" /> : <LockOpen className="h-5 w-5" />}
            </button>

            <video
                ref={videoRef}
                className={`absolute inset-0 h-full w-full ${isFilled ? "object-cover" : "object-contain"}`}
                style={brightness !== 100 ? { filter: `brightness(${brightness}%)` } : undefined}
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

            <CustomSubtitles cues={cues ?? []} currentTime={currentTime - audioShift} hidden={isSeeking} />

            {/* Centered play button while paused */}
            {!isPlaying && !isLoading && media && duration > 0 && (
                <button
                    type="button"
                    onClick={togglePlay}
                    aria-label="Play"
                    className="absolute left-1/2 top-1/2 z-10 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white shadow-lg backdrop-blur-sm transition-transform hover:scale-110 hover:bg-black/75"
                >
                    <Play className="h-8 w-8 fill-current pl-0.5" />
                </button>
            )}

            {media && <PauseOverlay media={media} visible={dimOnPause && !isPlaying && !isLoading && duration > 0} />}

            {activeSegment && (
                <button
                    type="button"
                    onClick={() => handleSeek([activeSegment.end])}
                    className={`absolute right-6 bottom-28 z-30 rounded-md border bg-black/75 px-5 py-3 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white hover:text-black focus-visible:outline-2 focus-visible:outline-white ${
                        activeSegment.type === "intro"
                            ? "border-amber-400/80"
                            : activeSegment.type === "recap"
                              ? "border-sky-400/80"
                              : activeSegment.type === "credits"
                                ? "border-violet-400/80"
                                : "border-emerald-400/80"
                    }`}
                >
                    {activeSegment.type === "intro"
                        ? t("controls.skipIntro", { defaultValue: "Skip Intro" })
                        : activeSegment.type === "recap"
                          ? "Skip Recap"
                          : activeSegment.type === "credits"
                            ? "Skip Credits"
                            : "Skip Preview"}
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
                skipSegments={skipSegments}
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
                brightness={brightness}
                onBrightnessChange={setBrightness}
                dimOnPause={dimOnPause}
                onDimOnPauseChange={setDimOnPause}
                autoSkipIntro={autoSkipIntro}
                onAutoSkipIntroChange={setAutoSkipIntro}
                autoSkipRecap={autoSkipRecap}
                onAutoSkipRecapChange={setAutoSkipRecap}
                autoSkipCredits={autoSkipCredits}
                onAutoSkipCreditsChange={setAutoSkipCredits}
                sleepTimer={sleepTimer}
                onSleepTimerChange={setSleepTimer}
                onScreenshot={handleScreenshot}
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
