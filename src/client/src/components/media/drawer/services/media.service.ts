import type { MovieAppendToResponseNamespace, MovieDetailsWithAppends, TMDB, TVAppendToResponseNamespace, TVDetailsWithAppends } from "@lorenzopant/tmdb"
import { MOVIE_APPENDS, TV_APPENDS } from "../constants/tmdb"

export const getMovieDetails = async (tmdb: TMDB, id: number): Promise<MovieDetailsWithAppends<typeof MOVIE_APPENDS>> => {
    const params = {
        movie_id: id,
        append_to_response: MOVIE_APPENDS.join(",") as unknown as MovieAppendToResponseNamespace[],
        // Keep videos from all languages — TMDB otherwise filters to the UI language
        // and details of untranslated titles lose their trailer (e.g. Home Alone).
        include_video_language: "id,en,null",
    }
    return (await tmdb.movies.details(params as unknown as Parameters<TMDB["movies"]["details"]>[0])) as unknown as MovieDetailsWithAppends<typeof MOVIE_APPENDS>
}

export const getTVDetails = async (tmdb: TMDB, id: number): Promise<TVDetailsWithAppends<typeof TV_APPENDS>> => {
    const params = {
        series_id: id,
        append_to_response: TV_APPENDS.join(",") as unknown as TVAppendToResponseNamespace[],
        include_video_language: "id,en,null",
    }
    return (await tmdb.tv_series.details(params as unknown as Parameters<TMDB["tv_series"]["details"]>[0])) as unknown as TVDetailsWithAppends<typeof TV_APPENDS>
}

export const getSeasonDetails = async (tmdb: TMDB, tvId: number, seasonNumber: number) => {
    return await tmdb.tv_seasons.details({
        series_id: tvId,
        season_number: seasonNumber,
    })
}
