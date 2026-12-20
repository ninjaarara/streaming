import * as React from "react"
import { Link } from "react-router-dom"
import { Card, CardContent } from "@/components/ui/card.tsx"
import { cn } from "@/lib/utils.ts"
import { resizeTmdbImage, tmdbImageSrcSet } from "@/lib/tmdb-image"
import { StarRating } from "@/components/media/StarRating"

export interface MediaCardProps {
    title: string
    imagePath?: string | null
    imageAlt?: string
    aspectRatio?: "portrait" | "landscape"
    className?: string
    type: "movie" | "tv"
    id: number
    rating: number
    year: number
}

// Performance reason: rails render 6-20+ of these per page; without memo, every rail
// re-render (e.g. a sibling rail loading) re-rendered every card in every other rail too.
export const MediaCard = React.memo(
    React.forwardRef<HTMLDivElement, MediaCardProps>(({ title, imagePath, imageAlt, aspectRatio = "portrait", className, rating, year, id, type }, ref) => {
        const image = imagePath ?? "/favicon.svg"
        const isPortrait = aspectRatio === "portrait"

        return (
            <Card ref={ref} className={cn("group overflow-hidden border-none py-0 transition-all", className)}>
                <CardContent className="p-0">
                    <Link
                        to={`/${type}/${id}`}
                        aria-label={title}
                        className={cn("relative block overflow-hidden rounded-md bg-muted", isPortrait ? "aspect-2/3" : "aspect-video")}
                    >
                        <img
                            src={resizeTmdbImage(image, isPortrait ? "w342" : "w780")}
                            srcSet={tmdbImageSrcSet(image, isPortrait ? [185, 342, 500] : [300, 780])}
                            sizes="(min-width: 1280px) 14vw, (min-width: 1024px) 20vw, (min-width: 768px) 25vw, (min-width: 640px) 33vw, 50vw"
                            alt={imageAlt || title}
                            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.08]"
                            loading="lazy"
                            decoding="async"
                        />

                        {/* Hover overlay */}
                        <div className="pointer-events-none absolute inset-0 flex items-end opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                            {/* Gradient shadow */}
                            <div className="absolute inset-0 bg-linear-to-t from-black/80 via-black/30 to-transparent" />

                            {/* Text content */}
                            <div className="relative z-10 w-full p-3 text-white">
                                <div className="text-sm leading-tight font-semibold">{title}</div>

                                <div className={"mt-1 flex w-full justify-between text-xs font-medium"}>
                                    <StarRating rating={rating} />
                                    <span>{year}</span>
                                </div>
                            </div>
                        </div>
                    </Link>
                </CardContent>
            </Card>
        )
    })
)

MediaCard.displayName = "MediaCard"
