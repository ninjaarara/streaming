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
import { getPreferredSource, isDubbedSource, isOriginalSource } from "./utils/playback"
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

    const groupedSources = useMemo(() => {
        return sources.reduce<Record<string, typeof sources>>((acc, source) => {
            const provider = source.provider.name
            if (!acc[provider]) {
                acc[provider] = []
            }
            acc[provider].push(source)
            return acc
        }, {})
    }, [sources])

    // Render flag emoji as an inline SVG badge — many laptops (Windows) have no
    // flag emoji font, so 🇮🇳 would show as plain letters "IN".
    const flagFromName = (name: string): { base: string; code: string | null } => {
        const match = /[\u{1F1E6}-\u{1F1FF}]{2}\s*$/u.exec(name)
        if (!match) return { base: name, code: null }
        const base = name.slice(0, match.index).replace(/\s+$/, "")
        const code = String.fromCodePoint(...[...match[0].trim()].map(c => (c.codePointAt(0) as number) - 0x1f1e6 + 65)).toLowerCase()
        return { base, code }
    }
    const Flag = ({ code }: { code: string }) => (
        <img src={`/flags/${code}.svg`} alt={code.toUpperCase()} className="inline-block h-3 w-[18px] shrink-0 rounded-[2px] object-cover" loading="lazy" />
    )

    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" className="text-white hover:bg-white/20" title={t("controls.settings")}>
                    <Settings className="h-5 w-5" />
                </Button>
            </PopoverTrigger>
            <PopoverContent ref={ref} align="end" className="z-50 w-[min(420px,calc(100vw-1.5rem))] bg-zinc-950/90 backdrop-blur-md">
                <Tabs defaultValue="source" className="w-full" onValueChange={tab => { if (tab === "subtitles") requestLanguages() }}>
                    <TabsList className="w-full justify-start overflow-x-auto p-0">
                        <TabsTrigger value="source">
                            <HardDrive className="mr-2" />
                            {t("settings.tabs.source")}
                        </TabsTrigger>
                        <TabsTrigger value="subtitles">
                            <Captions className="mr-2" />
                            {t("settings.tabs.subtitles")}
                        </TabsTrigger>
                        {(hlsAudioTracks.length > 1 || dubbedSources.length > 0 || audioTracks.length > 1 || sources.some((s) => (s.audioTracks?.length ?? 0) > 1)) && (
                        <TabsTrigger value="audio">
                            <Volume2 className="mr-2" />
                            {t("settings.tabs.audio")}
                        </TabsTrigger>
                        )}

                        <TabsTrigger value="quality">
                            <Clapperboard className="mr-2" />
                            Quality
                        </TabsTrigger>

                        <TabsTrigger value="speed">
                            <Gauge className="mr-2" />
                            Speed
                        </TabsTrigger>
                    </TabsList>

                    <ScrollArea className="h-72">
                        <TabsContent value="source" className="m-0 p-2">
                            {Object.entries(groupedSources).map(([provider, providerSources], groupIdx, allGroups) => (
                                <div key={provider} className="mb-3 last:mb-0">
                                    {providerSources.length > 1 && (() => { const f = flagFromName(provider); return (
                                        <div className="flex items-center gap-1.5 px-2 py-1 text-xs font-semibold tracking-wider text-zinc-500 uppercase">
                                            {f.base}
                                            {f.code && <Flag code={f.code} />}
                                        </div>
                                    ) })()}
                                    <div className={allGroups.length > 1 ? "mt-1 space-y-1" : "space-y-1"}>
                                        {providerSources.map((source, idx) => {
                                            const isSelected = Boolean(selectedSource && (selectedSource === source || selectedSource.url === source.url))
                                            const qualityLabel = normalizeQuality(source.quality)
                                            return (
                                                <button
                                                    key={`${source.provider.id}-${groupIdx}-${idx}`}
                                                    onClick={() => selectSource(source)}
                                                    className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 transition-colors ${
                                                        isSelected ? "bg-primary/20 text-primary" : "text-zinc-300 hover:bg-zinc-800"
                                                    }`}
                                                >
                                                    <div className="flex items-center gap-2">
                                                        {(() => { const f = flagFromName(provider); return (
                                                            <span className="flex items-center gap-1.5 text-sm font-medium">
                                                                {f.base}
                                                                {f.code && <Flag code={f.code} />}
                                                                {providerSources.length > 1 ? ` ${idx + 1}` : ""}
                                                            </span>
                                                        ) })()}
                                                        <Badge variant="outline" className="border-zinc-700 py-0 text-[10px]">
                                                            {qualityLabel}
                                                        </Badge>
                                                        {source.audioTracks?.[0]?.label && (
                                                            <Badge variant="secondary" className="py-0 text-[10px]">
                                                                {source.audioTracks[0].label}
                                                            </Badge>
                                                        )}
                                                        <span className="text-[10px] font-medium tracking-wide text-zinc-500 uppercase">{source.type}</span>
                                                    </div>
                                                    {isSelected && <Check className="size-4 shrink-0" />}
                                                </button>
                                            )
                                        })}
                                    </div>
                                </div>
                            ))}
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
