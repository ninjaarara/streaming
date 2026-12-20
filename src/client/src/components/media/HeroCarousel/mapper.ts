import type { DetailedMedia, HeroSlide, MixedMediaItem } from "./types"

export function toQuickHeroSlides(items: MixedMediaItem[]): HeroSlide[] {
    return items
        .filter(({ item }) => Boolean(item.backdrop_path))
        .slice(0, 10)
        .map(({ type, id, item }, index) => {
            const isMovie = type === "movie"
            const title = isMovie ? (item as Extract<MixedMediaItem, { type: "movie" }>["item"]).title : (item as Extract<MixedMediaItem, { type: "tv" }>["item"]).name
            const year = isMovie ? (item as Extract<MixedMediaItem, { type: "movie" }>["item"]).release_date : (item as Extract<MixedMediaItem, { type: "tv" }>["item"]).first_air_date

            return {
                id,
                type,
                title,
                year: year ?? "",
                rating: item.vote_average ? item.vote_average.toFixed(1) : "N/A",
                description: item.overview || "No description available.",
                image: item.backdrop_path!,
                badge: index >= 6 ? "Popular" : index >= 3 ? "Trending" : "New",
                runtime: "",
                logo: undefined,
            }
        })
}

export function toHeroSlides(mediaItems: DetailedMedia[]): HeroSlide[] {
    return mediaItems
        .filter((media) => Boolean(media.backdrop_path || media.images?.backdrops?.length))
        .slice(0, 10)
        .map((media, index) => {
            const isMovie = "title" in media

            const title = isMovie ? media.title : media.name

            const year = isMovie ? media.release_date : media.first_air_date

            return {
                id: media.id,
                type: isMovie ? "movie" : "tv",
                title,
                year: year ?? "",
                rating: media.vote_average ? media.vote_average.toFixed(1) : "N/A",
                description: media.overview || "No description available.",
                image: media.backdrop_path ?? media.images.backdrops[0].file_path,
                badge: index >= 6 ? "Popular" : index >= 3 ? "Trending" : "New",
                runtime: isMovie ? (media.runtime ? `${media.runtime}m` : "") : media.episode_run_time?.[0] ? `${media.episode_run_time[0]}m` : (media.status ?? ""),
                logo: media.images?.logos?.[0]?.file_path,
            }
        })
}
