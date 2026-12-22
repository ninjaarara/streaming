import { useTmdb } from "@/hooks/use-tmdb"
import { useTranslation } from "react-i18next"
import { HeroCarousel } from "@/components/media/HeroCarousel/HeroCarousel"
import { HeroFade } from "@/components/media/HeroCarousel/HeroFade"
import { MovieRail, TvRail } from "@/components/media/MediaRail/TypedRails.tsx"
import { useCallback, useMemo, useState } from "react"
import type { CountryISO3166_1 } from "@lorenzopant/tmdb"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select.tsx"

const ANIME_GENRE_ID = 16
const JAPAN_COUNTRY = "JP" as CountryISO3166_1

const ANIME_SUBGENRES = [
    { id: 10759, name: "Action & Adventure" },
    { id: 10765, name: "Sci-Fi & Fantasy" },
    { id: 35, name: "Comedy" },
    { id: 18, name: "Drama" },
    { id: 9648, name: "Mystery" },
] as const

export default function Anime() {
    const { t } = useTranslation("common")
    const tmdb = useTmdb()
    const [selectedGenre, setSelectedGenre] = useState<(typeof ANIME_SUBGENRES)[number]>(ANIME_SUBGENRES[0])

    const recentDate = useMemo(() => {
        const d = new Date()
        d.setDate(d.getDate() - 120)
        return d.toISOString().slice(0, 10)
    }, [])

    const fetchHero = useCallback(
        () =>
            Promise.all([
                tmdb.discover.tv({
                    with_genres: ANIME_GENRE_ID,
                    with_origin_country: JAPAN_COUNTRY,
                    sort_by: "popularity.desc",
                }),
            ]),
        [tmdb]
    )

    const fetchPopularSeries = useCallback(
        () =>
            tmdb.discover.tv({
                with_genres: ANIME_GENRE_ID,
                with_origin_country: JAPAN_COUNTRY,
                sort_by: "popularity.desc",
            }),
        [tmdb]
    )

    const fetchAiring = useCallback(
        () =>
            tmdb.discover.tv({
                with_genres: ANIME_GENRE_ID,
                with_origin_country: JAPAN_COUNTRY,
                "air_date.gte": recentDate,
                sort_by: "popularity.desc",
            }),
        [tmdb, recentDate]
    )

    const fetchByGenre = useCallback(
        () =>
            tmdb.discover.tv({
                with_genres: `${ANIME_GENRE_ID},${selectedGenre.id}`,
                with_origin_country: JAPAN_COUNTRY,
                sort_by: "popularity.desc",
            }),
        [tmdb, selectedGenre]
    )

    const fetchTopRatedSeries = useCallback(
        () =>
            tmdb.discover.tv({
                with_genres: ANIME_GENRE_ID,
                with_origin_country: JAPAN_COUNTRY,
                "vote_count.gte": 200,
                sort_by: "vote_average.desc",
            }),
        [tmdb]
    )

    const fetchPopularMovies = useCallback(
        () =>
            tmdb.discover.movie({
                with_genres: ANIME_GENRE_ID,
                with_origin_country: JAPAN_COUNTRY,
                sort_by: "popularity.desc",
            }),
        [tmdb]
    )

    const fetchTopRatedMovies = useCallback(
        () =>
            tmdb.discover.movie({
                with_genres: ANIME_GENRE_ID,
                with_origin_country: JAPAN_COUNTRY,
                "vote_count.gte": 200,
                sort_by: "vote_average.desc",
            }),
        [tmdb]
    )

    return (
        <div className="min-h-screen overflow-hidden">
            <HeroCarousel tmdb={tmdb} fetcher={fetchHero} cacheKey="hero:anime" />

            <HeroFade />

            <section className="flex flex-col gap-8 bg-background p-8">
                <TvRail title={t("animePopularSeries")} fetcher={fetchPopularSeries} cacheKey="rail:anime:popular-series" />

                <TvRail title={t("animeAiring")} fetcher={fetchAiring} cacheKey="rail:anime:airing" />

                <TvRail
                    title={
                        <div className="flex items-center justify-between">
                            <h2 className="text-2xl font-semibold">{t("genreAnime", { genre: selectedGenre.name })}</h2>

                            <Select
                                value={selectedGenre.id.toString()}
                                onValueChange={(value) => {
                                    const genre = ANIME_SUBGENRES.find((g) => g.id.toString() === value)
                                    if (genre) setSelectedGenre(genre)
                                }}
                            >
                                <SelectTrigger className="w-55">
                                    <SelectValue placeholder="Select Genre" />
                                </SelectTrigger>

                                <SelectContent>
                                    <SelectGroup>
                                        {ANIME_SUBGENRES.map((genre) => (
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
                    cacheKey={`rail:anime:genre:${selectedGenre.id}`}
                />

                <TvRail title={t("animeTopRatedSeries")} fetcher={fetchTopRatedSeries} cacheKey="rail:anime:top-rated-series" />

                <MovieRail title={t("animePopularMovies")} fetcher={fetchPopularMovies} cacheKey="rail:anime:popular-movies" />

                <MovieRail title={t("animeTopRatedMovies")} fetcher={fetchTopRatedMovies} cacheKey="rail:anime:top-rated-movies" />
            </section>
        </div>
    )
}
