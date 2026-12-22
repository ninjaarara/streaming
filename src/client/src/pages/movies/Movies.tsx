import { useTmdb } from "@/hooks/use-tmdb"
import { HeroCarousel } from "@/components/media/HeroCarousel/HeroCarousel"
import { HeroFade } from "@/components/media/HeroCarousel/HeroFade"
import { MovieRail } from "@/components/media/MediaRail/TypedRails.tsx"
import { useCallback, useEffect, useState } from "react"
import type { Genre, TrendingParams } from "@lorenzopant/tmdb"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select.tsx"
import { useTranslation } from "react-i18next"

export default function Movies() {
    const { t } = useTranslation("common")
    const tmdb = useTmdb()
    const [trendingRange, setTrendingRange] = useState<TrendingParams>({ time_window: "day" })
    const [genres, setGenres] = useState<Genre[]>([])
    const [selectedGenre, setSelectedGenre] = useState<Genre | null>(null)

    useEffect(() => {
        let mounted = true

        async function loadGenres() {
            try {
                const data = await tmdb.genres.movie_list()
                if (mounted) {
                    setGenres(data.genres)
                    setSelectedGenre(data.genres[0])
                }
            } catch (e) {
                console.error(e)
            }
        }

        loadGenres()

        return () => {
            mounted = false
        }
    }, [tmdb.genres])

    // Performance reason: stable fetcher identities so switching the trending range or
    // genre doesn't re-trigger network fetches for the unrelated rails below.
    const fetchHero = useCallback(() => Promise.all([tmdb.movie_lists.now_playing()]), [tmdb])
    const fetchTrending = useCallback(() => tmdb.trending.movies(trendingRange), [tmdb, trendingRange])
    const fetchByGenre = useCallback(() => tmdb.discover.movie({ with_genres: selectedGenre?.id }), [tmdb, selectedGenre])
    const fetchPopular = useCallback(() => tmdb.movie_lists.popular({}), [tmdb])
    const fetchTopRated = useCallback(() => tmdb.movie_lists.top_rated(), [tmdb])

    return (
        <div className="min-h-screen overflow-hidden">
            <HeroCarousel tmdb={tmdb} fetcher={fetchHero} cacheKey="hero:movies" />

            <HeroFade />

            <section className="flex flex-col gap-8 bg-background p-8">
                <MovieRail
                    title={
                        <div className={"flex items-center justify-between"}>
                            <h2 className="text-2xl font-semibold">{t("moviesTrending")}</h2>
                            <div className="ml-4 flex items-center gap-2">
                                <Button onClick={() => setTrendingRange({ time_window: "day" })} variant={trendingRange.time_window === "day" ? "default" : "secondary"}>
                                    Today
                                </Button>
                                <Button onClick={() => setTrendingRange({ time_window: "week" })} variant={trendingRange.time_window === "week" ? "default" : "secondary"}>
                                    This Week
                                </Button>
                            </div>
                        </div>
                    }
                    fetcher={fetchTrending}
                    cacheKey={`rail:movies:trending:${trendingRange.time_window}`}
                />

                <MovieRail
                    title={
                        <div className="flex items-center justify-between">
                            <h2 className="text-2xl font-semibold">{selectedGenre ? t("genreMovies", { genre: selectedGenre.name }) : t("selectGenre")}</h2>

                            <Select
                                value={selectedGenre?.id?.toString()}
                                onValueChange={(value) => {
                                    const genre = genres.find((g) => g.id.toString() === value)

                                    if (genre) {
                                        setSelectedGenre(genre)
                                    }
                                }}
                            >
                                <SelectTrigger className="w-55">
                                    <SelectValue placeholder="Select Genre" />
                                </SelectTrigger>

                                <SelectContent>
                                    <SelectGroup>
                                        {genres.map((genre) => (
                                            <SelectItem key={genre.id} value={genre.id.toString()}>
                                                {genre.name}
                                            </SelectItem>
                                        ))}
                                    </SelectGroup>
                                </SelectContent>
                            </Select>
                        </div>
                    }
                    fetcher={fetchByGenre}
                />

                <MovieRail title={t("moviesPopular")} fetcher={fetchPopular} cacheKey="rail:movies:popular" />

                <MovieRail title={t("moviesTopRated")} fetcher={fetchTopRated} cacheKey="rail:movies:top-rated" />
            </section>
        </div>
    )
}
