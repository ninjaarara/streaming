import { TMDB } from "@lorenzopant/tmdb"

export const tmdbService = {
    getMovieDetails: async (tmdb: TMDB, id: string) => {
        const [details, images] = await Promise.all([
            tmdb.movies.details({ movie_id: parseInt(id) }),
            tmdb.movies.images({ movie_id: parseInt(id), include_image_language: "en,null,id" } as unknown as Parameters<TMDB["movies"]["images"]>[0]).catch(() => null),
        ])
        return { ...details, ...(images ? { images } : {}) }
    },

    getTvDetails: async (tmdb: TMDB, id: string) => {
        const [details, images] = await Promise.all([
            tmdb.tv_series.details({ series_id: parseInt(id) }),
            tmdb.tv_series.images({ series_id: parseInt(id), include_image_language: "en,null,id" } as unknown as Parameters<TMDB["tv_series"]["images"]>[0]).catch(() => null),
        ])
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
