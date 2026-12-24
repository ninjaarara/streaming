import React, { useEffect, useRef, useState, type WheelEventHandler } from "react"
import { Play, Pause, Maximize, Minimize, Volume2, VolumeX, Undo, Redo, PictureInPicture, PictureInPicture2, Expand, Shrink } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { Slider, type SliderMarker } from "@/components/ui/slider"
import { formatTime } from "./utils/time"
import type { SkipSegment, SkipSegmentType } from "./hooks/useSkipIntro"
import { PlayerSettings } from "./PlayerSettings"
import { PlayerEpisodeControls } from "./PlayerEpisodePicker"
import { SeekPreview } from "./SeekPreview"
import { usePlayerState } from "./hooks/usePlayerState"
import { useIsTouch } from "@/hooks/use-mobile"

interface PlayerControlsProps {
    isPlaying: boolean
    previewSourceUrl?: string
    currentTime: number
    duration: number
    volume: number
    isMuted: boolean
    isFullscreen: boolean
    isFilled?: boolean
    onToggleVideoFit?: () => void
    onTogglePlay: () => void
    onSeek: (time: number[]) => void
    onToggleMute: () => void
    onVolumeChange: (volume: number[]) => void
    onToggleFullscreen: () => void
    onDivClick: () => void
    onDoubleClick: () => void
    onWheel: WheelEventHandler<HTMLDivElement>
    show: boolean
    ref: React.RefObject<HTMLDivElement | null>
    thumbnails: React.RefObject<Map<number, string>>
    warmTime: number
    buffered?: number
    skipSegments?: SkipSegment[]
    isPiP: boolean
    onTogglePiP: () => void
    playbackRate: number
    onPlaybackRateChange: (rate: number) => void

    qualities: {
        index: number
        height: number
        label: string
    }[]

    currentQuality: number
    autoQualityLabel?: string
    onQualityChange: (level: number) => void

    hlsAudioTracks: {
        index: number
        label: string
        lang?: string
    }[]
    currentAudioTrack: number
    onAudioTrackChange: (trackIndex: number) => void
    brightness: number
    onBrightnessChange: (value: number) => void
    dimOnPause: boolean
    onDimOnPauseChange: (value: boolean) => void
    autoSkipIntro: boolean
    onAutoSkipIntroChange: (value: boolean) => void
    autoSkipRecap: boolean
    onAutoSkipRecapChange: (value: boolean) => void
    autoSkipCredits: boolean
    onAutoSkipCreditsChange: (value: boolean) => void
    sleepTimer: number | "end" | null
    onSleepTimerChange: (value: number | "end" | null) => void
    onScreenshot: () => void
}

export function PlayerControls({
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    isFullscreen,
    isFilled = false,
    onToggleVideoFit,
    onTogglePlay,
    onSeek,
    onToggleMute,
    onVolumeChange,
    onToggleFullscreen,
    show,
    onDoubleClick,
    onDivClick,
    onWheel,
    ref,
    thumbnails,
    warmTime,
    buffered,
    skipSegments,
    isPiP,
    onTogglePiP,
    playbackRate,
    onPlaybackRateChange,
    qualities,
    currentQuality,
    autoQualityLabel,
    previewSourceUrl,
    onQualityChange,
    hlsAudioTracks,
    currentAudioTrack,
    onAudioTrackChange,
    brightness,
    onBrightnessChange,
    dimOnPause,
    onDimOnPauseChange,
    autoSkipIntro,
    onAutoSkipIntroChange,
    autoSkipRecap,
    onAutoSkipRecapChange,
    autoSkipCredits,
    onAutoSkipCreditsChange,
    sleepTimer,
    onSleepTimerChange,
    onScreenshot,
}: PlayerControlsProps) {
    const { t } = useTranslation("player")
    const { media } = usePlayerState()
    const isTouch = useIsTouch()
    // Host for the settings popover portal — must live INSIDE the player DOM so
    // the panel also renders in fullscreen (a body portal is invisible there).
    const settingsHostRef = useRef<HTMLDivElement>(null)
    const [hover, setHover] = useState<{ x: number; time: number; width: number; margin: number } | null>(null)
    const segmentStyleMap: Record<SkipSegmentType, { colorClass: string; badgeClass: string; label: string }> = {
        intro: { colorClass: "bg-amber-400/90", badgeClass: "bg-amber-400/20 text-amber-300 border-amber-400/40", label: "Intro" },
        recap: { colorClass: "bg-sky-400/90", badgeClass: "bg-sky-400/20 text-sky-300 border-sky-400/40", label: "Recap" },
        credits: { colorClass: "bg-violet-400/90", badgeClass: "bg-violet-400/20 text-violet-300 border-violet-400/40", label: "Credits" },
        preview: { colorClass: "bg-emerald-400/90", badgeClass: "bg-emerald-400/20 text-emerald-300 border-emerald-400/40", label: "Preview" },
    }
    const sliderMarkers: SliderMarker[] =
        duration > 0 && skipSegments?.length
            ? skipSegments.map((seg) => ({
                  startPct: (seg.start / duration) * 100,
                  endPct: (seg.end / duration) * 100,
                  colorClass: segmentStyleMap[seg.type].colorClass,
                  label: segmentStyleMap[seg.type].label,
              }))
            : []
    const hoveredSegment = hover && skipSegments?.find((seg) => hover.time >= seg.start && hover.time <= seg.end)
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Ignore when typing in inputs/textareas
            const target = e.target as HTMLElement
            const tag = target?.tagName?.toLowerCase()

            if (tag === "input" || tag === "textarea" || target?.isContentEditable) {
                return
            }

            switch (e.code) {
                case "Space":
                    e.preventDefault()
                    onTogglePlay()
                    break

                case "ArrowLeft":
                    e.preventDefault()
                    onSeek([Math.max(0, currentTime - 10)])
                    break

                case "ArrowRight":
                    e.preventDefault()
                    onSeek([Math.min(duration, currentTime + 10)])
                    break

                case "ArrowUp":
                    e.preventDefault()
                    onVolumeChange([Math.min(1, Number((volume + 0.05).toFixed(2)))])
                    break

                case "ArrowDown":
                    e.preventDefault()
                    onVolumeChange([Math.max(0, Number((volume - 0.05).toFixed(2)))])
                    break
            }
        }

        window.addEventListener("keydown", handleKeyDown)

        return () => {
            window.removeEventListener("keydown", handleKeyDown)
        }
    }, [currentTime, duration, volume, onTogglePlay, onSeek, onVolumeChange])

    return (
        <div
            className={`absolute inset-0 z-20 flex flex-col justify-between bg-linear-to-t from-black/80 via-transparent to-black/60 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(1rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-opacity duration-300 ${
                show ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
            onClick={onDivClick}
            onDoubleClick={onDoubleClick}
            onWheel={onWheel}
        >
            {/* Top Title & Episode Info Bar — keep clear of the page back button on narrow screens */}
            <div className="pointer-events-none flex items-center justify-center pl-28 pr-3 pt-1 text-center sm:px-24">
                {media && (
                    <div className="max-w-xl truncate">
                        <p className="truncate text-sm font-semibold text-white drop-shadow-sm sm:text-base">{media.title}</p>
                        {media.type === "tv" && media.seasonNumber !== undefined && media.episodeNumber !== undefined && (
                            <p className="truncate text-xs font-medium text-white/75 drop-shadow-sm">
                                S{media.seasonNumber} · E{media.episodeNumber}
                                {media.episodeTitle ? ` — ${media.episodeTitle}` : ""}
                            </p>
                        )}
                    </div>
                )}
            </div>

            <div className="mx-auto w-full space-y-2" onClick={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                {/* Progress Bar */}
                <div
                    className="group relative py-2"
                    onMouseMove={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect()
                        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
                        const margin = matchMedia("(min-width: 640px)").matches ? 100 : 72
                        setHover({ x: ratio * rect.width, time: ratio * duration, width: rect.width, margin })
                    }}
                    onMouseLeave={() => setHover(null)}
                >
                    {previewSourceUrl && duration > 0 && (!isTouch || hover) && (
                        <div
                            style={hover ? { left: Math.min(Math.max(hover.x, hover.margin), hover.width - hover.margin) } : undefined}
                            className={hover ? "absolute" : "hidden"}
                        >
                            {/* On desktop, stay mounted to pre-warm the low-quality preview stream around the playhead.
                                On touch devices, skip background pre-warm to save mobile bandwidth, battery, and GPU. */}
                            <SeekPreview src={previewSourceUrl} time={hover ? hover.time : warmTime} duration={duration} thumbnails={thumbnails} isHovering={Boolean(hover)} />
                        </div>
                    )}
                    {hover && hoveredSegment && (
                        <div
                            style={{ left: Math.min(Math.max(hover.x, 36), hover.width - 36) }}
                            className={`pointer-events-none absolute -top-6 z-30 -translate-x-1/2 rounded border px-2 py-0.5 text-[10px] font-semibold tracking-wide backdrop-blur-sm ${segmentStyleMap[hoveredSegment.type].badgeClass}`}
                        >
                            {segmentStyleMap[hoveredSegment.type].label}
                        </div>
                    )}
                    <Slider
                        value={[currentTime]}
                        max={duration}
                        step={1}
                        onValueChange={onSeek}
                        buffered={buffered}
                        markers={sliderMarkers}
                        className="cursor-pointer [&_[data-slot=slider-thumb]]:transition-shadow hover:[&_[data-slot=slider-thumb]]:shadow-[0_0_0_6px_rgba(255,255,255,0.25),0_0_18px_rgba(255,255,255,0.8)]"
                    />
                </div>

                <div className="flex items-center justify-between gap-2 sm:gap-4">
                    <div className="flex items-center gap-1 sm:gap-2">
                        <Button variant="ghost" size="icon" className="size-11 text-white hover:bg-white/20 sm:size-9" onClick={() => onSeek([Math.max(0, currentTime - 10)])} title={t("controls.back")}>
                            <Undo width={20} height={20} />
                        </Button>

                        <Button variant="ghost" size="icon" onClick={onTogglePlay} className="size-11 text-white hover:bg-white/20 sm:size-9" title={isPlaying ? t("controls.pause") : t("controls.play")}>
                            {isPlaying ? <Pause className="h-6 w-6 fill-current" /> : <Play className="h-6 w-6 fill-current" />}
                        </Button>

                        <Button variant="ghost" size="icon" onClick={() => onSeek([Math.min(duration, currentTime + 10)])} className="size-11 text-white hover:bg-white/20 sm:size-9" title={t("controls.forward")}>
                            <Redo width={20} height={20} />
                        </Button>

                        <div className="ml-2 hidden items-center gap-2 sm:ml-4 sm:flex">
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={onToggleMute}
                                className="text-white hover:bg-white/20"
                                title={isMuted || volume === 0 ? t("controls.unmute") : t("controls.mute")}
                            >
                                {isMuted || volume === 0 ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
                            </Button>

                            <div className="w-24">
                                <Slider value={[isMuted ? 0 : volume * 100]} max={100} step={1} onValueChange={(v) => onVolumeChange([v[0] / 100])} className="cursor-pointer" />
                            </div>
                        </div>

                        <div className="ml-1 text-xs font-medium text-white/90 tabular-nums sm:ml-4 sm:text-sm">
                            {formatTime(currentTime)} / {formatTime(duration)}
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <PlayerEpisodeControls />

                        <div ref={settingsHostRef} className="flex items-center">
                            <PlayerSettings
                                ref={settingsHostRef}
                                playbackRate={playbackRate}
                                onPlaybackRateChange={onPlaybackRateChange}
                                qualities={qualities}
                                currentQuality={currentQuality}
                                autoQualityLabel={autoQualityLabel}
                                onQualityChange={onQualityChange}
                                hlsAudioTracks={hlsAudioTracks}
                                currentAudioTrack={currentAudioTrack}
                                onAudioTrackChange={onAudioTrackChange}
                                isFilled={isFilled}
                                onToggleVideoFit={onToggleVideoFit}
                                isPiP={isPiP}
                                onTogglePiP={onTogglePiP}
                                brightness={brightness}
                                onBrightnessChange={onBrightnessChange}
                                dimOnPause={dimOnPause}
                                onDimOnPauseChange={onDimOnPauseChange}
                                autoSkipIntro={autoSkipIntro}
                                onAutoSkipIntroChange={onAutoSkipIntroChange}
                                autoSkipRecap={autoSkipRecap}
                                onAutoSkipRecapChange={onAutoSkipRecapChange}
                                autoSkipCredits={autoSkipCredits}
                                onAutoSkipCreditsChange={onAutoSkipCreditsChange}
                                sleepTimer={sleepTimer}
                                onSleepTimerChange={onSleepTimerChange}
                                onScreenshot={onScreenshot}
                            />
                        </div>

                        <Button variant="ghost" size="icon" onClick={onTogglePiP} className="hidden text-white hover:bg-white/20 sm:inline-flex" title={isPiP ? "Exit Picture in Picture" : "Picture in Picture"}>
                            {isPiP ? <PictureInPicture2 className="h-5 w-5" /> : <PictureInPicture className="h-5 w-5" />}
                        </Button>

                        {onToggleVideoFit && (
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={onToggleVideoFit}
                                className={`size-11 hover:bg-white/20 sm:size-9 ${isFilled ? "text-primary" : "text-white"}`}
                                title={isFilled ? "Fit video (original framing)" : "Fill screen (crop black bars)"}
                            >
                                {isFilled ? <Shrink className="h-5 w-5" /> : <Expand className="h-5 w-5" />}
                            </Button>
                        )}

                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={onToggleFullscreen}
                            className="size-11 text-white hover:bg-white/20 sm:size-9"
                            title={isFullscreen ? t("controls.exitFullscreen") : t("controls.fullscreen")}
                        >
                            {isFullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    )
}
