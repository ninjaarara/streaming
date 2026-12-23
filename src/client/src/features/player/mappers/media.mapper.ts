import type { MovieDetails, TVSeriesDetails, TVEpisode } from "@lorenzopant/tmdb"
import type { UnifiedMedia } from "../types/media.types"
import type { PlaybackBundle } from "../types/player.types"

export function mapMovieToUnified(movie: MovieDetails, playback: PlaybackBundle): UnifiedMedia {
    const extra = movie as unknown as { images?: { logos?: { file_path: string | null; iso_639_1?: string | null }[] } }
    return {
        id: movie.id.toString(),
        type: "movie",
        title: movie.title,
        overview: movie.overview ?? "No overview available.",
        posterUrl: movie.poster_path ?? "",
        backdropUrl: movie.backdrop_path ?? "",
        releaseDate: movie.release_date,
        originalLanguage: movie.original_language,
        rating: movie.vote_average,
        logoUrl: (extra.images?.logos ?? []).find(l => l.file_path)?.file_path ?? undefined,
        runtime: movie.runtime,
        playback,
    }
}

export function mapTvEpisodeToUnified(show: TVSeriesDetails, episode: TVEpisode, playback: PlaybackBundle): UnifiedMedia {
    const extra = show as unknown as { images?: { logos?: { file_path: string | null; iso_639_1?: string | null }[] } }
    return {
        id: show.id.toString(),
        type: "tv",
        title: show.name,
        overview: episode.overview || show.overview || "No overview available.",
        posterUrl: show.poster_path ?? "",
        backdropUrl: episode.still_path ?? "",
        releaseDate: episode.air_date,
        originalLanguage: show.original_language,
        rating: show.vote_average,
        logoUrl: (extra.images?.logos ?? []).find(l => l.file_path)?.file_path ?? undefined,
        seasonNumber: episode.season_number,
        episodeNumber: episode.episode_number,
        episodeTitle: episode.name,
        playback,
    }
}
