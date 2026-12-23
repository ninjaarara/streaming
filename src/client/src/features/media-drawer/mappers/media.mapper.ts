import type { MovieDetailsWithAppends, TVDetailsWithAppends, TVSeason } from "@lorenzopant/tmdb"
import { MOVIE_APPENDS, TV_APPENDS } from "../constants/tmdb"
import type { MediaCast, MediaEpisode, MediaNormalized, MediaRecommendation } from "../types/media.types"
import { resizeTmdbImage } from "@/lib/tmdb-image"
import { selectBestLogo } from "@/lib/tmdb-logo"

export const mapMedia = (data: MovieDetailsWithAppends<typeof MOVIE_APPENDS> | TVDetailsWithAppends<typeof TV_APPENDS>, type: "movie" | "tv"): MediaNormalized => {
    const isMovie = type === "movie"
    const movieData = isMovie ? (data as MovieDetailsWithAppends<typeof MOVIE_APPENDS>) : null
    const tvData = !isMovie ? (data as TVDetailsWithAppends<typeof TV_APPENDS>) : null

    const trailers = (data.videos?.results ?? [])
        .filter((v) => (v.type === "Trailer" || v.type === "Teaser") && v.site === "YouTube" && /^[\w-]{11}$/.test(v.key))
        .filter((v, index, videos) => videos.findIndex((other) => other.key === v.key) === index)
        .map((v) => ({ key: v.key, name: v.name, type: v.type }))
        .sort((a, b) => Number(b.type === "Trailer") - Number(a.type === "Trailer"))
    const extra = data as unknown as {
        status?: string
        spoken_languages?: { english_name?: string; name?: string }[]
        production_companies?: { id: number; name: string; logo_path: string | null }[]
        release_dates?: { results?: { iso_3166_1: string; release_dates: { certification: string; descriptors?: string[] }[] }[] }
        content_ratings?: { results?: { iso_3166_1: string; rating: string; descriptors?: string[] }[] }
    }
    const usRelease = extra.release_dates?.results?.find((item) => item.iso_3166_1 === "US")?.release_dates.find((item) => item.certification)
    const usTvRating = extra.content_ratings?.results?.find((item) => item.iso_3166_1 === "US")
    const certification = isMovie
        ? usRelease?.certification
        : usTvRating?.rating

    const cast: MediaCast[] =
        data.credits?.cast.slice(0, 10).map((c) => ({
            id: c.id,
            name: c.name,
            character: c.character,
            profileUrl: resizeTmdbImage(c.profile_path ?? "/favicon.svg", "w185"),
        })) || []

    const recommendations: MediaRecommendation[] =
        data.recommendations?.results.slice(0, 12).map((r) => ({
            id: r.id,
            type: ("media_type" in r ? r.media_type : isMovie ? "movie" : "tv") as "movie" | "tv",
            title: ("title" in r ? r.title : r.name) as string,
            posterUrl: resizeTmdbImage(r.poster_path ?? "/favicon.svg", "w342"),
            backdropUrl: resizeTmdbImage(r.backdrop_path ?? "/favicon.svg", "w300"),
            rating: r.vote_average,
        })) || []

    return {
        id: data.id,
        type,
        title: isMovie ? movieData!.title : tvData!.name,
        overview: data.overview ?? "",
        releaseDate: isMovie ? movieData!.release_date : tvData!.first_air_date,
        rating: data.vote_average,
        voteCount: data.vote_count,
        runtime: isMovie ? movieData!.runtime : tvData!.episode_run_time?.[0],
        genres: data.genres.map((g) => g.name),
        backdropUrl: data.backdrop_path ?? "/favicon.svg",
        posterUrl: data.poster_path ?? "/favicon.svg",
        logoUrl: selectBestLogo(data.images?.logos) ?? null,
        trailers,
        status: extra.status,
        languages: (extra.spoken_languages ?? []).map((language) => language.english_name || language.name || "").filter(Boolean),
        certification,
        contentDescriptors: (isMovie ? usRelease?.descriptors : usTvRating?.descriptors)?.filter((item) => typeof item === "string" && item.trim().length > 0) ?? [],
        studios: (extra.production_companies ?? []).filter((company) => !!company.logo_path && company.logo_path !== "/favicon.svg").map((company) => ({ id: company.id, name: company.name, logoUrl: resizeTmdbImage(company.logo_path!, "w185") })),
        collection: isMovie && movieData?.belongs_to_collection ? { id: movieData.belongs_to_collection.id, name: movieData.belongs_to_collection.name } : undefined,
        cast,
        recommendations,
        seasons: tvData?.seasons
            ?.filter((s) => s.season_number > 0 && s.episode_count > 0)
            .map((s) => ({
                id: s.id,
                seasonNumber: s.season_number,
                name: s.name,
                episodeCount: s.episode_count,
                posterUrl: s.poster_path ?? `/favicon.svg`,
                airDate: s.air_date ?? "N/A",
            })),
    }
}

export const mapEpisodes = (season: TVSeason): MediaEpisode[] => {
    return season.episodes.map((e) => ({
        id: e.id,
        episodeNumber: e.episode_number,
        name: e.name,
        overview: e.overview,
        stillUrl: resizeTmdbImage(e.still_path ?? "/favicon.svg", "w300"),
        airDate: e.air_date ?? "N/A",
        runtime: e.runtime ?? 0,
    }))
}

export function formatRuntime(runtime?: number) {
    if (!runtime) return null

    const hours = Math.floor(runtime / 60)
    const minutes = runtime % 60

    return `${hours}h ${minutes}m`
}
