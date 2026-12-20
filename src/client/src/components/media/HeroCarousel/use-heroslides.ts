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
                        setLoading(false)
                    }
                }

                const detailed = await fetchDetailedMedia(mixed, tmdb)
                if (!mounted) return

                const withLogo = detailed.filter((m) => m.images?.logos?.length > 0 && (m.images?.backdrops?.length > 0 || m.backdrop_path !== undefined))
                const nextSlides = toHeroSlides(withLogo.length > 0 ? withLogo : detailed)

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
