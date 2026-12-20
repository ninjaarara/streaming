import { useEffect, useState } from "react"
import type { MediaDrawerPayload } from "./types/drawer.types"

type Rating = { source: string; value: number }

export function ExternalRatings({ type, id }: MediaDrawerPayload) {
    const [ratings, setRatings] = useState<Rating[]>([])

    useEffect(() => {
        const controller = new AbortController()
        setRatings([])
        fetch(`/api/ratings/${type}/${id}`, { signal: controller.signal, cache: "no-store" })
            .then((response) => {
                if (!response.ok) throw new Error("Ratings unavailable")
                return response.json() as Promise<{ ratings: Rating[] }>
            })
            .then((data) => setRatings(data.ratings))
            .catch(() => {})
        return () => controller.abort()
    }, [type, id])

    const imdb = ratings.find((rating) => rating.source === "imdb")
    const critics = ratings.find((rating) => rating.source === "tomatoes")
    const audience = ratings.find((rating) => rating.source === "popcorn" || rating.source === "tomatoesaudience")
    if (!imdb && !critics && !audience) return null

    return (
        <section aria-label="External ratings" className="detail-ratings mb-6">
            {imdb && (
                <span aria-label={`IMDb ${imdb.value.toFixed(1)} out of 10`}>
                    <b className="rating-imdb" aria-hidden="true">IMDb</b>
                    {imdb.value.toFixed(1)}/10
                </span>
            )}
            {critics && (
                <span aria-label={`Tomatometer ${critics.value}%`}>
                    <img
                        className="rating-tomato"
                        src={critics.value >= 60 ? "/images/ratings/tomatometer-fresh.svg" : "/images/ratings/tomatometer-rotten.svg"}
                        alt=""
                    />
                    {critics.value}%
                </span>
            )}
            {audience && (
                <span aria-label={`Popcornmeter ${audience.value}%`}>
                    <img
                        className="rating-popcorn"
                        src={audience.value >= 60 ? "/images/ratings/popcornmeter-fresh.svg" : "/images/ratings/popcornmeter-rotten.svg"}
                        alt=""
                    />
                    {audience.value}%
                </span>
            )}
        </section>
    )
}
