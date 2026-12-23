import { useEffect, useState } from "react"
import { Star } from "lucide-react"
import type { CollectionItem } from "@lorenzopant/tmdb"
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel"
import { useTmdb } from "@/hooks/use-tmdb"
import { resizeTmdbImage } from "@/lib/tmdb-image"
import { useMediaDrawer } from "./hooks/useMediaDrawer"

interface MediaCollectionProps {
    collection: { id: number; name: string }
    currentId: number
}

export function MediaCollection({ collection, currentId }: MediaCollectionProps) {
    const tmdb = useTmdb()
    const { open } = useMediaDrawer()
    const [parts, setParts] = useState<CollectionItem[]>([])

    useEffect(() => {
        let mounted = true
        setParts([])

        tmdb.collections
            .details({ collection_id: collection.id })
            .then((res) => {
                if (!mounted || !res?.parts?.length) return
                const sorted = [...res.parts].sort((a, b) => {
                    const da = a.release_date || "9999-99-99"
                    const db = b.release_date || "9999-99-99"
                    return da.localeCompare(db)
                })
                setParts(sorted)
            })
            .catch(() => {})

        return () => {
            mounted = false
        }
    }, [tmdb, collection.id])

    if (parts.length < 2) return null

    return (
        <section className="mb-8 space-y-4">
            <h3 className="text-xl font-semibold text-white">Part of the {collection.name}</h3>

            <Carousel className="w-full" opts={{ align: "start", dragFree: true }}>
                <CarouselContent className="-ml-4">
                    {parts.map((item) => {
                        const year = item.release_date ? item.release_date.slice(0, 4) : null
                        const hasRating = typeof item.vote_average === "number" && item.vote_average > 0
                        const posterUrl = item.poster_path && item.poster_path !== "/favicon.svg" ? resizeTmdbImage(item.poster_path, "w342") : null
                        const isCurrent = item.id === currentId

                        return (
                            <CarouselItem key={item.id} className="basis-1/3 pl-4 md:basis-1/5 lg:basis-1/8">
                                <div
                                    className="group cursor-pointer space-y-2"
                                    onClick={() => {
                                        if (!isCurrent) open({ type: "movie", id: item.id })
                                    }}
                                >
                                    <div
                                        className={`relative aspect-[2/3] overflow-hidden rounded-lg bg-muted ${
                                            isCurrent ? "ring-2 ring-white/50" : ""
                                        }`}
                                    >
                                        {posterUrl ? (
                                            <img
                                                src={posterUrl}
                                                alt={item.title}
                                                loading="lazy"
                                                decoding="async"
                                                width={342}
                                                height={513}
                                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
                                            />
                                        ) : (
                                            <div className="flex h-full w-full items-center justify-center bg-muted px-3 text-center text-xs text-muted-foreground">
                                                {item.title}
                                            </div>
                                        )}
                                    </div>

                                    <div className="space-y-0.5">
                                        <p className="line-clamp-1 text-sm font-medium text-white transition-colors group-hover:text-primary">
                                            {item.title}
                                        </p>
                                        {(hasRating || year) && (
                                            <p className="flex items-center gap-1.5 text-xs font-medium text-white/75">
                                                {hasRating && (
                                                    <span className="inline-flex items-center gap-1 font-semibold text-yellow-400">
                                                        <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" />
                                                        {item.vote_average.toFixed(1)}
                                                    </span>
                                                )}
                                                {hasRating && year && <span className="text-white/40">·</span>}
                                                {year && <span>{year}</span>}
                                            </p>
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
        </section>
    )
}
