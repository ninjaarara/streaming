import type { MovieAppendToResponseNamespace, MovieDetailsWithAppends, TMDB, TVAppendToResponseNamespace, TVDetailsWithAppends } from "@lorenzopant/tmdb"
import { MOVIE_APPENDS, TV_APPENDS } from "../constants/tmdb"

export const getMovieDetails = async (tmdb: TMDB, id: number): Promise<MovieDetailsWithAppends<typeof MOVIE_APPENDS>> => {
    const [details, videos, images, en] = await Promise.all([
        tmdb.movies.details({
            movie_id: id,
            append_to_response: MOVIE_APPENDS.join(",") as unknown as MovieAppendToResponseNamespace[],
        }),
        // details() drops unknown params — fetch videos separately so trailers are
        // included regardless of the UI language (Home Alone etc.).
        tmdb.movies.videos({ movie_id: id, include_video_language: "id,en,null" } as unknown as Parameters<TMDB["movies"]["videos"]>[0]).catch(() => null),
        tmdb.movies.images({ movie_id: id, include_image_language: "en,null,id" } as unknown as Parameters<TMDB["movies"]["images"]>[0]).catch(() => null),
        // English twin — TMDB has no Indonesian overview for many titles.
        tmdb.movies.details({ movie_id: id, language: "en-US" }).catch(() => null),
    ])
    if (en) {
        if (!details.overview && en.overview) details.overview = en.overview
        if (!details.title && en.title) details.title = en.title
    }
    return { ...details, ...(videos ? { videos } : {}), ...(images ? { images } : {}) } as unknown as MovieDetailsWithAppends<typeof MOVIE_APPENDS>
}

export const getTVDetails = async (tmdb: TMDB, id: number): Promise<TVDetailsWithAppends<typeof TV_APPENDS>> => {
    const [details, videos, images, en] = await Promise.all([
        tmdb.tv_series.details({
            series_id: id,
            append_to_response: TV_APPENDS.join(",") as unknown as TVAppendToResponseNamespace[],
        }),
        tmdb.tv_series.videos({ series_id: id, include_video_language: "id,en,null" } as unknown as Parameters<TMDB["tv_series"]["videos"]>[0]).catch(() => null),
        tmdb.tv_series.images({ series_id: id, include_image_language: "en,null,id" } as unknown as Parameters<TMDB["tv_series"]["images"]>[0]).catch(() => null),
        tmdb.tv_series.details({ series_id: id, language: "en-US" }).catch(() => null),
    ])
    if (en) {
        if (!details.overview && en.overview) details.overview = en.overview
        if (!details.name && en.name) details.name = en.name
    }
    return { ...details, ...(videos ? { videos } : {}), ...(images ? { images } : {}) } as unknown as TVDetailsWithAppends<typeof TV_APPENDS>
}

export const getSeasonDetails = async (tmdb: TMDB, tvId: number, seasonNumber: number) => {
    return await tmdb.tv_seasons.details({
        series_id: tvId,
        season_number: seasonNumber,
    })
}
