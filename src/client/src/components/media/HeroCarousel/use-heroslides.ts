import { useEffect, useState } from "react"
import type { TMDB } from "@lorenzopant/tmdb"

import { toHeroSlides, toQuickHeroSlides } from "./mapper"
import { fetchDetailedMedia, resolveHeroFetcher } from "./utils"
import type { HeroFetcherResult, HeroSlide } from "./types"
import { toast } from "sonner"
import { getCachedData, isCacheFresh, setCachedData } from "@/lib/swr-cache"

export function useHeroSlides(tmdb: TMDB, fetcher: HeroFetcherResult, cacheKey?: string) {
    const [slides, setSlides] = useState<HeroSlide[]>(() => getCachedData<HeroSlide[]>(cacheKey) ?? [])
    const [loading, setLoading] = useState(() => (getCachedData<HeroSlide[]>(cacheKey)?.length ?? 0) === 0)

    useEffect(() => {
        if (!cacheKey?.startsWith("hero:home:") || !slides.length) return
        const path = slides[0].image?.match(/^https:\/\/image\.tmdb\.org\/t\/p\/[^/]+(\/[^/]+)$/)?.[1]
        if (!path) return
        try {
            const scope = cacheKey.split(":").slice(2, 4).join(":")
            localStorage.setItem("suraweb.heroHint", JSON.stringify({ path, scope, title: slides[0].title, expires: Date.now() + 86400000 }))
        } catch {
            // Optional hint for the next navigation.
        }
    }, [slides, cacheKey])

    useEffect(() => {
        const cached = getCachedData<HeroSlide[]>(cacheKey)
        if (cached && cached.length > 0) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setSlides(cached)
            setLoading(false)
            if (isCacheFresh(cacheKey)) return
        }

        let mounted = true

        async function load() {
            const hasExisting = (cached?.length ?? 0) > 0
            if (!hasExisting) setLoading(true)

            try {
                const mixed = await resolveHeroFetcher(fetcher)
                if (!mounted) return

                // Show hero immediately from the initial list response without waiting for 10 detail calls
                if (!hasExisting) {
                    const quickSlides = toQuickHeroSlides(mixed)
                    if (quickSlides.length > 0) {
                        setSlides(quickSlides)
                        setCachedData(cacheKey, quickSlides)
                        setLoading(false)
                    }
                }

                const detailed = await fetchDetailedMedia(mixed, tmdb)
                if (!mounted) return

                // Enrich in place so a slower details response never swaps the visible backdrop.
                const details = toHeroSlides(detailed)
                const nextSlides = toQuickHeroSlides(mixed).map(slide => {
                    const match = details.find(item => item.type === slide.type && item.id === slide.id)
                    return match ? { ...match, image: slide.image } : slide
                })

                if (nextSlides.length > 0) {
                    setSlides(nextSlides)
                    setCachedData(cacheKey, nextSlides)
                }
            } catch (e) {
                console.error(e)

                if (!hasExisting) {
                    toast.error("TMDB movies could not be loaded.", {
                        description: "Please reload the page or try again later.",
                    })
                }
            } finally {
                if (mounted) setLoading(false)
            }
        }

        load()

        return () => {
            mounted = false
        }
    }, [tmdb, fetcher, cacheKey])

    return { slides, loading }
}
