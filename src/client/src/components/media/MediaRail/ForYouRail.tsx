import { useCallback, useMemo } from "react"
import { useHistory } from "@/hooks/use-history"
import { useTmdb } from "@/hooks/use-tmdb"
import { useTranslation } from "react-i18next"
import { MovieRail, TvRail } from "./TypedRails"

export function ForYouRail() {
    const { t } = useTranslation()
    const { history } = useHistory()
    const tmdb = useTmdb()

    const seed = useMemo(() => {
        if (!history.length) return null
        const latest = history[0]
        if (latest.kind === "movie") {
            return {
                type: "movie" as const,
                id: latest.item.id,
                title: latest.item.title,
            }
        }
        return {
            type: "tv" as const,
            id: latest.item.show_id,
            title: latest.item.tvshowtitle,
        }
    }, [history])

    const fetchMovieRecs = useCallback(async () => {
        if (!seed || seed.type !== "movie") return { results: [] }
        const recs = await tmdb.movies.recommendations({ movie_id: seed.id })
        if (recs.results?.length) return recs
        return tmdb.movies.similar({ movie_id: seed.id })
    }, [tmdb, seed])

    const fetchTvRecs = useCallback(async () => {
        if (!seed || seed.type !== "tv") return { results: [] }
        const recs = await tmdb.tv_series.recommendations({ series_id: seed.id })
        if (recs.results?.length) return recs
        return tmdb.tv_series.similar({ series_id: seed.id })
    }, [tmdb, seed])

    if (!seed) return null

    const header = (
        <div>
            <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">{t("common:forYou")}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">{t("common:inspiredBy")} {seed.title}</p>
        </div>
    )

    if (seed.type === "movie") {
        return <MovieRail title={header} fetcher={fetchMovieRecs} cacheKey={`rail:home:for-you:movie:${seed.id}`} />
    }

    return <TvRail title={header} fetcher={fetchTvRecs} cacheKey={`rail:home:for-you:tv:${seed.id}`} />
}
