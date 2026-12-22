import { createCatalog } from "./catalog"
import { createEnglishTitleFallbackPatcher } from "@/lib/browser-tmdb"
import { type ReactNode, useRef, useEffect, useCallback, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { ChevronRight } from "lucide-react"
import { useTmdb } from "@/hooks/use-tmdb"
import { useAppSettings } from "@/hooks/use-appsettings"
import { HeroCarousel } from "@/components/media/HeroCarousel/HeroCarousel"
import { HeroFade } from "@/components/media/HeroCarousel/HeroFade"
import { MovieRail, TvRail } from "@/components/media/MediaRail/TypedRails.tsx"
import { WatchHistoryRail } from "@/components/media/MediaRail/WatchHistoryRail"
import { ForYouRail } from "@/components/media/MediaRail/ForYouRail"
import { getActiveSeasonalPick } from "@/lib/seasonal-picks"
import { isJunkTvItem } from "@/lib/catalog-filter"
import { firstUpcomingTheatricalDate } from "@/lib/cinema-release"
import { cn } from "@/lib/utils"
import type { CountryISO3166_1, MovieResultItem } from "@lorenzopant/tmdb"

function RailHeader({
    title,
    subtitle,
    allTo,
    children,
}: {
    title: string
    subtitle: string
    allTo?: string
    children?: React.ReactNode
}) {
    const { t } = useTranslation("common")
    return (
        <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">{title}</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">{subtitle}</p>
                </div>
                {allTo && (
                    <Link
                        to={allTo}
                        className="mt-1 inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground sm:text-sm"
                    >
                        <span>{t("all")}</span>
                        <ChevronRight className="h-4 w-4" />
                    </Link>
                )}
            </div>
            {children}
        </div>
    )
}

// Defer only cinema requests. Render poster placeholders even on a fast scroll.
function CinemaSection({ children }: { children: ReactNode }) {
    const slot = useRef<HTMLDivElement>(null)
    const [ready, setReady] = useState(() => !("IntersectionObserver" in window))
    useEffect(() => {
        if (ready || !slot.current) return
        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                setReady(true)
                observer.disconnect()
            }
        }, { rootMargin: "1500px 0px" })
        observer.observe(slot.current)
        return () => observer.disconnect()
    }, [ready])
    return (
        <div ref={slot} className="flex flex-col gap-10">
            {ready ? children : [0, 1].map(row => (
                <div key={row} aria-hidden="true" className="space-y-4">
                    <div className="h-6 w-40 rounded bg-muted" />
                    <div className="h-4 w-28 rounded bg-muted" />
                    <div className="flex gap-4 overflow-hidden">
                        {Array.from({ length: 7 }, (_, index) => (
                            <div key={index} className="shrink-0 basis-1/2 sm:basis-1/3 md:basis-1/4 lg:basis-1/5 xl:basis-1/7 aspect-2/3 rounded-xl bg-muted" />
                        ))}
                    </div>
                </div>
            ))}
        </div>
    )
}

function localDay() {
    return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
}

export function HomePage() {
    const { locale, region, standalone, tmdbApiKey } = useAppSettings()
    const shared = !standalone && tmdbApiKey === import.meta.env.VITE_TMDB_API_KEY
    const scope = [locale, region ?? "global", shared ? "server" : "direct"].join(":")
    return <HomeContent key={scope} scope={scope} shared={shared} standalone={standalone} tmdbApiKey={tmdbApiKey} />
}

function HomeContent({ scope, shared, standalone, tmdbApiKey }: { scope: string; shared: boolean; standalone: boolean; tmdbApiKey: string }) {
    const { t, i18n } = useTranslation("common")
    const tmdb = useTmdb()
    const { region, locale } = useAppSettings()
    const cinemaRegion = region ?? "global"
    const catalog = useMemo(
        () => createCatalog(locale, cinemaRegion, shared, createEnglishTitleFallbackPatcher(tmdbApiKey, { language: locale, region: cinemaRegion }, !standalone && !tmdbApiKey ? window.location.origin : undefined)),
        [locale, cinemaRegion, shared, standalone, tmdbApiKey]
    )
    const [today, setToday] = useState(localDay)
    useEffect(() => {
        const refreshDay = () => setToday(localDay())
        const timer = window.setInterval(refreshDay, 60000)
        window.addEventListener("focus", refreshDay)
        return () => {
            window.clearInterval(timer)
            window.removeEventListener("focus", refreshDay)
        }
    }, [])
    const [topRatedTab, setTopRatedTab] = useState<"movie" | "tv" | "anime">("movie")
    const [trendingTab, setTrendingTab] = useState<"movie" | "tv" | "anime">("movie")
    const seasonalPick = useMemo(() => {
        const pick = getActiveSeasonalPick()
        if (!pick) return pick
        if (i18n.language.startsWith("id")) {
            const labels = {
                christmas: ["Pilihan Natal", "Film untuk menemani suasana Natal"],
                "new-year": ["Pilihan Tahun Baru", `Sambut ${pick.year} dengan film penuh keceriaan`],
                ramadan: ["Pilihan Ramadan", "Kisah inspiratif untuk seluruh keluarga"],
                eid: ["Pilihan Lebaran", "Film hangat untuk merayakan Idulfitri"],
                valentines: ["Pilihan Valentine", "Kisah cinta untuk hari kasih sayang"],
                "lunar-new-year": ["Pilihan Imlek", "Film Asia untuk menyambut tahun baru"],
                "independence-day": ["Pilihan Hari Kemerdekaan", "Rayakan kemerdekaan dengan sinema Indonesia"],
                halloween: ["Pilihan Halloween", "Horor dan thriller untuk malam Halloween"],
            }
            const [title, subtitle] = labels[pick.id]
            return { ...pick, title, subtitle }
        }
        // Other locales: translated when available, English default otherwise.
        const keyMap = {
            christmas: "seasonalChristmas", "new-year": "seasonalNewYear", ramadan: "seasonalRamadan",
            eid: "seasonalEid", valentines: "seasonalValentines", "lunar-new-year": "seasonalLunarNewYear",
            "independence-day": "seasonalIndependenceDay", halloween: "seasonalHalloween",
        }
        const key = keyMap[pick.id]
        return key ? { ...pick, title: t(key, pick.title), subtitle: t(`${key}Sub`, pick.subtitle) } : pick
    }, [today, i18n.language, t])

    const fetchHero = useCallback(() => catalog.read(data => [data.movies, data.tv], () => Promise.all([tmdb.movie_lists.now_playing(), tmdb.tv_lists.popular()])), [catalog, tmdb])
    const fetchSeasonalPicks = useCallback(
        () => (seasonalPick ? tmdb.discover.movie(seasonalPick.params) : Promise.resolve({ results: [] })),
        [tmdb, seasonalPick]
    )
    const fetchTop10Movies = useCallback(() => catalog.read(data => data.trendingMovies, () => tmdb.trending.movies({ time_window: "day" })), [catalog, tmdb])
    const fetchTrendingSeries = useCallback(async () => {
        const page = await tmdb.trending.tv({ time_window: "day" })
        return { results: page.results.filter((show) => !isJunkTvItem(show)) }
    }, [tmdb])
    const fetchTopRatedMovies = useCallback(() => catalog.read(data => data.rated, () => tmdb.movie_lists.top_rated()), [catalog, tmdb])
    const fetchTopRatedTv = useCallback(async () => {
        const page = await tmdb.tv_lists.top_rated()
        return { results: page.results.filter((show) => !isJunkTvItem(show)) }
    }, [tmdb])
    const fetchTopRatedAnime = useCallback(() => tmdb.discover.tv({ with_genres: 16, with_origin_country: "JP" as CountryISO3166_1, "vote_count.gte": 200, sort_by: "vote_average.desc" }), [tmdb])
    const fetchPopularAnime = useCallback(() => catalog.read(data => data.anime, () => tmdb.discover.tv({ with_genres: 16, with_origin_country: "JP" as CountryISO3166_1, sort_by: "popularity.desc" })), [catalog, tmdb])
    const fetchTrendingAnime = useCallback(async () => {
        const pages = await Promise.all([1, 2, 3, 4, 5].map((page) => tmdb.trending.tv({ time_window: "day", page })))
        return { results: pages.flatMap((page) => page.results).filter((show) => show.genre_ids?.includes(16) && show.original_language === "ja" && !isJunkTvItem(show)) }
    }, [tmdb])
    const fetchCinemaMovies = useCallback(async (kind: "now" | "upcoming") => catalog.cinema(kind, today, async () => {
        const results: MovieResultItem[] = []
        const checkMovie = async (movie: MovieResultItem) => {
            const releases = await tmdb.movies.release_dates({ movie_id: movie.id })
            const dates = releases.results.filter((entry) => cinemaRegion === "global" || entry.iso_3166_1 === cinemaRegion).flatMap((entry) => entry.release_dates)
                .filter((entry) => entry.type === 2 || entry.type === 3)
                .map((entry) => entry.release_date.slice(0, 10))
                .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
                .sort()
            // A later release in another country (or a re-release) does not make a
            // film upcoming if it has already reached cinemas in this scope.
            const date = kind === "now" ? dates.filter((value) => value <= today).at(-1) : firstUpcomingTheatricalDate(dates, today)
            return date ? { ...movie, release_date: date } : null
        }
        const first = kind === "now" ? await tmdb.movie_lists.now_playing({ page: 1 }) : await tmdb.movie_lists.upcoming({ page: 1 })
        const pageCount = kind === "upcoming" ? Math.min(first.total_pages, 5) : 1
        const extra = await Promise.allSettled(Array.from({ length: pageCount - 1 }, (_, i) => tmdb.movie_lists.upcoming({ page: i + 2 })))
        const seen = new Set<number>()
        const candidates = [first, ...extra.flatMap((page) => page.status === "fulfilled" ? [page.value] : [])].flatMap((page) => page.results).filter((movie) => {
            if (seen.has(movie.id)) return false
            seen.add(movie.id)
            return true
        })
        // Limit concurrency to avoid overwhelming TMDB while checking releases in parallel.
        let cursor = 0
        let successes = 0
        await Promise.all(Array.from({ length: Math.min(25, candidates.length) }, async () => {
            while (cursor < candidates.length) {
                const movie = candidates[cursor++]
                try {
                    const result = await checkMovie(movie)
                    successes++
                    if (result) results.push(result)
                } catch {
                    // A missing release record should not hide other films.
                }
            }
        }))
        if (candidates.length && !successes) throw new Error("Could not load theatrical release dates")
        if (kind === "upcoming") results.sort((a, b) => a.release_date.localeCompare(b.release_date))
        else {
            const positions = new Map(candidates.map((movie, index) => [movie.id, index]))
            results.sort((a, b) => positions.get(a.id)! - positions.get(b.id)!)
        }
        return { results }
    }), [catalog, today, tmdb, cinemaRegion])
    const fetchNowPlaying = useCallback(() => fetchCinemaMovies("now"), [fetchCinemaMovies])
    const fetchUpcoming = useCallback(() => fetchCinemaMovies("upcoming"), [fetchCinemaMovies])

    const trendingHeader = (
        <RailHeader title={t("homeSections.trending", "Trending")} subtitle={t("homeSections.trendingDescription", "What people are watching right now")}>
            <div className="inline-flex flex-wrap gap-2">
                {([ ["movie", "Movies"], ["tv", "TV Shows"], ["anime", "Anime"] ] as const).map(([tab, label]) => (
                    <button key={tab} type="button" onClick={() => setTrendingTab(tab)} aria-pressed={trendingTab === tab} className={cn("rounded-full px-4 py-1.5 text-xs font-semibold transition-all sm:text-sm", trendingTab === tab ? "bg-white text-black shadow-sm" : "border border-white/15 bg-white/6 text-white/75 hover:bg-white/12 hover:text-white")}>
                        {t(`homeSections.${tab === "movie" ? "movies" : tab === "tv" ? "shows" : "anime"}`, label)}
                    </button>
                ))}
            </div>
        </RailHeader>
    )

    const topRatedHeader = (
        <RailHeader title={t("homeSections.topRated", "Top Rated")} subtitle={t("homeSections.topRatedDescription", "Critically acclaimed, audience approved")}>
            <div className="inline-flex items-center gap-2">
                <button
                    type="button"
                    onClick={() => setTopRatedTab("movie")}
                    className={cn(
                        "rounded-full px-4 py-1.5 text-xs font-semibold transition-all sm:text-sm",
                        topRatedTab === "movie"
                            ? "bg-white text-black shadow-sm"
                            : "border border-white/15 bg-white/6 text-white/75 hover:bg-white/12 hover:text-white"
                    )}
                >
                    {t("homeSections.movies", "Movies")}
                </button>
                <button
                    type="button"
                    onClick={() => setTopRatedTab("tv")}
                    className={cn(
                        "rounded-full px-4 py-1.5 text-xs font-semibold transition-all sm:text-sm",
                        topRatedTab === "tv"
                            ? "bg-white text-black shadow-sm"
                            : "border border-white/15 bg-white/6 text-white/75 hover:bg-white/12 hover:text-white"
                    )}
                >
                    {t("homeSections.shows", "TV Shows")}
                </button>
                <button
                    type="button"
                    onClick={() => setTopRatedTab("anime")}
                    className={cn(
                        "rounded-full px-4 py-1.5 text-xs font-semibold transition-all sm:text-sm",
                        topRatedTab === "anime"
                            ? "bg-white text-black shadow-sm"
                            : "border border-white/15 bg-white/6 text-white/75 hover:bg-white/12 hover:text-white"
                    )}
                >
                    Anime
                </button>
            </div>
        </RailHeader>
    )

    return (
        <div className="min-h-screen overflow-hidden">
            <HeroCarousel tmdb={tmdb} fetcher={fetchHero} cacheKey={`hero:home:${scope}`} />

            <HeroFade />

            <section className="flex flex-col gap-10 bg-background px-4 py-8 sm:px-8">
                <WatchHistoryRail />

                {seasonalPick && (
                    <MovieRail
                        title={<RailHeader title={seasonalPick.title} subtitle={seasonalPick.subtitle} allTo="/discover" />}
                        fetcher={fetchSeasonalPicks}
                        cacheKey={`rail:home:seasonal:${seasonalPick.id}:${scope}`}
                    />
                )}

                <ForYouRail />

                <MovieRail
                    title={<RailHeader title={t("homeSections.topMovies", "Top 10 Movies Today")} subtitle={t("homeSections.popularMovies", "Popular movies right now")} allTo="/movies" />}
                    fetcher={fetchTop10Movies}
                    cacheKey={`rail:home:top10-movies:${scope}`}
                    ranked
                    limit={10}
                />

                <TvRail
                    title={<RailHeader title={t("homeSections.topSeries", "Top 10 Series Today")} subtitle={t("homeSections.popularSeries", "Popular series right now")} allTo="/shows" />}
                    fetcher={fetchTrendingSeries}
                    cacheKey={`rail:home:trending-series:${scope}`}
                    ranked
                    limit={10}
                />

                <TvRail
                    title={<RailHeader title={t("homeSections.topAnime", "Top 10 Anime Today")} subtitle={t("homeSections.popularAnime", "Popular anime right now")} allTo="/anime" />}
                    fetcher={fetchPopularAnime}
                    cacheKey={`rail:home:top10-anime:${scope}`}
                    ranked
                    limit={10}
                />

                {trendingTab === "movie" ? (
                    <MovieRail title={trendingHeader} fetcher={fetchTop10Movies} cacheKey={`rail:home:top10-movies:${scope}`} />
                ) : trendingTab === "tv" ? (
                    <TvRail title={trendingHeader} fetcher={fetchTrendingSeries} cacheKey={`rail:home:trending-series:${scope}`} />
                ) : (
                    <TvRail title={trendingHeader} fetcher={fetchTrendingAnime} cacheKey={`rail:home:trending-anime:${scope}`} />
                )}

                {topRatedTab === "movie" ? (
                    <MovieRail title={topRatedHeader} fetcher={fetchTopRatedMovies} cacheKey={`rail:home:top-rated-movies:${scope}`} />
                ) : topRatedTab === "tv" ? (
                    <TvRail title={topRatedHeader} fetcher={fetchTopRatedTv} cacheKey={`rail:home:top-rated-tv:${scope}`} />
                ) : (
                    <TvRail title={topRatedHeader} fetcher={fetchTopRatedAnime} cacheKey={`rail:home:top-rated-anime:${scope}`} />
                )}

                <CinemaSection>
                    <MovieRail title={<RailHeader title={t("homeSections.nowPlaying", "Now Playing")} subtitle={`${t("homeSections.inTheaters", "In theaters now")}${cinemaRegion === "global" ? "" : ` · ${cinemaRegion}`}`} />} fetcher={fetchNowPlaying} cacheKey={`rail:home:cinema-now:${scope}:${today}`} emptyMessage={t("homeSections.noneNow", "No verified theatrical releases found for this region.")} />
                    <MovieRail title={<RailHeader title={t("homeSections.upcoming", "Upcoming Movies")} subtitle={`${t("homeSections.comingSoon", "Coming soon to theaters")}${cinemaRegion === "global" ? "" : ` · ${cinemaRegion}`}`} />} fetcher={fetchUpcoming} cacheKey={`rail:home:cinema-upcoming-v3:${scope}:${today}`} emptyMessage={t("homeSections.noneUpcoming", "No upcoming theatrical releases found for this region.")} showReleaseDate />
                </CinemaSection>

            </section>
        </div>
    )
}

export default HomePage
