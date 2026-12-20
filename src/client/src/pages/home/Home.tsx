import { useCallback } from "react"
import { useTmdb } from "@/hooks/use-tmdb"
import { HeroCarousel } from "@/components/media/HeroCarousel/HeroCarousel"
import { HeroFade } from "@/components/media/HeroCarousel/HeroFade"
import { MovieRail, TvRail } from "@/components/media/MediaRail/TypedRails.tsx"
import { WatchHistoryRail } from "@/components/media/MediaRail/WatchHistoryRail"

export function HomePage() {
    const tmdb = useTmdb()

    // Performance reason: stable fetcher identities stop MediaRail/HeroCarousel from
    // re-fetching from TMDB whenever HomePage re-renders for unrelated reasons (theme,
    // drawer, search dialog state, etc).
    const fetchHero = useCallback(() => Promise.all([tmdb.movie_lists.now_playing(), tmdb.tv_lists.popular()]), [tmdb])
    const fetchPopularMovies = useCallback(() => tmdb.movie_lists.popular({}), [tmdb])
    const fetchTrendingTv = useCallback(() => tmdb.tv_lists.popular({}), [tmdb])
    const fetchTopRatedMovies = useCallback(() => tmdb.movie_lists.top_rated(), [tmdb])

    return (
        <div className="min-h-screen overflow-hidden">
            <HeroCarousel tmdb={tmdb} fetcher={fetchHero} cacheKey="hero:home" />

            <HeroFade />

            <section className="flex flex-col gap-8 bg-background p-8">
                <WatchHistoryRail />

                <MovieRail title="Popular Movies" fetcher={fetchPopularMovies} cacheKey="rail:home:popular-movies" />

                <TvRail title="Trending TV Shows" fetcher={fetchTrendingTv} cacheKey="rail:home:trending-tv" />

                <MovieRail title="Top Rated Movies" fetcher={fetchTopRatedMovies} cacheKey="rail:home:top-rated-movies" />
            </section>
        </div>
    )
}

export default HomePage
