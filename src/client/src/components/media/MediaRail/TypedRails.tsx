import { MediaRail, type MediaRailProps } from "./MediaRail.tsx"
import { MediaCard } from "./MediaCard.tsx"
import type { MovieResultItem, TVSeriesResultItem } from "@lorenzopant/tmdb"

type BaseMediaRailProps<T> = Omit<MediaRailProps<T>, "renderItem" | "getKey"> & {
    ranked?: boolean
}

export type MovieRailProps = BaseMediaRailProps<MovieResultItem> & { showReleaseDate?: boolean }

export function MovieRail({ ranked, showReleaseDate, ...props }: MovieRailProps) {
    return (
        <MediaRail<MovieResultItem>
            {...props}
            getKey={(movie) => movie.id}
            renderItem={(movie, index) => (
                <MediaCard
                    title={movie.title}
                    imagePath={movie.poster_path}
                    fallbackImagePath={movie.backdrop_path}
                    imageAlt={movie.title}
                    id={movie.id}
                    type={"movie"}
                    year={new Date(movie.release_date).getFullYear()}
                    releaseDate={movie.release_date}
                    rating={movie.vote_average}
                    rank={ranked ? index + 1 : undefined}
                />
            )}
        />
    )
}

export type TvRailProps = BaseMediaRailProps<TVSeriesResultItem>

export function TvRail({ ranked, ...props }: TvRailProps) {
    return (
        <MediaRail<TVSeriesResultItem>
            {...props}
            getKey={(tv) => tv.id}
            renderItem={(tv, index) => (
                <MediaCard
                    title={tv.name}
                    imagePath={tv.poster_path}
                    fallbackImagePath={tv.backdrop_path}
                    imageAlt={tv.name}
                    id={tv.id}
                    type={"tv"}
                    year={new Date(tv.first_air_date).getFullYear()}
                    releaseDate={tv.first_air_date}
                    rating={tv.vote_average}
                    rank={ranked ? index + 1 : undefined}
                />
            )}
        />
    )
}
