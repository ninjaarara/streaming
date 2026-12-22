import { TMDB } from "@lorenzopant/tmdb"

export const tmdbService = {
    getMovieDetails: async (tmdb: TMDB, id: string) => {
        const mid = parseInt(id)
        const [details, images, en] = await Promise.all([
            tmdb.movies.details({ movie_id: mid }),
            tmdb.movies.images({ movie_id: mid, include_image_language: "en,null,id" } as unknown as Parameters<TMDB["movies"]["images"]>[0]).catch(() => null),
            // English twin — TMDB has no Indonesian overview for many titles.
            tmdb.movies.details({ movie_id: mid, language: "en-US" }).catch(() => null),
        ])
        if (en) {
            if (!details.overview && en.overview) details.overview = en.overview
            if (!details.title && en.title) details.title = en.title
        }
        return { ...details, ...(images ? { images } : {}) }
    },

    getTvDetails: async (tmdb: TMDB, id: string) => {
        const sid = parseInt(id)
        const [details, images, en] = await Promise.all([
            tmdb.tv_series.details({ series_id: sid }),
            tmdb.tv_series.images({ series_id: sid, include_image_language: "en,null,id" } as unknown as Parameters<TMDB["tv_series"]["images"]>[0]).catch(() => null),
            tmdb.tv_series.details({ series_id: sid, language: "en-US" }).catch(() => null),
        ])
        if (en) {
            if (!details.overview && en.overview) details.overview = en.overview
            if (!details.name && en.name) details.name = en.name
        }
        return { ...details, ...(images ? { images } : {}) }
    },

    getEpisodeDetails: async (tmdb: TMDB, showId: string, season: number, episode: number) => {
        return await tmdb.tv_episodes.details({
            series_id: parseInt(showId),
            season_number: season,
            episode_number: episode,
        })
    },

    getSeasonDetails: async (tmdb: TMDB, showId: string, season: number) => {
        return await tmdb.tv_seasons.details({
            series_id: parseInt(showId),
            season_number: season,
        })
    },
}
