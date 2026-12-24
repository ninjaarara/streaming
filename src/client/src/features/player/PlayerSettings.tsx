import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import {
    Camera,
    Captions,
    Check,
    ChevronLeft,
    ChevronRight,
    Clock,
    Expand,
    Keyboard,
    Monitor,
    PictureInPicture2,
    RotateCcw,
    Search,
    Settings,
    SlidersHorizontal,
    Volume2,
    X,
} from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { Slider } from "@/components/ui/slider"
import { useMediaWatchContext } from "./providers/MediaWatchProvider"
import { useSubtitles } from "./hooks/useSubtitles"
import { useAudioTracks } from "./hooks/useAudioTracks"
import { normalizeQuality } from "@/lib/strings.utils.ts"
import { getPreferredSource, isDubbedSource, isLk21SubIndoSource, isOriginalSource, qualityScore } from "./utils/playback"
import { formatTime } from "./utils/time"

type SettingsView = "main" | "quality" | "subtitles" | "audio" | "server" | "playback" | "sleep" | "shortcuts"

interface PlayerSettingsProps {
    ref: React.RefObject<HTMLDivElement | null>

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

    isFilled?: boolean
    onToggleVideoFit?: () => void
    isPiP?: boolean
    onTogglePiP?: () => void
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

function ToggleSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            onClick={() => onChange(!checked)}
            className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:text-white"
        >
            <span className="text-sm font-medium text-white/90">{label}</span>
            <span
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    checked ? "bg-sky-400" : "bg-white/20"
                }`}
            >
                <span
                    className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${
                        checked ? "translate-x-5.5" : "translate-x-0.5"
                    }`}
                />
            </span>
        </button>
    )
}

export function PlayerSettings({
    ref,
    playbackRate,
    onPlaybackRateChange,
    qualities,
    currentQuality,
    autoQualityLabel,
    onQualityChange,
    hlsAudioTracks,
    currentAudioTrack,
    onAudioTrackChange,
    isFilled = false,
    onToggleVideoFit,
    onTogglePiP,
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
}: PlayerSettingsProps) {
    const { t } = useTranslation("player")
    const { state, selectSource, subtitleOffset, setSubtitleOffset } = useMediaWatchContext()
    const { subtitles, selectedSubtitle, selectSubtitle, subtitleEndTimes, burnedIn, checking, ready, corrections, aligned, requestLanguages, generating, failed } = useSubtitles()
    const { audioTracks, selectedAudioTrack, selectAudioTrack } = useAudioTracks()

    const [open, setOpen] = useState(false)
    const [view, setView] = useState<SettingsView>("main")
    const [subSearch, setSubSearch] = useState("")

    const sources = useMemo(() => {
        return state.media?.playback.sources ? [...state.media.playback.sources] : []
    }, [state.media?.playback.sources])

    const selectedSource = state.media?.playback.selectedSource
    const originalLanguage = state.media?.originalLanguage

    const preferredOriginalSource = useMemo(() => {
        const originals = sources.filter((s) => isOriginalSource(s, originalLanguage))
        return originals.length > 0 ? getPreferredSource(originals, originalLanguage) : undefined
    }, [sources, originalLanguage])

    const dubbedSources = useMemo(() => {
        const labelCounts: Record<string, number> = {}
        const list: { label: string; displayLabel: string; source: (typeof sources)[number] }[] = []
        for (const source of sources) {
            if (!isDubbedSource(source, originalLanguage)) continue
            const label = source.audioTracks?.[0]?.label?.trim()
            if (!label) continue
            const key = label.toLowerCase()
            labelCounts[key] = (labelCounts[key] || 0) + 1
            const count = labelCounts[key]
            list.push({
                label,
                displayLabel: count > 1 ? `${label} (${count})` : label,
                source,
            })
        }
        return list
    }, [sources, originalLanguage])

    const categorizedServers = useMemo(() => {
        const indexToLetter = (index: number): string => {
            let n = index
            let out = ""
            do {
                out = String.fromCharCode(65 + (n % 26)) + out
                n = Math.floor(n / 26) - 1
            } while (n >= 0)
            return out
        }

        const isSameSource = (a: (typeof sources)[number], b?: (typeof sources)[number]) =>
            Boolean(b && (a === b || a.url === b.url))

        const originals: typeof sources = []
        const subIndos: typeof sources = []
        const dubs: typeof sources = []
        for (const source of sources) {
            if (isDubbedSource(source, originalLanguage)) dubs.push(source)
            else if (isLk21SubIndoSource(source)) subIndos.push(source)
            else originals.push(source)
        }

        const sortByBest = (list: typeof sources) =>
            [...list].sort((a, b) => {
                const qDiff = qualityScore(b.quality) - qualityScore(a.quality)
                if (qDiff !== 0) return qDiff
                return Number(b.type === "hls") - Number(a.type === "hls")
            })

        const origHls4k = sortByBest(originals.filter((s) => s.type === "hls" && qualityScore(s.quality) >= 2160))
        const origFile4k = sortByBest(originals.filter((s) => s.type !== "hls" && qualityScore(s.quality) >= 2160))
        const origHlsHd = sortByBest(originals.filter((s) => s.type === "hls" && qualityScore(s.quality) >= 1080 && qualityScore(s.quality) < 2160))
        const origFileHd = sortByBest(originals.filter((s) => s.type !== "hls" && qualityScore(s.quality) >= 1080 && qualityScore(s.quality) < 2160))
        const origOther = sortByBest(originals.filter((s) => qualityScore(s.quality) < 1080))
        const bestSubIndos = sortByBest(subIndos)
        const bestDubs = sortByBest(dubs)

        const picked: { source: (typeof sources)[number]; role: string; matchAnyDub?: boolean }[] = []
        const usedUrls = new Set<string>()
        const take = (source: (typeof sources)[number] | undefined, role: string, matchAnyDub = false) => {
            if (!source || usedUrls.has(source.url)) return false
            usedUrls.add(source.url)
            picked.push({ source, role, matchAnyDub })
            return true
        }

        const has4kHls = take(origHls4k[0], "HD / 4K")
        if (!has4kHls) {
            take(origHlsHd[0], "HD")
        }

        if (!take(origHls4k[1], "4K (Fast)")) {
            take(origHlsHd.find((s) => !usedUrls.has(s.url)), has4kHls ? "HD" : "HD 2")
        }

        take(origFile4k[0], "High bitrate")

        if (!take(origFile4k[1], "Cloud files")) {
            take(origFileHd[0], "Cloud files")
        }

        take(bestSubIndos[0], "Sub Indo")

        const activeDub = selectedSource && bestDubs.find((d) => isSameSource(d, selectedSource))
        take(activeDub || bestDubs[0], "Dubs", true)

        const remainingOriginals = [...origHlsHd, ...origOther, ...origFileHd, ...origHls4k, ...origFile4k].filter(
            (s) => !usedUrls.has(s.url)
        )
        let backupNum = 1
        for (const s of remainingOriginals) {
            if (backupNum > 2) break
            if (take(s, `Backup ${backupNum}`)) backupNum += 1
        }

        if (selectedSource && !usedUrls.has(selectedSource.url) && !isDubbedSource(selectedSource, originalLanguage)) {
            take(selectedSource, `Backup ${backupNum}`)
        }

        return picked.map(({ source, role, matchAnyDub }, idx) => {
            const q = qualityScore(source.quality)
            const rawQuality = normalizeQuality(source.quality)
            const badgeLabel = matchAnyDub && bestDubs.length > 1 ? `${bestDubs.length} lang` : q >= 2160 ? "4K" : rawQuality
            return {
                source,
                serverName: `Server ${indexToLetter(idx)}`,
                role,
                badgeLabel,
                is4k: !matchAnyDub && q >= 2160,
                isActive: matchAnyDub
                    ? Boolean(selectedSource && isDubbedSource(selectedSource, originalLanguage))
                    : isSameSource(source, selectedSource),
            }
        })
    }, [sources, originalLanguage, selectedSource])

    const activeQualitySummary = useMemo(() => {
        if (currentQuality === -1) {
            const autoWord = t("settings.auto", { defaultValue: "Auto" })
            return autoQualityLabel ? `${autoWord} (${autoQualityLabel})` : autoWord
        }
        return qualities.find((q) => q.index === currentQuality)?.label || t("settings.auto", { defaultValue: "Auto" })
    }, [currentQuality, autoQualityLabel, qualities, t])

    const activeSubtitleSummary = useMemo(() => {
        if (!selectedSubtitle) return t("selectors.subtitlesOff", { defaultValue: "Off" })
        return selectedSubtitle.label || selectedSubtitle.language || "On"
    }, [selectedSubtitle, t])

    const activeAudioSummary = useMemo(() => {
        if (hlsAudioTracks.length > 0 && currentAudioTrack >= 0) {
            return hlsAudioTracks.find((a) => a.index === currentAudioTrack)?.label || t("settings.original", { defaultValue: "Original" })
        }
        if (selectedSource && isDubbedSource(selectedSource, originalLanguage)) {
            return selectedSource.audioTracks?.[0]?.label || t("settings.dubs", { defaultValue: "Dubbing" })
        }
        if (selectedAudioTrack) {
            return selectedAudioTrack.label || selectedAudioTrack.language
        }
        return t("settings.original", { defaultValue: "Original" })
    }, [hlsAudioTracks, currentAudioTrack, selectedSource, originalLanguage, selectedAudioTrack, t])

    const activeServerSummary = useMemo(() => {
        const active = categorizedServers.find((s) => s.isActive)
        return active ? `${active.serverName} · ${active.role}` : "Server A"
    }, [categorizedServers])

    const filteredSubtitles = useMemo(() => {
        const q = subSearch.trim().toLowerCase()
        if (!q) return subtitles
        return subtitles.filter((s) => `${s.label} ${s.language ?? ""}`.toLowerCase().includes(q))
    }, [subtitles, subSearch])

    const viewTitle: Record<SettingsView, string> = {
        main: t("settings.title", { defaultValue: "Settings" }),
        quality: t("settings.tabs.quality", { defaultValue: "Quality" }),
        subtitles: t("settings.tabs.subtitles", { defaultValue: "Subtitles" }),
        audio: t("settings.tabs.audio", { defaultValue: "Audio" }),
        server: t("settings.tabs.source", { defaultValue: "Server" }),
        playback: t("settings.playback", { defaultValue: "Playback" }),
        sleep: t("settings.sleepTimer", { defaultValue: "Sleep timer" }),
        shortcuts: t("settings.keyboardShortcuts", { defaultValue: "Keyboard shortcuts" }),
    }

    const handleOpenChange = (nextOpen: boolean) => {
        setOpen(nextOpen)
        if (!nextOpen) {
            setView("main")
            setSubSearch("")
        }
    }

    const openSubtitles = () => {
        requestLanguages()
        setView("subtitles")
    }

    const sleepTimerLabel =
        sleepTimer === null
            ? null
            : sleepTimer === "end"
              ? t("settings.sleepEndOfVideo", { defaultValue: "End of video" })
              : t("settings.sleepMinutes", { count: sleepTimer, defaultValue: `${sleepTimer} min` })

    return (
        <Popover open={open} onOpenChange={handleOpenChange}>
            <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" className="text-white hover:bg-white/20" title={t("controls.settings")}>
                    <Settings className="h-5 w-5" />
                </Button>
            </PopoverTrigger>
            <PopoverContent
                ref={ref}
                align="end"
                sideOffset={10}
                className="z-50 w-[min(350px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-white/12 bg-[#162136]/95 p-0 text-white shadow-2xl backdrop-blur-xl"
            >
                {/* Header */}
                <div className="flex items-center justify-between px-4 pt-3.5 pb-2.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                        {view !== "main" && (
                            <button
                                type="button"
                                onClick={() => setView("main")}
                                className="-ml-1.5 flex size-7 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                                aria-label="Back"
                            >
                                <ChevronLeft className="size-5" />
                            </button>
                        )}
                        <h3 className="truncate text-base font-bold tracking-tight text-white">{viewTitle[view]}</h3>
                    </div>
                    <button
                        type="button"
                        onClick={() => handleOpenChange(false)}
                        className="flex size-7 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                        aria-label="Close"
                    >
                        <X className="size-4.5" />
                    </button>
                </div>

                {/* MAIN MENU */}
                {view === "main" && (
                    <div className="px-3.5 pb-3.5">
                        {/* 2x2 Quick Tiles */}
                        <div className="mb-2.5 grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={() => setView("quality")}
                                className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.12]"
                            >
                                <Monitor className="size-4.5 shrink-0 text-white/85" />
                                <div className="min-w-0">
                                    <div className="text-[11px] font-medium text-white/55">{t("settings.tabs.quality", { defaultValue: "Quality" })}</div>
                                    <div className="truncate text-xs font-bold text-white">{activeQualitySummary}</div>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={openSubtitles}
                                className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.12]"
                            >
                                <Captions className="size-4.5 shrink-0 text-white/85" />
                                <div className="min-w-0">
                                    <div className="text-[11px] font-medium text-white/55">{t("settings.tabs.subtitles", { defaultValue: "Subtitles" })}</div>
                                    <div className="truncate text-xs font-bold text-white">{activeSubtitleSummary}</div>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => setView("audio")}
                                className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.12]"
                            >
                                <Volume2 className="size-4.5 shrink-0 text-white/85" />
                                <div className="min-w-0">
                                    <div className="text-[11px] font-medium text-white/55">{t("settings.tabs.audio", { defaultValue: "Audio" })}</div>
                                    <div className="truncate text-xs font-bold text-white">{activeAudioSummary}</div>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => setView("server")}
                                className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.12]"
                            >
                                <SlidersHorizontal className="size-4.5 shrink-0 text-white/85" />
                                <div className="min-w-0">
                                    <div className="text-[11px] font-medium text-white/55">{t("settings.tabs.source", { defaultValue: "Server" })}</div>
                                    <div className="truncate text-xs font-bold text-white">{activeServerSummary}</div>
                                </div>
                            </button>
                        </div>

                        {/* Action Rows */}
                        <div className="space-y-0.5">
                            <button
                                type="button"
                                onClick={() => setView("playback")}
                                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2.5 text-sm font-semibold text-white/90 transition-colors hover:bg-white/10"
                            >
                                <span className="flex items-center gap-3">
                                    <SlidersHorizontal className="size-4.5 text-white/80" />
                                    {t("settings.playbackSettings", { defaultValue: "Playback settings" })}
                                </span>
                                <ChevronRight className="size-4 text-white/45" />
                            </button>

                            <button
                                type="button"
                                onClick={() => setView("sleep")}
                                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2.5 text-sm font-semibold text-white/90 transition-colors hover:bg-white/10"
                            >
                                <span className="flex items-center gap-3">
                                    <Clock className="size-4.5 text-white/80" />
                                    {t("settings.sleepTimer", { defaultValue: "Sleep timer" })}
                                </span>
                                <span className="flex items-center gap-1.5">
                                    {sleepTimerLabel && <span className="text-xs font-medium text-sky-300">{sleepTimerLabel}</span>}
                                    <ChevronRight className="size-4 text-white/45" />
                                </span>
                            </button>

                            {onTogglePiP && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        onTogglePiP()
                                        handleOpenChange(false)
                                    }}
                                    className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-sm font-semibold text-white/90 transition-colors hover:bg-white/10"
                                >
                                    <PictureInPicture2 className="size-4.5 text-white/80" />
                                    {t("settings.pip", { defaultValue: "Picture in Picture" })}
                                </button>
                            )}

                            <button
                                type="button"
                                onClick={() => {
                                    onScreenshot()
                                    handleOpenChange(false)
                                }}
                                className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-sm font-semibold text-white/90 transition-colors hover:bg-white/10"
                            >
                                <Camera className="size-4.5 text-white/80" />
                                {t("settings.screenshot", { defaultValue: "Screenshot" })}
                            </button>

                            <button
                                type="button"
                                onClick={() => setView("shortcuts")}
                                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2.5 text-sm font-semibold text-white/90 transition-colors hover:bg-white/10"
                            >
                                <span className="flex items-center gap-3">
                                    <Keyboard className="size-4.5 text-white/80" />
                                    {t("settings.keyboardShortcuts", { defaultValue: "Keyboard shortcuts" })}
                                </span>
                                <ChevronRight className="size-4 text-white/45" />
                            </button>
                        </div>
                    </div>
                )}

                {/* QUALITY SUB-VIEW */}
                {view === "quality" && (
                    <ScrollArea className="max-h-72 px-3 pb-3">
                        <div className="space-y-1">
                            <button
                                type="button"
                                onClick={() => onQualityChange(-1)}
                                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                    currentQuality === -1 ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                }`}
                            >
                                <span className="flex size-4 shrink-0 items-center justify-center">
                                    {currentQuality === -1 && <Check className="size-4 text-sky-400" />}
                                </span>
                                <span>
                                    {autoQualityLabel
                                        ? `${t("settings.auto", { defaultValue: "Auto" })} (${autoQualityLabel})`
                                        : t("settings.auto", { defaultValue: "Auto" })}
                                </span>
                            </button>
                            {qualities.map((quality) => (
                                <button
                                    key={quality.index}
                                    type="button"
                                    onClick={() => onQualityChange(quality.index)}
                                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                        currentQuality === quality.index ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                    }`}
                                >
                                    <span className="flex size-4 shrink-0 items-center justify-center">
                                        {currentQuality === quality.index && <Check className="size-4 text-sky-400" />}
                                    </span>
                                    <span>{quality.label}</span>
                                </button>
                            ))}
                        </div>
                    </ScrollArea>
                )}

                {/* SERVER SUB-VIEW */}
                {view === "server" && (
                    <ScrollArea className="max-h-80 px-3 pb-3">
                        <div className="space-y-1">
                            {categorizedServers.map(({ source, serverName, role, badgeLabel, is4k, isActive }, idx) => (
                                <button
                                    key={`${source.provider.id}-${idx}`}
                                    type="button"
                                    onClick={() => selectSource(source)}
                                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition-colors ${
                                        isActive ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                    }`}
                                >
                                    <div className="flex min-w-0 items-center gap-2.5">
                                        <span className="flex size-4 shrink-0 items-center justify-center">
                                            {isActive && <Check className="size-4 text-sky-400" />}
                                        </span>
                                        <span className="truncate text-sm font-semibold">
                                            {serverName}
                                            <span className="mx-1.5 text-white/40">·</span>
                                            <span className={isActive ? "text-white" : "text-white/85"}>{role}</span>
                                        </span>
                                    </div>
                                    <Badge
                                        variant="outline"
                                        className={`shrink-0 py-0 text-[10px] ${
                                            is4k
                                                ? "border-sky-400/50 bg-sky-400/20 text-sky-300"
                                                : "border-white/20 bg-white/5 text-white/75"
                                        }`}
                                    >
                                        {badgeLabel}
                                    </Badge>
                                </button>
                            ))}
                        </div>
                    </ScrollArea>
                )}

                {/* AUDIO SUB-VIEW */}
                {view === "audio" && (
                    <ScrollArea className="max-h-72 px-3 pb-3">
                        <div className="space-y-3">
                            {hlsAudioTracks.length > 0 && (
                                <div className="space-y-1">
                                    {hlsAudioTracks.map((track) => (
                                        <button
                                            key={track.index}
                                            type="button"
                                            onClick={() => onAudioTrackChange(track.index)}
                                            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                                currentAudioTrack === track.index ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                            }`}
                                        >
                                            <span className="flex size-4 shrink-0 items-center justify-center">
                                                {currentAudioTrack === track.index && <Check className="size-4 text-sky-400" />}
                                            </span>
                                            <span>{track.label}</span>
                                        </button>
                                    ))}
                                </div>
                            )}

                            {dubbedSources.length > 0 && (
                                <div className="space-y-1">
                                    <p className="px-2 pb-1 text-xs font-semibold text-white/50">
                                        {t("settings.dubs", { defaultValue: "Dubbing" })}
                                    </p>
                                    {preferredOriginalSource && (
                                        <button
                                            type="button"
                                            onClick={() => selectSource(preferredOriginalSource)}
                                            className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                                selectedSource && isOriginalSource(selectedSource, originalLanguage)
                                                    ? "bg-white/15 text-white"
                                                    : "text-white/80 hover:bg-white/10"
                                            }`}
                                        >
                                            <span className="flex items-center gap-2.5">
                                                <span className="flex size-4 shrink-0 items-center justify-center">
                                                    {selectedSource && isOriginalSource(selectedSource, originalLanguage) && <Check className="size-4 text-sky-400" />}
                                                </span>
                                                <span>{t("settings.original", { defaultValue: "Original" })}</span>
                                            </span>
                                            <Badge variant="outline" className="border-white/20 py-0 text-[10px] text-white/70">
                                                {normalizeQuality(preferredOriginalSource.quality)}
                                            </Badge>
                                        </button>
                                    )}
                                    {dubbedSources.map(({ displayLabel, source }, idx) => {
                                        const isSelected = Boolean(selectedSource && (selectedSource === source || selectedSource.url === source.url))
                                        return (
                                            <button
                                                key={`dub-${displayLabel}-${idx}`}
                                                type="button"
                                                onClick={() => selectSource(source)}
                                                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                                    isSelected ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                                }`}
                                            >
                                                <span className="flex items-center gap-2.5">
                                                    <span className="flex size-4 shrink-0 items-center justify-center">
                                                        {isSelected && <Check className="size-4 text-sky-400" />}
                                                    </span>
                                                    <span>{displayLabel}</span>
                                                </span>
                                                <Badge variant="outline" className="border-white/20 py-0 text-[10px] text-white/70">
                                                    {normalizeQuality(source.quality)}
                                                </Badge>
                                            </button>
                                        )
                                    })}
                                </div>
                            )}

                            {hlsAudioTracks.length === 0 && dubbedSources.length === 0 && audioTracks.length > 0 && (
                                <div className="space-y-1">
                                    {audioTracks.map((track, idx) => (
                                        <button
                                            key={`${track.language}-${idx}`}
                                            type="button"
                                            onClick={() => selectAudioTrack(track)}
                                            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                                selectedAudioTrack?.language === track.language ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                            }`}
                                        >
                                            <span className="flex size-4 shrink-0 items-center justify-center">
                                                {selectedAudioTrack?.language === track.language && <Check className="size-4 text-sky-400" />}
                                            </span>
                                            <span>{track.label || track.language}</span>
                                        </button>
                                    ))}
                                </div>
                            )}

                            {hlsAudioTracks.length === 0 && dubbedSources.length === 0 && audioTracks.length === 0 && (
                                <div className="p-4 text-center text-sm text-white/50">{t("settings.noAudioTracks")}</div>
                            )}
                        </div>
                    </ScrollArea>
                )}

                {/* SUBTITLES SUB-VIEW */}
                {view === "subtitles" && (
                    <div className="px-3.5 pb-3.5">
                        {burnedIn && <p className="mb-2 text-xs text-white/65">{t("selectors.burnedInHint")}</p>}

                        {/* Timing Controls */}
                        <div className="mb-3">
                            <div className="mb-1.5 text-xs font-semibold text-white/55">{t("settings.timing", { defaultValue: "Timing" })}</div>
                            <div className="flex items-center justify-between gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setSubtitleOffset(Number((subtitleOffset - 5).toFixed(1)))}
                                    className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/15"
                                >
                                    -5s
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSubtitleOffset(Number((subtitleOffset - 0.5).toFixed(1)))}
                                    className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/15"
                                >
                                    -0.5
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSubtitleOffset(0)}
                                    className="min-w-12 rounded-full px-2 py-1 text-center text-xs font-bold text-white tabular-nums hover:bg-white/10"
                                    title={t("settings.reset", { defaultValue: "Reset" })}
                                >
                                    {subtitleOffset > 0 ? `+${subtitleOffset.toFixed(1)}s` : `${subtitleOffset.toFixed(1)}s`}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSubtitleOffset(Number((subtitleOffset + 0.5).toFixed(1)))}
                                    className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/15"
                                >
                                    +0.5
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSubtitleOffset(Number((subtitleOffset + 5).toFixed(1)))}
                                    className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/15"
                                >
                                    +5s
                                </button>
                            </div>
                        </div>

                        {/* Off button */}
                        <button
                            type="button"
                            onClick={() => selectSubtitle(undefined)}
                            className={`mb-2.5 flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                !selectedSubtitle ? "bg-white/15 text-white" : "bg-white/[0.05] text-white/80 hover:bg-white/10"
                            }`}
                        >
                            <span className="flex size-4 shrink-0 items-center justify-center">
                                {!selectedSubtitle && <Check className="size-4 text-sky-400" />}
                            </span>
                            <span>{burnedIn ? t("selectors.burnedInOnly") : t("selectors.subtitlesOff")}</span>
                        </button>

                        {/* Search language */}
                        {subtitles.length > 0 && (
                            <div className="relative mb-2">
                                <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-white/45" />
                                <input
                                    type="text"
                                    value={subSearch}
                                    onChange={(e) => setSubSearch(e.target.value)}
                                    placeholder={t("settings.findLanguage", { count: subtitles.length, defaultValue: `Find a language (${subtitles.length})` })}
                                    className="w-full rounded-full border border-white/15 bg-white/[0.05] py-1.5 pr-3 pl-8 text-xs text-white placeholder:text-white/45 focus:border-sky-400/60 focus:outline-none"
                                />
                            </div>
                        )}

                        <ScrollArea className="h-48">
                            <div className="space-y-0.5 pr-2">
                                {checking && <p className="px-2 py-2 text-xs text-white/55">{t("selectors.checking")}</p>}
                                {!checking && ready && subtitles.length === 0 && (
                                    <p className="px-2 py-2 text-xs text-white/55">{t("selectors.noMatch")}</p>
                                )}
                                {filteredSubtitles.map((sub) => {
                                    const active = selectedSubtitle?.url === sub.url
                                    return (
                                        <button
                                            key={sub.url}
                                            type="button"
                                            onClick={() => selectSubtitle(sub)}
                                            className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                                                active ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                            }`}
                                        >
                                            <span className="flex min-w-0 items-start gap-2">
                                                <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">
                                                    {active && <Check className="size-4 text-sky-400" />}
                                                </span>
                                                <span className="min-w-0 text-xs font-medium [overflow-wrap:anywhere]">
                                                    {sub.label}
                                                    {sub.url === "generate:transcribe" && (
                                                        <span className="ml-1.5 text-[10px] text-white/50">
                                                            {active && generating ? t("states.loading") : active && failed ? t("selectors.transcriptionError") : "AI"}
                                                        </span>
                                                    )}
                                                    {aligned.has(sub.url) && !corrections.has(sub.url) && (
                                                        <span className="ml-1.5 text-[10px] text-emerald-400">{t("selectors.inSync")}</span>
                                                    )}
                                                    {corrections.has(sub.url) && (
                                                        <span className="ml-1.5 text-[10px] text-emerald-400">{t("selectors.autoSynced")}</span>
                                                    )}
                                                    {sub.match === "release_match" && (
                                                        <span className="ml-1.5 text-[10px] text-emerald-400">{t("selectors.releaseMatch", "Matching release")}</span>
                                                    )}
                                                    {subtitleEndTimes.has(sub.url) && (
                                                        <span className="ml-1.5 text-[10px] text-white/45">
                                                            {formatTime(subtitleEndTimes.get(sub.url)!)}
                                                        </span>
                                                    )}
                                                </span>
                                            </span>
                                        </button>
                                    )
                                })}
                            </div>
                        </ScrollArea>
                    </div>
                )}

                {/* PLAYBACK SETTINGS SUB-VIEW */}
                {view === "playback" && (
                    <ScrollArea className="max-h-96 px-3.5 pb-3.5">
                        <div className="space-y-4">
                            {/* Playback Speed Pills */}
                            <div>
                                <div className="mb-2 text-xs font-semibold text-white/55">
                                    {t("settings.playbackSpeed", { defaultValue: "Playback speed" })}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {[0.25, 0.5, 1, 1.25, 1.5, 2].map((speed) => (
                                        <button
                                            key={speed}
                                            type="button"
                                            onClick={() => onPlaybackRateChange(speed)}
                                            className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                                                playbackRate === speed
                                                    ? "bg-white text-[#162136]"
                                                    : "border border-white/15 bg-white/[0.06] text-white/85 hover:bg-white/15"
                                            }`}
                                        >
                                            {speed}x
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Zoom to fill */}
                            {onToggleVideoFit && (
                                <button
                                    type="button"
                                    onClick={onToggleVideoFit}
                                    className="flex w-full items-center justify-between rounded-xl px-1 py-1.5 text-sm font-semibold text-white/90 hover:text-white"
                                >
                                    <span className="flex items-center gap-2.5">
                                        <Expand className="size-4 text-white/80" />
                                        {t("settings.zoomToFill", { defaultValue: "Zoom to fill" })}
                                    </span>
                                    <span className="text-xs font-medium text-white/60">
                                        {isFilled ? t("settings.on", { defaultValue: "On" }) : t("settings.off", { defaultValue: "Off" })}
                                    </span>
                                </button>
                            )}

                            {/* Brightness Slider */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-sm font-semibold text-white/90">
                                        {t("settings.brightness", { defaultValue: "Brightness" })}
                                    </span>
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-semibold text-white/75 tabular-nums">{brightness}%</span>
                                        <button
                                            type="button"
                                            onClick={() => onBrightnessChange(100)}
                                            className="flex size-7 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/80 hover:bg-white/15"
                                            title={t("settings.reset", { defaultValue: "Reset" })}
                                        >
                                            <RotateCcw className="size-3.5" />
                                        </button>
                                    </div>
                                </div>
                                <Slider
                                    value={[brightness]}
                                    min={50}
                                    max={150}
                                    step={5}
                                    onValueChange={(v) => onBrightnessChange(v[0] ?? 100)}
                                    className="cursor-pointer [&_[data-slot=slider-range]]:bg-sky-300 [&_[data-slot=slider-thumb]]:border-sky-300 [&_[data-slot=slider-thumb]]:bg-sky-200"
                                />
                            </div>

                            {/* Divider + Switches */}
                            <div className="divide-y divide-white/10 border-t border-white/10 pt-1">
                                <ToggleSwitch
                                    checked={dimOnPause}
                                    onChange={onDimOnPauseChange}
                                    label={t("settings.dimOnPause", { defaultValue: "Dim and show title when paused" })}
                                />
                                <ToggleSwitch
                                    checked={autoSkipIntro}
                                    onChange={onAutoSkipIntroChange}
                                    label={t("settings.autoSkipIntro", { defaultValue: "Auto-skip intro" })}
                                />
                                <ToggleSwitch
                                    checked={autoSkipRecap}
                                    onChange={onAutoSkipRecapChange}
                                    label={t("settings.autoSkipRecap", { defaultValue: "Auto-skip recap" })}
                                />
                                <ToggleSwitch
                                    checked={autoSkipCredits}
                                    onChange={onAutoSkipCreditsChange}
                                    label={t("settings.autoSkipCredits", { defaultValue: "Auto-skip credits" })}
                                />
                            </div>
                        </div>
                    </ScrollArea>
                )}

                {/* SLEEP TIMER SUB-VIEW */}
                {view === "sleep" && (
                    <div className="space-y-1 px-3 pb-3">
                        {([null, 15, 30, 45, 60, "end"] as const).map((opt) => {
                            const active = sleepTimer === opt
                            const label =
                                opt === null
                                    ? t("settings.sleepOff", { defaultValue: "Off" })
                                    : opt === "end"
                                      ? t("settings.sleepEndOfVideo", { defaultValue: "End of video" })
                                      : t("settings.sleepMinutes", { count: opt, defaultValue: `${opt} min` })
                            return (
                                <button
                                    key={String(opt)}
                                    type="button"
                                    onClick={() => onSleepTimerChange(opt)}
                                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                        active ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                    }`}
                                >
                                    <span className="flex size-4 shrink-0 items-center justify-center">
                                        {active && <Check className="size-4 text-sky-400" />}
                                    </span>
                                    <span>{label}</span>
                                </button>
                            )
                        })}
                    </div>
                )}

                {/* KEYBOARD SHORTCUTS SUB-VIEW */}
                {view === "shortcuts" && (
                    <div className="space-y-2 px-4 pb-4 text-sm">
                        {[
                            { key: "Space", desc: t("settings.shortcutPlayPause", { defaultValue: "Play / Pause" }) },
                            { key: "← / →", desc: t("settings.shortcutSeek", { defaultValue: "Seek ±10s" }) },
                            { key: "↑ / ↓", desc: t("settings.shortcutVolume", { defaultValue: "Volume ±5%" }) },
                            { key: "M", desc: t("settings.shortcutMute", { defaultValue: "Mute / Unmute" }) },
                            { key: "F", desc: t("settings.shortcutFullscreen", { defaultValue: "Fullscreen" }) },
                        ].map((row) => (
                            <div key={row.key} className="flex items-center justify-between py-1">
                                <span className="text-white/80">{row.desc}</span>
                                <kbd className="rounded-md border border-white/15 bg-white/10 px-2 py-0.5 font-mono text-xs font-semibold text-white">
                                    {row.key}
                                </kbd>
                            </div>
                        ))}
                    </div>
                )}
            </PopoverContent>
        </Popover>
    )
}
