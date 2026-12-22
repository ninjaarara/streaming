import { TMDB } from "@lorenzopant/tmdb"

export const tmdbService = {
    getMovieDetails: async (tmdb: TMDB, id: string) => {
        const params = { movie_id: parseInt(id), append_to_response: "images", include_image_language: "en,null,id" }
        return await tmdb.movies.details(params as unknown as Parameters<TMDB["movies"]["details"]>[0])
    },

    getTvDetails: async (tmdb: TMDB, id: string) => {
        const params = { series_id: parseInt(id), append_to_response: "images", include_image_language: "en,null,id" }
        return await tmdb.tv_series.details(params as unknown as Parameters<TMDB["tv_series"]["details"]>[0])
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
