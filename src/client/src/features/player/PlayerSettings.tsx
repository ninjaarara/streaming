import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { Check, Settings, Captions, Volume2, HardDrive, Gauge, Clapperboard } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useMediaWatchContext } from "./providers/MediaWatchProvider"
import { useSubtitles } from "./hooks/useSubtitles"
import { useAudioTracks } from "./hooks/useAudioTracks"
import { Badge } from "@/components/ui/badge"
import { normalizeQuality } from "@/lib/strings.utils.ts"
import { getPreferredSource, isDubbedSource, isLk21SubIndoSource, isOriginalSource, qualityScore } from "./utils/playback"
import { formatTime } from "./utils/time"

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
}: PlayerSettingsProps) {
    const { t } = useTranslation("player")
    const { state, selectSource, subtitleOffset, setSubtitleOffset } = useMediaWatchContext()
    const { subtitles, selectedSubtitle, selectSubtitle, subtitleEndTimes, burnedIn, checking, ready, corrections, aligned, languageCount, requestLanguages, generating, failed } = useSubtitles()
    const { audioTracks, selectedAudioTrack, selectAudioTrack } = useAudioTracks()

    const subtitleRows = useMemo(() => subtitles.map(sub => (
            <button
                key={sub.url}
                onClick={() => selectSubtitle(sub)}
                className={`flex w-full items-center justify-between rounded-md px-2 py-2 transition-colors ${
                    selectedSubtitle?.url === sub.url ? "bg-primary/20 text-primary" : "text-zinc-300 hover:bg-zinc-800"
                }`}
            >
                <span className="min-w-0 text-left text-sm font-medium [overflow-wrap:anywhere]">
                    {sub.label}
                    {sub.url === "generate:transcribe" && <span className="ml-2 text-xs text-zinc-400">
                        {selectedSubtitle?.url === sub.url && generating ? t("states.loading") :
                            selectedSubtitle?.url === sub.url && failed ? t("selectors.transcriptionError") :
                            "AI"}
                    </span>}
                    {aligned.has(sub.url) && !corrections.has(sub.url) && <span className="ml-2 text-xs text-green-400">{t("selectors.inSync")}</span>}
                    {corrections.has(sub.url) && <span className="ml-2 text-xs text-green-400">{t("selectors.autoSynced")}</span>}
                    {sub.match === "release_match" && <span className="ml-2 text-xs text-green-400">{t("selectors.releaseMatch", "Matching release")}</span>}
                    {sub.match === "fps_match" && <span className="ml-2 text-xs text-zinc-400">{t("selectors.fpsMatch", "Matching FPS")}</span>}
                    {subtitleEndTimes.has(sub.url) && <span className="ml-2 text-xs text-zinc-400">{t("selectors.lastCue", "Last line")} {formatTime(subtitleEndTimes.get(sub.url)!)}</span>}
                </span>
                {selectedSubtitle?.url === sub.url && <Check className="" />}
            </button>
    )), [subtitles, selectedSubtitle, selectSubtitle, subtitleEndTimes, aligned, corrections, generating, failed, t])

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
            // Sources with original audio and built-in subtitles belong to Original,
            // not the dubbing list, or both rows appear selected at once.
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

        // 1. Primary 4K HLS ("HD / 4K") or best 1080p HLS ("HD") — never label 1080p as 4K
        const has4kHls = take(origHls4k[0], "HD / 4K")
        if (!has4kHls) {
            take(origHlsHd[0], "HD")
        }

        // 2. Secondary fast HLS (2nd 4K HLS "4K (Fast)", or next 1080p HLS "HD" / "HD 2") before MP4
        if (!take(origHls4k[1], "4K (Fast)")) {
            take(origHlsHd.find((s) => !usedUrls.has(s.url)), has4kHls ? "HD" : "HD 2")
        }

        // 3. High bitrate (4K direct file)
        take(origFile4k[0], "High bitrate")

        // 4. Cloud files (direct HD or 2nd direct 4K)
        if (!take(origFile4k[1], "Cloud files")) {
            take(origFileHd[0], "Cloud files")
        }

        // 5. Sub Indo (1 compact slot if available)
        take(bestSubIndos[0], "Sub Indo")

        // 6. Dubs (1 compact slot; full language list lives in the Audio tab)
        const activeDub = selectedSource && bestDubs.find((d) => isSameSource(d, selectedSource))
        take(activeDub || bestDubs[0], "Dubs", true)

        // 7. Up to 2 Backup slots from remaining original streams
        const remainingOriginals = [...origHlsHd, ...origOther, ...origFileHd, ...origHls4k, ...origFile4k].filter(
            (s) => !usedUrls.has(s.url)
        )
        let backupNum = 1
        for (const s of remainingOriginals) {
            if (backupNum > 2) break
            if (take(s, `Backup ${backupNum}`)) backupNum += 1
        }

        // Ensure currently active source is always represented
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

    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" className="text-white hover:bg-white/20" title={t("controls.settings")}>
                    <Settings className="h-5 w-5" />
                </Button>
            </PopoverTrigger>
            <PopoverContent ref={ref} align="end" className="z-50 w-[min(480px,calc(100vw-1.5rem))] bg-zinc-950/90 p-3 backdrop-blur-md">
                <Tabs defaultValue="source" className="w-full" onValueChange={tab => { if (tab === "subtitles") requestLanguages() }}>
                    <TabsList className="grid w-full auto-cols-fr grid-flow-col gap-0.5 p-1">
                        <TabsTrigger value="source" className="gap-1.5 px-2 text-xs">
                            <HardDrive className="size-3.5 shrink-0" />
                            <span className="truncate">{t("settings.tabs.source")}</span>
                        </TabsTrigger>
                        <TabsTrigger value="subtitles" className="gap-1.5 px-2 text-xs">
                            <Captions className="size-3.5 shrink-0" />
                            <span className="truncate">{t("settings.tabs.subtitles")}</span>
                        </TabsTrigger>
                        {(hlsAudioTracks.length > 1 || dubbedSources.length > 0 || audioTracks.length > 1 || sources.some((s) => (s.audioTracks?.length ?? 0) > 1)) && (
                        <TabsTrigger value="audio" className="gap-1.5 px-2 text-xs">
                            <Volume2 className="size-3.5 shrink-0" />
                            <span className="truncate">{t("settings.tabs.audio")}</span>
                        </TabsTrigger>
                        )}

                        <TabsTrigger value="quality" className="gap-1.5 px-2 text-xs">
                            <Clapperboard className="size-3.5 shrink-0" />
                            <span className="truncate">Quality</span>
                        </TabsTrigger>

                        <TabsTrigger value="speed" className="gap-1.5 px-2 text-xs">
                            <Gauge className="size-3.5 shrink-0" />
                            <span className="truncate">Speed</span>
                        </TabsTrigger>
                    </TabsList>

                    <ScrollArea className="h-72">
                        <TabsContent value="source" className="m-0 space-y-1 p-2">
                            {categorizedServers.map(({ source, serverName, role, badgeLabel, is4k, isActive }, idx) => {
                                const isSelected = isActive
                                return (
                                    <button
                                        key={`${source.provider.id}-${idx}`}
                                        onClick={() => selectSource(source)}
                                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                                            isSelected ? "bg-primary/20 text-white" : "text-zinc-300 hover:bg-zinc-800/80"
                                        }`}
                                    >
                                        <div className="flex min-w-0 items-center gap-2.5">
                                            <span className="flex size-4 shrink-0 items-center justify-center">
                                                {isSelected && <Check className="size-4 text-sky-400" />}
                                            </span>
                                            <span className="truncate text-sm font-medium">
                                                {serverName}
                                                <span className="mx-1.5 text-zinc-500">·</span>
                                                <span className={isSelected ? "text-white" : "text-zinc-200"}>{role}</span>
                                            </span>
                                        </div>
                                        <Badge
                                            variant="outline"
                                            className={`shrink-0 py-0 text-[10px] ${
                                                is4k
                                                    ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                                                    : "border-zinc-700 text-zinc-400"
                                            }`}
                                        >
                                            {badgeLabel}
                                        </Badge>
                                    </button>
                                )
                            })}
                        </TabsContent>

                        <TabsContent value="subtitles" className="m-0 space-y-2 p-2">
                            {burnedIn && <p className="px-2 text-xs text-zinc-300">{t("selectors.burnedInHint")}</p>}
                            {selectedSubtitle && !selectedSubtitle.url.startsWith("embedded:") && (
                                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5">
                                    <span className="text-xs font-medium text-zinc-400">Sync</span>
                                    <div className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            onClick={() => setSubtitleOffset(Number((subtitleOffset - 0.5).toFixed(1)))}
                                            className="rounded bg-white/10 px-2 py-0.5 text-xs font-semibold text-white hover:bg-white/20"
                                        >
                                            -0.5s
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setSubtitleOffset(0)}
                                            title="Reset offset"
                                            className="min-w-12 rounded px-1.5 py-0.5 text-center text-xs font-semibold text-primary tabular-nums hover:bg-white/10"
                                        >
                                            {subtitleOffset > 0 ? `+${subtitleOffset.toFixed(1)}s` : `${subtitleOffset.toFixed(1)}s`}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setSubtitleOffset(Number((subtitleOffset + 0.5).toFixed(1)))}
                                            className="rounded bg-white/10 px-2 py-0.5 text-xs font-semibold text-white hover:bg-white/20"
                                        >
                                            +0.5s
                                        </button>
                                    </div>
                                </div>
                            )}
                            <button
                                onClick={() => selectSubtitle(undefined)}
                                className={`flex w-full items-center justify-between rounded-md px-2 py-2 transition-colors ${
                                    !selectedSubtitle ? "bg-primary/20 text-primary" : "text-zinc-300 hover:bg-zinc-800"
                                }`}
                            >
                                <span className="text-sm font-medium">{t(burnedIn ? "selectors.burnedInOnly" : "selectors.subtitlesOff")}</span>
                                {!selectedSubtitle && <Check className="" />}
                            </button>
                            {languageCount > 0 && <p className="px-2 text-xs font-medium text-zinc-200">{t("selectors.availableLanguages", { count: languageCount })}</p>}
                            {(!ready || checking || !subtitles.length) && (
                                <p role="status" className="px-2 py-1 text-xs text-zinc-300">
                                    {t(!ready ? "selectors.waitDuration" : checking ? "selectors.checking" : "selectors.noMatch")}
                                </p>
                            )}
                            {subtitleRows}
                        </TabsContent>

                        <TabsContent value="audio" className="m-0 space-y-3 p-2">
                            {hlsAudioTracks.length > 0 && (
                                <div>
                                    <div className="px-2 py-1 text-xs font-semibold tracking-wider text-zinc-500 uppercase">Audio Tracks</div>
                                    <div className="mt-1 space-y-1">
                                        {hlsAudioTracks.map((track) => {
                                            const isSelected = currentAudioTrack === track.index
                                            return (
                                                <button
                                                    key={`hls-audio-${track.index}`}
                                                    onClick={() => onAudioTrackChange(track.index)}
                                                    className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 transition-colors ${
                                                        isSelected ? "bg-primary/20 text-primary" : "text-zinc-300 hover:bg-zinc-800"
                                                    }`}
                                                >
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-sm font-medium">{track.label}</span>
                                                        {track.lang && track.lang.toLowerCase() !== track.label.toLowerCase() && (
                                                            <Badge variant="outline" className="border-zinc-700 py-0 text-[10px] uppercase">
                                                                {track.lang}
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    {isSelected && <Check className="size-4 shrink-0" />}
                                                </button>
                                            )
                                        })}
                                    </div>
                                </div>
                            )}

                            {dubbedSources.length > 0 && (
                                <div>
                                    <div className="px-2 py-1 text-xs font-semibold tracking-wider text-zinc-500 uppercase">Dubbing</div>
                                    <div className="mt-1 space-y-1">
                                        {preferredOriginalSource && (
                                            <button
                                                onClick={() => selectSource(preferredOriginalSource)}
                                                className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 transition-colors ${
                                                    selectedSource && isOriginalSource(selectedSource, originalLanguage) ? "bg-primary/20 text-primary" : "text-zinc-300 hover:bg-zinc-800"
                                                }`}
                                            >
                                                <div className="flex items-center gap-2">
                                                    <span className="text-sm font-medium">Original (Default)</span>
                                                    <Badge variant="outline" className="border-zinc-700 py-0 text-[10px]">
                                                        {normalizeQuality(preferredOriginalSource.quality)}
                                                    </Badge>
                                                </div>
                                                {selectedSource && isOriginalSource(selectedSource, originalLanguage) && <Check className="size-4 shrink-0" />}
                                            </button>
                                        )}
                                        {dubbedSources.map(({ displayLabel, source }, idx) => {
                                            const isSelected = Boolean(selectedSource && (selectedSource === source || selectedSource.url === source.url))
                                            return (
                                                <button
                                                    key={`dub-${displayLabel}-${idx}`}
                                                    onClick={() => selectSource(source)}
                                                    className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 transition-colors ${
                                                        isSelected ? "bg-primary/20 text-primary" : "text-zinc-300 hover:bg-zinc-800"
                                                    }`}
                                                >
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-sm font-medium">{displayLabel}</span>
                                                        <Badge variant="outline" className="border-zinc-700 py-0 text-[10px]">
                                                            {normalizeQuality(source.quality)}
                                                        </Badge>
                                                    </div>
                                                    {isSelected && <Check className="size-4 shrink-0" />}
                                                </button>
                                            )
                                        })}
                                    </div>
                                </div>
                            )}

                            {hlsAudioTracks.length === 0 && dubbedSources.length === 0 && audioTracks.length > 0 && (
                                <div className="space-y-1">
                                    {audioTracks.map((track, idx) => (
                                        <button
                                            key={`${track.language}-${idx}`}
                                            onClick={() => selectAudioTrack(track)}
                                            className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 transition-colors ${
                                                selectedAudioTrack?.language === track.language ? "bg-primary/20 text-primary" : "text-zinc-300 hover:bg-zinc-800"
                                            }`}
                                        >
                                            <span className="text-sm font-medium">{track.label || track.language}</span>
                                            {selectedAudioTrack?.language === track.language && <Check className="size-4 shrink-0" />}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {hlsAudioTracks.length === 0 && dubbedSources.length === 0 && audioTracks.length === 0 && (
                                <div className="p-4 text-center text-sm text-zinc-500">{t("settings.noAudioTracks")}</div>
                            )}
                        </TabsContent>

                        <TabsContent value="speed" className="m-0 p-2">
                            {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((speed) => (
                                <button
                                    key={speed}
                                    onClick={() => onPlaybackRateChange(speed)}
                                    className={`flex w-full items-center justify-between rounded-md px-2 py-2 transition-colors ${
                                        playbackRate === speed ? "bg-primary/20 text-primary-foreground" : ""
                                    }`}
                                >
                                    <span className="text-sm font-medium">{speed}x</span>

                                    {playbackRate === speed && <Check className="" />}
                                </button>
                            ))}
                        </TabsContent>

                        <TabsContent value="quality" className="m-0 p-2">
                            <button
                                onClick={() => onQualityChange(-1)}
                                className={`flex w-full items-center justify-between rounded-md px-2 py-2 transition-colors ${currentQuality === -1 ? "bg-primary/20 text-primary" : ""}`}
                            >
                                <span className="text-sm font-medium">
                                    {autoQualityLabel ? `Auto (${autoQualityLabel})` : "Auto"}
                                </span>

                                {currentQuality === -1 && <Check className="" />}
                            </button>

                            {qualities.map((quality) => (
                                <button
                                    key={quality.index}
                                    onClick={() => onQualityChange(quality.index)}
                                    className={`flex w-full items-center justify-between rounded-md px-2 py-2 transition-colors ${
                                        currentQuality === quality.index ? "bg-primary/20 text-primary" : ""
                                    }`}
                                >
                                    <span className="text-sm font-medium">{quality.label}</span>

                                    {currentQuality === quality.index && <Check className="" />}
                                </button>
                            ))}
                        </TabsContent>
                    </ScrollArea>
                </Tabs>
            </PopoverContent>
        </Popover>
    )
}
