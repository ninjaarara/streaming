import { useCallback, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { ChevronRight } from "lucide-react"
import { useTmdb } from "@/hooks/use-tmdb"
import { HeroCarousel } from "@/components/media/HeroCarousel/HeroCarousel"
import { HeroFade } from "@/components/media/HeroCarousel/HeroFade"
import { MovieRail, TvRail } from "@/components/media/MediaRail/TypedRails.tsx"
import { WatchHistoryRail } from "@/components/media/MediaRail/WatchHistoryRail"
import { ForYouRail } from "@/components/media/MediaRail/ForYouRail"
import { getActiveSeasonalPick } from "@/lib/seasonal-picks"
import { cn } from "@/lib/utils"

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
                        <span>All</span>
                        <ChevronRight className="h-4 w-4" />
                    </Link>
                )}
            </div>
            {children}
        </div>
    )
}

export function HomePage() {
    const tmdb = useTmdb()
    const [topRatedTab, setTopRatedTab] = useState<"movie" | "tv">("movie")
    const seasonalPick = useMemo(() => getActiveSeasonalPick(), [])

    const fetchHero = useCallback(() => Promise.all([tmdb.movie_lists.now_playing(), tmdb.tv_lists.popular()]), [tmdb])
    const fetchSeasonalPicks = useCallback(
        () => (seasonalPick ? tmdb.discover.movie(seasonalPick.params) : Promise.resolve({ results: [] })),
        [tmdb, seasonalPick]
    )
    const fetchTop10Movies = useCallback(() => tmdb.trending.movies({ time_window: "day" }), [tmdb])
    const fetchTrendingSeries = useCallback(() => tmdb.trending.tv({ time_window: "day" }), [tmdb])
    const fetchTopRatedMovies = useCallback(() => tmdb.movie_lists.top_rated(), [tmdb])
    const fetchTopRatedTv = useCallback(() => tmdb.tv_lists.top_rated(), [tmdb])

    const topRatedHeader = (
        <RailHeader title="Top Rated" subtitle="Critically acclaimed, audience approved">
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
                    Movies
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
                    TV Shows
                </button>
            </div>
        </RailHeader>
    )

    return (
        <div className="min-h-screen overflow-hidden">
            <HeroCarousel tmdb={tmdb} fetcher={fetchHero} cacheKey="hero:home" />

            <HeroFade />

            <section className="flex flex-col gap-10 bg-background px-4 py-8 sm:px-8">
                <WatchHistoryRail />

                {seasonalPick && (
                    <MovieRail
                        title={<RailHeader title={seasonalPick.title} subtitle={seasonalPick.subtitle} allTo="/discover" />}
                        fetcher={fetchSeasonalPicks}
                        cacheKey={`rail:home:seasonal:${seasonalPick.id}`}
                    />
                )}

                <ForYouRail />

                <MovieRail
                    title={<RailHeader title="Top 10 Movies Today" subtitle="Popular movies right now" allTo="/movies" />}
                    fetcher={fetchTop10Movies}
                    cacheKey="rail:home:top10-movies"
                    ranked
                    limit={10}
                />

                <TvRail
                    title={<RailHeader title="Trending Series" subtitle="Popular series right now" allTo="/shows" />}
                    fetcher={fetchTrendingSeries}
                    cacheKey="rail:home:trending-series"
                    ranked
                    limit={10}
                />

                {topRatedTab === "movie" ? (
                    <MovieRail title={topRatedHeader} fetcher={fetchTopRatedMovies} cacheKey="rail:home:top-rated-movies" />
                ) : (
                    <TvRail title={topRatedHeader} fetcher={fetchTopRatedTv} cacheKey="rail:home:top-rated-tv" />
                )}
            </section>
        </div>
    )
}

export default HomePage
