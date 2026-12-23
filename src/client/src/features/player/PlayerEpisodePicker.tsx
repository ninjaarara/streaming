import { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { ChevronDown, ListVideo, Play, SkipBack, SkipForward, X } from "lucide-react"
import type { TVEpisodeItem, TVSeasonItem } from "@lorenzopant/tmdb"

import { Button } from "@/components/ui/button"
import { useTmdb } from "@/hooks/use-tmdb"
import { resizeTmdbImage } from "@/lib/tmdb-image"
import { cn } from "@/lib/utils"
import { usePlayerState } from "./hooks/usePlayerState"

export function PlayerEpisodeControls() {
    const { media } = usePlayerState()
    const tmdb = useTmdb()
    const navigate = useNavigate()

    const [open, setOpen] = useState(false)
    const [seasonMenuOpen, setSeasonMenuOpen] = useState(false)
    const [seasons, setSeasons] = useState<TVSeasonItem[]>([])
    const [selectedSeason, setSelectedSeason] = useState<number>(media?.seasonNumber ?? 1)
    const [episodesBySeason, setEpisodesBySeason] = useState<Record<number, TVEpisodeItem[]>>({})
    const [loadingSeason, setLoadingSeason] = useState(false)

    const panelRef = useRef<HTMLDivElement>(null)
    const activeEpisodeRef = useRef<HTMLButtonElement>(null)

    const isTv = media?.type === "tv"
    const showId = isTv ? Number(media.id) : 0
    const currentSeason = media?.seasonNumber ?? 1
    const currentEpisode = media?.episodeNumber ?? 1

    // Sync selected season when route changes
    useEffect(() => {
        if (isTv && media?.seasonNumber !== undefined) {
            setSelectedSeason(media.seasonNumber)
        }
    }, [isTv, media?.seasonNumber])

    // Fetch seasons list for the TV show
    useEffect(() => {
        if (!isTv || !showId) return
        let mounted = true

        tmdb.tv_series
            .details({ series_id: showId })
            .then((details) => {
                if (!mounted) return
                const list = (details.seasons ?? [])
                    .filter((s) => s.season_number > 0 && s.episode_count > 0)
                    .sort((a, b) => a.season_number - b.season_number)
                setSeasons(list)
            })
            .catch(() => {})

        return () => {
            mounted = false
        }
    }, [tmdb, isTv, showId])

    // Fetch episodes for current season (for Prev/Next logic) and selected season (for drawer)
    useEffect(() => {
        if (!isTv || !showId) return
        const seasonToLoad = selectedSeason
        if (episodesBySeason[seasonToLoad]) return

        let mounted = true
        setLoadingSeason(true)

        tmdb.tv_seasons
            .details({ series_id: showId, season_number: seasonToLoad })
            .then((seasonData) => {
                if (!mounted) return
                setEpisodesBySeason((prev) => ({
                    ...prev,
                    [seasonToLoad]: seasonData.episodes ?? [],
                }))
            })
            .catch(() => {})
            .finally(() => {
                if (mounted) setLoadingSeason(false)
            })

        return () => {
            mounted = false
        }
    }, [tmdb, isTv, showId, selectedSeason, episodesBySeason])

    // Also ensure currentSeason episodes are cached for Next/Prev calculation
    useEffect(() => {
        if (!isTv || !showId || episodesBySeason[currentSeason]) return
        let mounted = true
        tmdb.tv_seasons
            .details({ series_id: showId, season_number: currentSeason })
            .then((seasonData) => {
                if (!mounted) return
                setEpisodesBySeason((prev) => ({
                    ...prev,
                    [currentSeason]: seasonData.episodes ?? [],
                }))
            })
            .catch(() => {})
        return () => {
            mounted = false
        }
    }, [tmdb, isTv, showId, currentSeason, episodesBySeason])

    // Close drawer on outside click or Escape key
    useEffect(() => {
        if (!open) return
        const handleClickOutside = (e: MouseEvent) => {
            if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
                setOpen(false)
                setSeasonMenuOpen(false)
            }
        }
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setOpen(false)
                setSeasonMenuOpen(false)
            }
        }
        document.addEventListener("mousedown", handleClickOutside)
        window.addEventListener("keydown", handleKey)
        return () => {
            document.removeEventListener("mousedown", handleClickOutside)
            window.removeEventListener("keydown", handleKey)
        }
    }, [open])

    // Scroll active episode into view when opening drawer
    useEffect(() => {
        if (open && selectedSeason === currentSeason) {
            const timer = window.setTimeout(() => {
                activeEpisodeRef.current?.scrollIntoView({ block: "center", behavior: "smooth" })
            }, 60)
            return () => window.clearTimeout(timer)
        }
    }, [open, selectedSeason, currentSeason, episodesBySeason])

    const regularSeasons = useMemo(() => seasons.filter((s) => s.season_number > 0), [seasons])

    const prevTarget = useMemo(() => {
        const eps = episodesBySeason[currentSeason] ?? []
        const idx = eps.findIndex((e) => e.episode_number === currentEpisode)
        if (idx > 0) {
            return { season: currentSeason, episode: eps[idx - 1].episode_number }
        }
        const seasonIdx = regularSeasons.findIndex((s) => s.season_number === currentSeason)
        if (seasonIdx > 0) {
            const prevSeason = regularSeasons[seasonIdx - 1]
            return { season: prevSeason.season_number, episode: prevSeason.episode_count }
        }
        return null
    }, [episodesBySeason, currentSeason, currentEpisode, regularSeasons])

    const nextTarget = useMemo(() => {
        const eps = episodesBySeason[currentSeason] ?? []
        const idx = eps.findIndex((e) => e.episode_number === currentEpisode)
        if (idx >= 0 && idx < eps.length - 1) {
            return { season: currentSeason, episode: eps[idx + 1].episode_number, title: eps[idx + 1].name }
        }
        const seasonIdx = regularSeasons.findIndex((s) => s.season_number === currentSeason)
        if (seasonIdx >= 0 && seasonIdx < regularSeasons.length - 1) {
            const nextSeason = regularSeasons[seasonIdx + 1]
            return { season: nextSeason.season_number, episode: 1, title: `Season ${nextSeason.season_number} Episode 1` }
        }
        return null
    }, [episodesBySeason, currentSeason, currentEpisode, regularSeasons])

    if (!isTv || !media) return null

    const goToEpisode = (seasonNum: number, episodeNum: number) => {
        setOpen(false)
        setSeasonMenuOpen(false)
        navigate(`/watch/tv/${media.id}?s=${seasonNum}&e=${episodeNum}`)
    }

    const activeSeasonObj = seasons.find((s) => s.season_number === selectedSeason)
    const visibleEpisodes = episodesBySeason[selectedSeason] ?? []

    return (
        <div ref={panelRef} className="relative flex items-center gap-1">
            {/* Previous Episode */}
            <Button
                variant="ghost"
                size="icon"
                disabled={!prevTarget}
                onClick={() => prevTarget && goToEpisode(prevTarget.season, prevTarget.episode)}
                className="text-white hover:bg-white/20 disabled:opacity-35"
                title={prevTarget ? `Previous: S${prevTarget.season}E${prevTarget.episode}` : "No previous episode"}
            >
                <SkipBack className="h-4.5 w-4.5" />
            </Button>

            {/* Next Episode */}
            <Button
                variant="ghost"
                size="sm"
                disabled={!nextTarget}
                onClick={() => nextTarget && goToEpisode(nextTarget.season, nextTarget.episode)}
                className="h-9 gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-35"
                title={nextTarget ? `Next: S${nextTarget.season}E${nextTarget.episode}${nextTarget.title ? ` — ${nextTarget.title}` : ""}` : "Last episode"}
            >
                <SkipForward className="h-4.5 w-4.5" />
                <span className="hidden md:inline">Next Ep</span>
            </Button>

            {/* Episodes Drawer Toggle */}
            <Button
                variant="ghost"
                size="sm"
                onClick={() => setOpen((v) => !v)}
                className={cn(
                    "h-9 gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-white hover:bg-white/20",
                    open && "bg-white/20"
                )}
                title="Seasons & Episodes"
            >
                <ListVideo className="h-4.5 w-4.5" />
                <span className="hidden sm:inline">
                    S{currentSeason} · E{currentEpisode}
                </span>
            </Button>

            {/* Vertical Dropdown Panel (Opens Upward above Control Bar) */}
            {open && (
                <div
                    className="absolute right-0 bottom-[calc(100%+14px)] z-50 flex w-[min(92vw,420px)] flex-col overflow-hidden rounded-2xl border border-white/15 bg-black/92 text-white shadow-2xl backdrop-blur-xl animate-in fade-in slide-in-from-bottom-2 duration-200"
                    onClick={(e) => e.stopPropagation()}
                    onWheel={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
                >
                    {/* Header + Season Selector Dropdown */}
                    <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
                        <div className="relative min-w-0 flex-1">
                            <button
                                type="button"
                                onClick={() => setSeasonMenuOpen((v) => !v)}
                                className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/8 px-3 py-2 text-left text-sm font-semibold text-white transition-colors hover:bg-white/14"
                            >
                                <span className="truncate">
                                    {activeSeasonObj?.name || `Season ${selectedSeason}`}
                                    {activeSeasonObj ? (
                                        <span className="ml-2 text-xs font-normal text-white/55">({activeSeasonObj.episode_count} eps)</span>
                                    ) : null}
                                </span>
                                <ChevronDown className={cn("h-4 w-4 shrink-0 text-white/70 transition-transform duration-200", seasonMenuOpen && "rotate-180")} />
                            </button>

                            {/* Season List Dropdown (drops downward over episodes list) */}
                            {seasonMenuOpen && seasons.length > 0 && (
                                <div className="absolute top-[calc(100%+6px)] right-0 left-0 z-20 max-h-56 overflow-y-auto rounded-xl border border-white/15 bg-zinc-950/98 p-1 shadow-xl">
                                    {seasons.map((s) => {
                                        const isSelected = s.season_number === selectedSeason
                                        return (
                                            <button
                                                key={s.id}
                                                type="button"
                                                onClick={() => {
                                                    setSelectedSeason(s.season_number)
                                                    setSeasonMenuOpen(false)
                                                }}
                                                className={cn(
                                                    "flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors",
                                                    isSelected ? "bg-primary/25 font-semibold text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
                                                )}
                                            >
                                                <span className="truncate">{s.name || `Season ${s.season_number}`}</span>
                                                <span className="ml-2 shrink-0 text-xs text-white/50">{s.episode_count} eps</span>
                                            </button>
                                        )
                                    })}
                                </div>
                            )}
                        </div>

                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                                setOpen(false)
                                setSeasonMenuOpen(false)
                            }}
                            className="size-8 shrink-0 rounded-full text-white/70 hover:bg-white/15 hover:text-white"
                            aria-label="Close episode picker"
                        >
                            <X className="h-4 w-4" />
                        </Button>
                    </div>

                    {/* Vertical Scrollable Episode List */}
                    <div className="max-h-[54vh] divide-y divide-white/8 overflow-y-auto overscroll-contain p-2">
                        {loadingSeason && visibleEpisodes.length === 0 ? (
                            <div className="space-y-2 p-2">
                                {Array.from({ length: 4 }).map((_, i) => (
                                    <div key={i} className="flex gap-3 rounded-xl bg-white/5 p-2">
                                        <div className="h-16 w-28 shrink-0 animate-pulse rounded-lg bg-white/10" />
                                        <div className="flex-1 space-y-2 py-1">
                                            <div className="h-3.5 w-3/4 animate-pulse rounded bg-white/10" />
                                            <div className="h-2.5 w-full animate-pulse rounded bg-white/10" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : visibleEpisodes.length === 0 ? (
                            <div className="py-10 text-center text-xs text-white/55">No episodes found for this season.</div>
                        ) : (
                            visibleEpisodes.map((ep) => {
                                const isCurrent = selectedSeason === currentSeason && ep.episode_number === currentEpisode
                                const thumb = ep.still_path && ep.still_path !== "/favicon.svg" ? resizeTmdbImage(ep.still_path, "w300") : null

                                return (
                                    <button
                                        key={ep.id}
                                        ref={isCurrent ? activeEpisodeRef : undefined}
                                        type="button"
                                        onClick={() => goToEpisode(selectedSeason, ep.episode_number)}
                                        className={cn(
                                            "group flex w-full items-start gap-3 rounded-xl p-2 text-left transition-colors",
                                            isCurrent ? "bg-white/14 ring-1 ring-primary/60" : "hover:bg-white/8"
                                        )}
                                    >
                                        {/* Thumbnail */}
                                        <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-zinc-900">
                                            {thumb ? (
                                                <img
                                                    src={thumb}
                                                    alt={ep.name}
                                                    loading="lazy"
                                                    decoding="async"
                                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                                />
                                            ) : (
                                                <div className="flex h-full w-full items-center justify-center text-[11px] font-semibold text-white/40">
                                                    E{ep.episode_number}
                                                </div>
                                            )}

                                            <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity group-hover:opacity-100">
                                                <Play className="h-5 w-5 fill-white text-white" />
                                            </div>

                                            <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                                E{ep.episode_number}
                                            </span>

                                            {isCurrent && (
                                                <span className="absolute top-1 right-1 rounded bg-primary px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                                                    Playing
                                                </span>
                                            )}
                                        </div>

                                        {/* Episode Metadata */}
                                        <div className="min-w-0 flex-1 py-0.5">
                                            <div className="flex items-baseline justify-between gap-2">
                                                <p className={cn("line-clamp-1 text-sm font-semibold", isCurrent ? "text-primary" : "text-white group-hover:text-primary")}>
                                                    {ep.episode_number}. {ep.name}
                                                </p>
                                                {ep.runtime ? (
                                                    <span className="shrink-0 text-[11px] text-white/50 tabular-nums">{ep.runtime}m</span>
                                                ) : null}
                                            </div>
                                            {ep.overview && (
                                                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/60">{ep.overview}</p>
                                            )}
                                        </div>
                                    </button>
                                )
                            })
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
