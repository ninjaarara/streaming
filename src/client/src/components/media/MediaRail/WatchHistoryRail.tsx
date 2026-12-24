import { Play, X } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel"
import { useHistory } from "@/hooks/use-history"
import type { HistoryItem } from "@/app/providers/history-provider"
import { getHistoryKey } from "@/lib/history.utlis"
import { resizeTmdbImage } from "@/lib/tmdb-image"

function formatRemaining(progress?: number, duration?: number): string | null {
    if (!progress || !duration || duration <= 0) return null
    const remaining = Math.max(0, Math.round((duration - progress) / 60))
    if (remaining <= 0) return "Finished"
    if (remaining < 60) return `${remaining}m left`
    const h = Math.floor(remaining / 60)
    const m = remaining % 60
    return m > 0 ? `${h}h ${m}m left` : `${h}h left`
}

function getCardData(entry: HistoryItem) {
    if (entry.kind === "movie") {
        const image = entry.item.backdrop_path || entry.item.poster_path || ""
        const year = entry.item.release_date ? entry.item.release_date.slice(0, 4) : ""
        return {
            title: entry.item.title,
            subtitle: year || "Movie",
            image: image ? resizeTmdbImage(image, "w780") : "/favicon.svg",
            href: `/watch/movie/${entry.item.id}`,
        }
    }

    const ep = entry.item
    const image = ep.still_path || ep.backdrop_path || ep.poster_path || ""
    const epTag = `S${ep.season_number} E${ep.episode_number}`
    return {
        title: ep.tvshowtitle || ep.name,
        subtitle: ep.name ? `${epTag} · ${ep.name}` : epTag,
        image: image ? resizeTmdbImage(image, "w780") : "/favicon.svg",
        href: `/watch/tv/${ep.show_id}?s=${ep.season_number}&e=${ep.episode_number}`,
    }
}

export function WatchHistoryRail() {
    const { t } = useTranslation()
    const { history, remove } = useHistory()
    const navigate = useNavigate()

    if (history.length === 0) return null

    return (
        <div className="space-y-4">
            <h2 className="text-2xl font-semibold">{t("common:continueWatching")}</h2>
            <Carousel
                opts={{
                    align: "start",
                    loop: false,
                    dragFree: true,
                }}
                className="w-full"
            >
                <CarouselContent className="-ml-2 md:-ml-4">
                    {history.slice(0, 20).map((entry) => {
                        const key = getHistoryKey(entry)
                        const card = getCardData(entry)
                        const pct = entry.progress && entry.duration && entry.duration > 0 ? Math.min(100, Math.max(2, (entry.progress / entry.duration) * 100)) : 0
                        const remaining = formatRemaining(entry.progress, entry.duration)

                        return (
                            <CarouselItem key={key} className="basis-[62%] pl-2 sm:basis-1/2 md:basis-1/3 md:pl-4 lg:basis-1/4">
                                <div
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => navigate(card.href)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                            e.preventDefault()
                                            navigate(card.href)
                                        }
                                    }}
                                    className="group relative cursor-pointer overflow-hidden rounded-xl border border-white/10 bg-card transition-transform duration-200 hover:scale-[1.02] focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                                >
                                    <div className="relative aspect-video w-full overflow-hidden bg-muted">
                                        <img
                                            src={card.image}
                                            alt={card.title}
                                            loading="lazy"
                                            decoding="async"
                                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                        />
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

                                        <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                                            <div className="flex size-12 items-center justify-center rounded-full bg-primary/90 text-white shadow-lg backdrop-blur-sm">
                                                <Play className="ml-0.5 size-5 fill-current" />
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            aria-label={t("common:continueWatching") + ": " + card.title}
                                            onClick={(e) => {
                                                e.stopPropagation()
                                                remove(entry)
                                            }}
                                            className="absolute top-2 right-2 flex size-7 items-center justify-center rounded-full bg-black/60 text-white/80 opacity-0 backdrop-blur-sm transition-opacity hover:bg-black/85 hover:text-white group-hover:opacity-100 focus-visible:opacity-100"
                                        >
                                            <X className="size-4" />
                                        </button>

                                        <div className="absolute right-0 bottom-0 left-0 p-3">
                                            <p className="truncate text-sm font-semibold text-white">{card.title}</p>
                                            <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-white/75">
                                                <span className="truncate">{card.subtitle}</span>
                                                {remaining && <span className="shrink-0 tabular-nums">{remaining}</span>}
                                            </div>
                                        </div>

                                        {pct > 0 && (
                                            <div className="absolute right-0 bottom-0 left-0 h-1 bg-white/20">
                                                <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </CarouselItem>
                        )
                    })}
                </CarouselContent>
                <CarouselPrevious className="hidden md:flex" />
                <CarouselNext className="hidden md:flex" />
            </Carousel>
        </div>
    )
}
