import * as React from "react"
import { Link } from "react-router-dom"
import { Film, Star } from "lucide-react"
import { useTranslation } from "react-i18next"
import { isNotYetReleased } from "@/lib/cinema-release"
import { cn } from "@/lib/utils.ts"
import { resizeTmdbImage, tmdbImageSrcSet } from "@/lib/tmdb-image"

export interface MediaCardProps {
    title: string
    imagePath?: string | null
    fallbackImagePath?: string | null
    imageAlt?: string
    aspectRatio?: "portrait" | "landscape"
    className?: string
    type: "movie" | "tv"
    id: number
    rating: number
    year: number
    rank?: number
    releaseDate?: string
}

function CardArtwork({ imagePath, fallbackImagePath, title, portrait }: {
    imagePath?: string | null
    fallbackImagePath?: string | null
    title: string
    portrait: boolean
}) {
    const [attempt, setAttempt] = React.useState(0)
    const candidates = [
        ...(imagePath ? [{ src: resizeTmdbImage(imagePath, portrait ? "w342" : "w780"), responsive: true }, { src: imagePath, responsive: false }] : []),
        ...(fallbackImagePath ? [{ src: resizeTmdbImage(fallbackImagePath, "w780"), responsive: false }] : []),
    ].filter((candidate, index, all) => all.findIndex(other => other.src === candidate.src) === index)
    const candidate = candidates[attempt]
    if (!candidate) return <div role="img" aria-label={title} className="flex h-full w-full items-center justify-center text-muted-foreground"><Film aria-hidden="true" className="h-8 w-8" /></div>
    return (
        <img
            crossOrigin="anonymous"
            src={candidate.src}
            srcSet={candidate.responsive && imagePath ? tmdbImageSrcSet(imagePath, portrait ? [185, 342, 500] : [300, 780]) : undefined}
            sizes="(min-width: 1280px) 14vw, (min-width: 1024px) 20vw, (min-width: 768px) 25vw, (min-width: 640px) 33vw, 50vw"
            alt={title}
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-105"
            loading="lazy"
            decoding="async"
            onError={() => setAttempt(current => current + 1)}
        />
    )
}

// Performance reason: rails render 6-20+ of these per page; without memo, every rail
// re-render (e.g. a sibling rail loading) re-rendered every card in every other rail too.
export const MediaCard = React.memo(
    React.forwardRef<HTMLDivElement, MediaCardProps>(({ title, imagePath, fallbackImagePath, imageAlt, aspectRatio = "portrait", className, rating, year, id, type, rank, releaseDate }, ref) => {
        const { i18n } = useTranslation()
        const isPortrait = aspectRatio === "portrait"
        const hasValidYear = Number.isFinite(year) && year > 1900
        const hasRating = Number.isFinite(rating) && rating > 0
        const date = releaseDate && /^\d{4}-\d{2}-\d{2}$/.test(releaseDate) ? new Date(`${releaseDate}T00:00:00Z`) : undefined
        const formattedDate = date && !Number.isNaN(date.getTime())
            ? new Intl.DateTimeFormat(i18n.resolvedLanguage || "en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(date)
            : undefined
        const dateLabel = formattedDate ?? (hasValidYear ? String(year) : undefined)
        const upcoming = isNotYetReleased(releaseDate)
        const { t } = useTranslation("common")

        return (
            <div ref={ref} className={cn("group", className)}>
                <Link to={`/${type}/${id}`} onPointerDown={() => import("@/features/media-drawer/MediaDrawer")} aria-label={title} className="block space-y-1.5 sm:space-y-2">
                    <div className={cn("relative overflow-hidden rounded-lg bg-muted sm:rounded-xl", isPortrait ? "aspect-2/3" : "aspect-video")}>
                        <CardArtwork key={JSON.stringify([imagePath, fallbackImagePath, isPortrait])} imagePath={imagePath} fallbackImagePath={fallbackImagePath} title={imageAlt || title} portrait={isPortrait} />

                        {upcoming && (
                            <span className="pointer-events-none absolute top-2 right-2 rounded-full bg-primary/90 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase shadow-md backdrop-blur">
                                {t("comingSoon", "Coming Soon")}
                            </span>
                        )}
                        {rank !== undefined && (
                            <>
                                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/75 via-black/25 to-transparent" />
                                <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute bottom-1 left-2 select-none text-4xl leading-none font-black tracking-tighter sm:bottom-1.5 sm:left-2.5 sm:text-[4.25rem]"
                                    style={{
                                        color: "rgba(0, 0, 0, 0.72)",
                                        WebkitTextStroke: "2px rgba(255, 255, 255, 0.92)",
                                        textShadow: "0 6px 18px rgba(0, 0, 0, 0.8)",
                                    }}
                                >
                                    {rank}
                                </span>
                            </>
                        )}
                    </div>

                    <div className="space-y-0.5 px-0.5">
                        <p className="line-clamp-1 text-xs font-semibold text-foreground transition-colors group-hover:text-primary sm:text-sm">{title}</p>
                        {(hasRating || dateLabel) && (
                            <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground sm:gap-1.5 sm:text-xs">
                                {hasRating && (
                                    <span className="inline-flex items-center gap-1 font-semibold text-yellow-400">
                                        <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" />
                                        {rating.toFixed(1)}
                                    </span>
                                )}
                                {hasRating && dateLabel && <span className="text-white/35">·</span>}
                                {dateLabel && <span>{dateLabel}</span>}
                            </p>
                        )}
                    </div>
                </Link>
            </div>
        )
    })
)

MediaCard.displayName = "MediaCard"
