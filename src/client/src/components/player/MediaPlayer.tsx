import React, { useEffect, useRef, useState } from "react"
import Hls from "hls.js"
import { useTranslation } from "react-i18next"
import { usePlayerState } from "./hooks/usePlayerState"
import { PlayerControls } from "./PlayerControls"
import { LoadingState } from "./LoadingState"
import { useEpisodeAutoplay } from "./hooks/useEpisodeAutoplay"
import { EpisodeAutoplayOverlay } from "./EpisodeAutoplayOverlay"
import { useSubtitles } from "@/components/player/hooks/useSubtitles.ts"
import { CustomSubtitles } from "@/components/player/CustomSubtitles"
import { useHistory } from "@/hooks/use-history"
import { findOriginalAudioTrackIndex } from "./utils/audio-language"

export function MediaPlayer() {
    const videoRef = useRef<HTMLVideoElement>(null)
    const containerRef = useRef<HTMLDivElement>(null)
    const hlsRef = useRef<Hls | null>(null)

    const { media, isPlaying, isLoading, currentTime, duration, volume, isMuted, setIsPlaying, setIsLoading, setCurrentTime, setDuration, setVolume, setIsMuted, setError, selectSource } = usePlayerState()
    const { t } = useTranslation("player")

    const { handleEpisodeEnded } = useEpisodeAutoplay()
    const { selectedSubtitle } = useSubtitles()
    const { getProgress, updateProgress } = useHistory()

    const [showControls, setShowControls] = useState(true)
    const [isFullscreen, setIsFullscreen] = useState(false)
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

    const selectedSource = media?.playback.selectedSource

    // Initialize HLS or Native Video
    useEffect(() => {
        const video = videoRef.current
        if (!video || !selectedSource) return

        // Preserve timestamp when switching sources (e.g. changing dubbing)
        if (video.currentTime > 1 && Number.isFinite(video.currentTime)) {
            pendingResumeTimeRef.current = video.currentTime
        }

        setIsLoading(true)
        setHlsAudioTracks([])
        setCurrentAudioTrack(-1)
        userPickedAudioRef.current = false

        if (selectedSource.type === "hls") {
            if (Hls.isSupported()) {
                const hls = new Hls({
                    enableWorker: true,
                    lowLatencyMode: false,
                })
                hls.loadSource(selectedSource.url)
                hls.attachMedia(video)
                hlsRef.current = hls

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

                hls.on(Hls.Events.MANIFEST_PARSED, () => {
                    if (pendingResumeTimeRef.current !== null) {
                        video.currentTime = pendingResumeTimeRef.current
                        pendingResumeTimeRef.current = null
                    }
                    if (isPlaying) video.play().catch(() => setIsPlaying(false))
                    const levels = hls.levels.map((level, index) => ({
                        index,
                        height: level.height,
                        label: `${level.height}p`,
                    }))

                    setQualities(levels)
                    syncAudioTracks()
                    setIsLoading(false)
                })

                hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, syncAudioTracks)
                hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_, data) => {
                    setCurrentAudioTrack(data.id)
                })

                let recovered = false
                hls.on(Hls.Events.ERROR, (_, data) => {
                    if (!data.fatal) return
                    if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) {
                        recovered = true
                        hls.recoverMediaError()
                        return
                    }
                    const allSources = media?.playback.sources ?? []
                    const currentIdx = allSources.findIndex((s) => s.url === selectedSource.url)
                    const nextSource = currentIdx >= 0 ? allSources[currentIdx + 1] : undefined
                    if (nextSource) {
                        selectSource(nextSource)
                        return
                    }
                    setError(`HLS Fatal Error: ${data.type}`)
                })
            } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
                video.src = selectedSource.url
            }
        } else {
            video.src = selectedSource.url
        }

        return () => {
            if (hlsRef.current) {
                hlsRef.current.destroy()
                hlsRef.current = null
            }
        }
    }, [selectedSource, setError, setIsLoading, setIsPlaying])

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
        controlsTimeoutRef.current = setTimeout(() => setShowControls(false), 3000)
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

    const toggleFullscreen = () => {
        if (!containerRef.current) return
        if (!document.fullscreenElement) {
            containerRef.current.requestFullscreen()
            setIsFullscreen(true)
        } else {
            document.exitFullscreen()
            setIsFullscreen(false)
        }
    }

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

    return (
        <div ref={containerRef} className="group relative h-screen w-full overflow-hidden" onMouseMove={handleMouseMove} onMouseLeave={() => setShowControls(false)}>
            <video
                ref={videoRef}
                className="h-full w-full"
                onTimeUpdate={handleTimeUpdate}
                onLoadedMetadata={handleLoadedMetadata}
                onEnded={handleEnded}
                onWaiting={() => setIsLoading(true)}
                onPlaying={() => setIsLoading(false)}
                onClick={togglePlay}
                preload="auto"
                crossOrigin="anonymous"
                poster={media?.backdropUrl.replace("w300", "original")}
                playsInline
            />

            {selectedSubtitle && <CustomSubtitles url={selectedSubtitle.url} currentTime={currentTime} />}

            {isLoading && !isPlaying && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/20 backdrop-blur-[2px]">
                    <LoadingState message={t("states.buffering")} />
                </div>
            )}

            <PlayerControls
                isPlaying={isPlaying}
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
                onTogglePlay={togglePlay}
                onSeek={handleSeek}
                onToggleMute={toggleMute}
                onVolumeChange={handleVolumeChange}
                onToggleFullscreen={toggleFullscreen}
                show={showControls || !isPlaying}
                ref={containerRef}
                isPiP={isPiP}
                onTogglePiP={togglePictureInPicture}
                playbackRate={playbackRate}
                onPlaybackRateChange={setPlaybackRate}
                qualities={qualities}
                currentQuality={currentQuality}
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
