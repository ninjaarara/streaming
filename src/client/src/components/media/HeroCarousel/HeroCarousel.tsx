import { useEffect, useMemo, useState } from "react"
import type { TMDB } from "@lorenzopant/tmdb"
import { Carousel, type CarouselApi, CarouselContent, CarouselItem } from "@/components/ui/carousel"
import { useHeroSlides } from "./use-heroslides"
import type { HeroFetcherResult } from "./types"
import { AUTOPLAY_DELAY, useHeroAutoplay } from "./use-hero-autoplay"
import { Button } from "@/components/ui/button.tsx"
import { StarRating } from "@/components/media/StarRating"
import "@/styles/animation.css"
import { useMediaDrawer } from "@/components/media/drawer/hooks/useMediaDrawer"
import { useIsMobile } from "@/hooks/use-mobile.ts"
import { useNavigate } from "react-router-dom"
import { resizeTmdbImage, tmdbImageSrcSet } from "@/lib/tmdb-image"
import { isNotYetReleased } from "@/lib/cinema-release"
import { useTranslation } from "react-i18next"
import { Clock } from "lucide-react"

export function HeroCarousel({ tmdb, fetcher, cacheKey }: { tmdb: TMDB; fetcher: HeroFetcherResult; cacheKey?: string }) {
    const { t } = useTranslation("common")
    const { open } = useMediaDrawer()
    const { slides, loading } = useHeroSlides(tmdb, fetcher, cacheKey)
    const isMobile = useIsMobile()
    const navigate = useNavigate()

    const [heroApi, setHeroApi] = useState<CarouselApi>()
    const [activeSlide, setActiveSlide] = useState(0)
    const [progressKey, setProgressKey] = useState(0)
    const [visibleSlides, setVisibleSlides] = useState<number[]>([])
    const [preloadedProgress, setPreloadedProgress] = useState<number>()

    useHeroAutoplay({
        heroApi,
        enabled: true,
        slideCount: slides.length,
        onSelect: (index) => {
            setActiveSlide(index)
            setProgressKey((p) => p + 1)
        },
    })

    useEffect(() => {
        if (!heroApi) return
        const updateVisibleSlides = () => {
            const viewport = heroApi.rootNode().getBoundingClientRect()
            const nodes = heroApi.slideNodes()
            // Embla can report a slide touching the viewport edge as visible.
            setVisibleSlides(heroApi.slidesInView().filter((index) => {
                const slide = nodes[index]?.getBoundingClientRect()
                if (!slide) return false
                const overlap = Math.min(slide.right, viewport.right) - Math.max(slide.left, viewport.left)
                return overlap > slide.width * 0.04
            }))
        }
        heroApi.on("slidesInView", updateVisibleSlides)
        heroApi.on("reInit", updateVisibleSlides)
        updateVisibleSlides()
        return () => {
            heroApi.off("slidesInView", updateVisibleSlides)
            heroApi.off("reInit", updateVisibleSlides)
        }
    }, [heroApi])

    useEffect(() => {
        if (!heroApi || loading || slides.length < 2) return
        const timer = window.setTimeout(() => setPreloadedProgress(progressKey), AUTOPLAY_DELAY - 1800)
        return () => window.clearTimeout(timer)
    }, [heroApi, loading, slides.length, progressKey])

    const heroEmptyState = useMemo(
        () => (
            <section className="relative h-[80vh] w-full overflow-hidden bg-background md:h-screen">
                <div className="absolute inset-0 bg-[linear-gradient(110deg,rgba(0,0,0,0.92)_10%,rgba(0,0,0,0.45)_45%,rgba(0,0,0,0.82)_100%)]" />
                <div className="relative z-10 flex h-full items-end">
                    <div className="mx-auto w-full max-w-7xl px-6 pb-18 sm:px-8 lg:px-12 lg:pb-23">
                        <div className="max-w-2xl space-y-5">
                            <div className="h-12 w-72 animate-pulse rounded-lg bg-white/10 sm:h-16 sm:w-96" />
                            <div className="flex items-center gap-4">
                                <div className="h-5 w-20 animate-pulse rounded bg-white/10" />
                                <div className="h-5 w-24 animate-pulse rounded bg-white/10" />
                            </div>
                            <div className="space-y-2">
                                <div className="h-4 w-full max-w-xl animate-pulse rounded bg-white/10" />
                                <div className="h-4 w-4/5 max-w-lg animate-pulse rounded bg-white/10" />
                            </div>
                            <div className="flex items-center gap-3 pt-4">
                                <div className="h-10 w-24 animate-pulse rounded-full bg-white/15" />
                                <div className="h-10 w-32 animate-pulse rounded-full bg-white/10" />
                            </div>
                        </div>
                    </div>
                </div>
            </section>
        ),
        []
    )

    if (loading || slides.length === 0) return heroEmptyState
    const upcomingSlide = (activeSlide + 1) % slides.length

    return (
        <Carousel setApi={setHeroApi} opts={{ loop: true, inViewThreshold: 0.08 }} className="h-full w-full">
            <CarouselContent className="ml-0 h-full">
                {slides.map((slide, index) => {
                    const isActive = index === activeSlide
                    const showArtwork = isActive || visibleSlides.includes(index) || (index === upcomingSlide && preloadedProgress === progressKey)

                    return (
                        <CarouselItem key={`${slide.type}-${slide.id}`} className="pl-0">
                            <section className="relative h-[80vh] w-full overflow-hidden md:h-screen">
                                <div className="absolute inset-0">
                                    {showArtwork && (
                                        <picture className="block h-full w-full">
                                            <source media="(max-width: 767px)" srcSet={resizeTmdbImage(slide.image, "w780")} />
                                            <img
                                                crossOrigin="anonymous"
                                                src={resizeTmdbImage(slide.image, "w1280")}
                                                alt=""
                                                fetchPriority={isActive ? "high" : "low"}
                                                decoding="async"
                                                className="h-full w-full object-cover object-center"
                                            />
                                        </picture>
                                    )}
                                </div>
                                <div className="absolute inset-0 bg-[linear-gradient(110deg,rgba(0,0,0,0.92)_10%,rgba(0,0,0,0.45)_45%,rgba(0,0,0,0.82)_100%)]" />
                                <div className="relative z-10 flex h-full items-end">
                                    <div className="mx-auto w-full max-w-7xl px-6 pb-18 sm:px-8 lg:px-12 lg:pb-23">
                                        <div className="max-w-2xl space-y-5">
                                            {showArtwork &&
                                                (slide.logo ? (
                                                    <img
                                                        className="max-h-34 max-w-[50vw] sm:max-w-140"
                                                        crossOrigin="anonymous"
                                                        src={resizeTmdbImage(slide.logo, "w500")}
                                                        srcSet={tmdbImageSrcSet(slide.logo, [300, 500])}
                                                        sizes="(max-width: 639px) 50vw, 560px"
                                                        alt={slide.title}
                                                        decoding="async"
                                                    />
                                                ) : (
                                                    <h1 className="text-3xl font-bold tracking-tight text-white drop-shadow-md sm:text-5xl">{slide.title}</h1>
                                                ))}
                                            <div className="flex flex-wrap items-center gap-4 text-sm text-white/70 sm:text-base">
                                                <StarRating rating={slide.rating} className="font-semibold" />
                                                {slide.year && !Number.isNaN(Date.parse(slide.year)) && <span>{new Date(slide.year).toLocaleDateString()}</span>}
                                                {slide.runtime && <span>{slide.runtime}</span>}
                                            </div>

                                            <p className="max-w-xl text-sm leading-relaxed text-white/70 sm:text-base">
                                                {slide.description.length > (isMobile ? 100 : 235)
                                                    ? `${slide.description
                                                          .slice(0, isMobile ? 100 : 235)
                                                          .split(" ")
                                                          .slice(0, -1)
                                                          .join(" ")}...`
                                                    : slide.description}
                                            </p>
                                            <div className="flex flex-wrap items-center gap-3 pt-4">
                                                <Button
                                                    className="rounded-full px-7"
                                                    disabled={isNotYetReleased(slide.year)}
                                                    onClick={() => {
                                                        if (slide.type === "movie") {
                                                            navigate("/watch/movie/" + slide.id)
                                                        } else if (slide.type === "tv") {
                                                            navigate("/watch/tv/" + slide.id + "?s=1&e=1")
                                                        }
                                                    }}
                                                >
                                                    {isNotYetReleased(slide.year) ? <><Clock className="mr-2 h-4 w-4" />{t("notYetReleased", "Not Yet Released")}</> : t("play", "Play")}
                                                </Button>

                                                <Button
                                                    variant="outline"
                                                    className="rounded-full border-white/30 bg-white/10 px-7 text-white backdrop-blur-md hover:bg-white/20 hover:text-white"
                                                    onClick={() => open({ type: slide.type, id: slide.id })}
                                                >
                                                    Learn more
                                                </Button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </section>
                        </CarouselItem>
                    )
                })}
            </CarouselContent>

            <div className="absolute bottom-8 left-1/2 z-10 flex -translate-x-1/2 gap-3">
                {slides.map((slide, index) => {
                    const isActive = activeSlide === index

                    return (
                        <button
                            key={`dot-${slide.title}-${slide.year}`}
                            type="button"
                            aria-label={`Show ${slide.title}`}
                            aria-current={isActive}
                            onClick={() => {
                                heroApi?.scrollTo(index)
                                setProgressKey((p) => p + 1)
                            }}
                            className={`relative h-2.5 overflow-hidden rounded-full transition-all duration-300 ${isActive ? "w-10 bg-primary/20" : "w-2.5 bg-white/30 hover:bg-white/50"}`}
                        >
                            {isActive && <div key={`${progressKey}-${index}`} className="animate-carousel-progress absolute inset-0 origin-left rounded-full bg-primary" />}
                        </button>
                    )
                })}
            </div>
        </Carousel>
    )
}
