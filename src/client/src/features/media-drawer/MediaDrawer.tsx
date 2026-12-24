import { lazy, Suspense, useEffect, useState } from "react"
import { Clock, Download, Play, Share2 } from "lucide-react"
import { toast } from "sonner"
import { useTranslation } from "react-i18next"

const DownloadsModal = lazy(() => import("./DownloadsModal").then((m) => ({ default: m.DownloadsModal })))
import { isNotYetReleased } from "@/lib/cinema-release"
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { Button } from "@/components/ui/button"
import { useMediaDetails } from "./hooks/useMediaDetails"
import { MediaCast } from "./MediaCast"
import { MediaCollection } from "./MediaCollection"
import { MediaEpisodes } from "./MediaEpisodes"
import { MediaRecommendations } from "./MediaRecommendations"
import { TrailerSection } from "./TrailerSection"
import { ExternalRatings } from "./ExternalRatings"
import { ParentalGuidance } from "./ParentalGuidance"
import type { MediaDrawerPayload } from "./types/drawer.types"
import { formatRuntime } from "@/features/media-drawer/mappers/media.mapper.ts"
import { cn } from "@/lib/utils.ts"
import { StarRating } from "@/components/media/StarRating"
import { useNavigate, useParams } from "react-router-dom"
import { useMediaDrawer } from "@/features/media-drawer/hooks/useMediaDrawer.ts"
import { resizeTmdbImage } from "@/lib/tmdb-image"
import { getKnownTitleQuality, rememberTitleQuality, type TitleQualityBadge } from "@/lib/quality-badge"
import "./media-detail-layout.css"

export function MediaDrawer({ payload }: { payload: MediaDrawerPayload }) {
    const { closeAll } = useMediaDrawer()

    return (
        <Drawer open onOpenChange={(open) => !open && closeAll()}>
            <DrawerContent className="lenis-stopped lenis-disabled mx-auto mt-0 h-[98vh] max-w-6xl bg-black pt-0 outline-none" data-lenis-prevent="true">
                <DrawerHeader className="sr-only">
                    <DrawerTitle>Media Drawer</DrawerTitle>
                    <DrawerDescription>Content below</DrawerDescription>
                </DrawerHeader>
                <MediaDetailsContent payload={payload} inDrawer />
            </DrawerContent>
        </Drawer>
    )
}

export function MediaDetailsPage({ type }: { type: MediaDrawerPayload["type"] }) {
    const { id: rawId } = useParams()
    const id = Number(rawId)

    useEffect(() => {
        window.scrollTo(0, 0)
    }, [type, id])

    if (!rawId || !/^\d+$/.test(rawId) || !Number.isSafeInteger(id) || id < 1) {
        return <p className="flex min-h-screen items-center justify-center text-muted-foreground">Media not found.</p>
    }

    return (
        <article className="relative min-h-screen bg-[var(--night,#000)]">
            <MediaDetailsContent key={`${type}-${id}`} payload={{ type, id }} />
        </article>
    )
}

function MediaDetailsContent({ payload, inDrawer = false }: { payload: MediaDrawerPayload; inDrawer?: boolean }) {
    const { t } = useTranslation("common")
    const { data, isLoading } = useMediaDetails(payload.type, payload.id)
    const navigate = useNavigate()
    const [qualityBadge, setQualityBadge] = useState<TitleQualityBadge | null>(() => getKnownTitleQuality(payload.type, payload.id))
    const [downloadsOpen, setDownloadsOpen] = useState(false)

    useEffect(() => {
        const known = getKnownTitleQuality(payload.type, payload.id)
        setQualityBadge(known)
        if (known === "4K" || payload.type !== "movie") return
        const controller = new AbortController()
        let retryTimer: number | undefined
        const probe = (allowRetry: boolean) => {
            fetch(`/api/v1/quality/movie/${payload.id}`, { signal: controller.signal })
                .then((r) => (r.ok ? r.json() : null))
                .then((res: { has4k?: boolean; hasHd?: boolean; maxQuality?: TitleQualityBadge | null; pending?: boolean } | null) => {
                    if (controller.signal.aborted) return
                    const detected: TitleQualityBadge | null = res?.has4k ? "4K" : res?.hasHd ? "HD" : res?.maxQuality ?? null
                    if (detected) {
                        rememberTitleQuality("movie", payload.id, detected)
                        setQualityBadge((prev) => (prev === "4K" ? "4K" : detected))
                    }
                    if (!res?.has4k && res?.pending && allowRetry) {
                        retryTimer = window.setTimeout(() => probe(false), 6000)
                    }
                })
                .catch(() => undefined)
        }
        probe(true)
        return () => {
            if (retryTimer) clearTimeout(retryTimer)
            controller.abort()
        }
    }, [payload.type, payload.id])
    const notReleased = isNotYetReleased(data?.releaseDate)

    const handlePlay = () => {
        if (!data || notReleased) return

        const path = payload.type === "movie" ? `/watch/movie/${data.id}` : `/watch/tv/${data.id}`

        navigate(path)
    }

    const handleShare = async () => {
        if (!data) return
        const shareUrl = `${window.location.origin}/${payload.type}/${data.id}`
        try {
            if (navigator.share) {
                await navigator.share({ title: data.title, url: shareUrl })
                return
            }
            await navigator.clipboard.writeText(shareUrl)
            toast.success("Link disalin ke clipboard")
        } catch {
            /* user cancelled share sheet */
        }
    }

    return (
        <>
            {isLoading ? (
                <MediaDrawerSkeleton />
            ) : !data ? (
                <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Failed to load media details.</div>
            ) : (
                <div className={cn("relative", inDrawer && "h-full overflow-y-auto")}>
                    {/* STICKY HERO */}
                    <div className={cn("detail-hero w-full", inDrawer ? "sticky top-0" : "relative")}>
                        {data.backdropUrl ? (
                            <picture className="block h-full w-full">
                                <source media="(max-width: 767px)" srcSet={resizeTmdbImage(data.backdropUrl, "w780")} />
                                <img
                                    src={resizeTmdbImage(data.backdropUrl, "w1280")}
                                    alt={`${data.title} backdrop`}
                                    draggable={false}
                                    fetchPriority="high"
                                    className="h-full w-full rounded-t-2xl object-cover object-top"
                                />
                            </picture>
                        ) : (
                            <div className="flex h-full items-center justify-center bg-muted text-sm text-muted-foreground">No backdrop available</div>
                        )}

                        {/* MULTI-LAYER OVERLAY */}
                        <div className="detail-hero-shade" />
                    </div>

                    {/* CONTENT */}
                    <div className="detail-layout relative z-20 px-4 pb-10 text-white md:px-8">
                        <div className="detail-layout-intro">
                        <div className="detail-layout-main">
                        {/* LOGO / TITLE */}
                        <div className="detail-title mb-6 animate-in duration-700 fade-in">
                            {data.logoUrl ? (
                                <h1>
                                    <img src={resizeTmdbImage(data.logoUrl, "w500")} alt={data.title} draggable={false} decoding="async" className="h-auto w-full object-contain drop-shadow-2xl" />
                                </h1>
                            ) : (
                                <h1 className="text-2xl font-black tracking-tight text-white drop-shadow-2xl md:text-4xl lg:text-6xl">{data.title}</h1>
                            )}
                        </div>

                        {/* META */}
                        <div className="detail-metadata mb-5 flex animate-in flex-wrap items-center gap-3 delay-100 duration-700 fade-in">
                            {data.genres.slice(0, 3).map((genre) => <span className="detail-genre" key={genre}>{genre}</span>)}
                            <span className="detail-meta-break" aria-hidden="true" />
                            {data.releaseDate && <span>{new Date(data.releaseDate).getFullYear()}</span>}

                            {data.runtime && (
                                <span>{formatRuntime(data.runtime)}</span>
                            )}

                            {data.certification && <span className="detail-certification" title="US content rating">{data.certification}</span>}

                            {qualityBadge === "4K" && (
                                <span className="inline-flex items-center rounded-full bg-[#3b82f6] px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide text-black shadow-sm">
                                    4K
                                </span>
                            )}
                            {qualityBadge === "HD" && (
                                <span className="inline-flex items-center rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide text-white shadow-sm">
                                    HD
                                </span>
                            )}

                            {data.rating > 0 && <StarRating rating={data.rating} className="text-sm font-semibold text-white" />}
                        </div>

                        {/* ACTIONS */}
                        <div className="mb-6 flex animate-in flex-wrap items-center gap-3 delay-200 duration-700 fade-in">
                            <Button className="detail-play rounded-full px-8 font-semibold shadow-lg transition-all enabled:hover:scale-105 enabled:hover:shadow-xl" onClick={handlePlay} disabled={notReleased}>
                                {notReleased ? <Clock className="mr-2 h-5 w-5" /> : <Play className="mr-2 h-5 w-5 fill-white" />}
                                {notReleased ? t("notYetReleased", "Not Yet Released") : t("play", "Play")}
                            </Button>

                            {!notReleased && (
                                <button
                                    type="button"
                                    onClick={() => setDownloadsOpen(true)}
                                    aria-label="Unduhan"
                                    title="Unduhan"
                                    className="flex size-11 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white backdrop-blur-md transition-all hover:scale-105 hover:bg-white/20"
                                >
                                    <Download className="size-5" />
                                </button>
                            )}

                            <button
                                type="button"
                                onClick={handleShare}
                                aria-label="Bagikan"
                                title="Bagikan"
                                className="flex size-11 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white backdrop-blur-md transition-all hover:scale-105 hover:bg-white/20"
                            >
                                <Share2 className="size-5" />
                            </button>
                        </div>

                        {downloadsOpen && (
                            <Suspense fallback={null}>
                                <DownloadsModal
                                    open={downloadsOpen}
                                    onClose={() => setDownloadsOpen(false)}
                                    id={data.id}
                                    type={data.type}
                                    title={data.title}
                                    seasons={data.seasons}
                                />
                            </Suspense>
                        )}

                        {/* OVERVIEW */}
                        <div className="mb-8 max-w-2xl animate-in text-left text-sm leading-relaxed text-white/80 delay-300 duration-700 fade-in">{data.overview}</div>
                        <ExternalRatings type={payload.type} id={payload.id} />
                        <ParentalGuidance type={payload.type} id={payload.id} />

                        </div>
                        <aside className="detail-layout-facts" aria-label="Title details">
                            {data.runtime ? <div><span>Runtime</span><strong>{formatRuntime(data.runtime)} <EstimatedEnd runtime={data.runtime} /></strong></div> : null}
                            {data.releaseDate && <div><span>Release</span><strong>{new Date(`${data.releaseDate}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</strong></div>}
                            {data.languages.length > 0 && <div><span>Language</span><strong>{data.languages.join(", ")}</strong></div>}
                            {data.status && <div><span>Status</span><strong>{data.status}</strong></div>}
                            {data.studios.length > 0 && <div className="detail-studios" aria-label="Production studios">{data.studios.map((studio) => <img key={studio.id} src={studio.logoUrl} alt={studio.name} title={studio.name} loading="lazy" />)}</div>}
                        </aside>
                        </div>

                        <TrailerSection trailers={data.trailers} title={data.title} backdropUrl={data.backdropUrl && resizeTmdbImage(data.backdropUrl, "w780")} />

                        {/* TV EPISODES */}
                        {data.type === "tv" && data.seasons && (
                            <div className="mb-8">
                                <MediaEpisodes tvId={data.id} seasons={data.seasons} fallbackStill={data.backdropUrl} />
                            </div>
                        )}

                        {/* CAST */}
                        <div className="mb-8">
                            <MediaCast cast={data.cast} />
                        </div>

                        {/* COLLECTION */}
                        {data.collection && <MediaCollection collection={data.collection} currentId={data.id} />}

                        {/* RECOMMENDATIONS */}
                        <div>
                            <MediaRecommendations recommendations={data.recommendations} />
                        </div>
                    </div>
                </div>
            )}
        </>
    )
}

function EstimatedEnd({ runtime }: { runtime: number }) {
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 30_000)
        return () => window.clearInterval(timer)
    }, [])
    const end = new Date(now + runtime * 60_000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    return <>· Ends {end}</>
}

function MediaDrawerSkeleton() {
    return (
        <div className="relative h-full overflow-y-auto bg-[var(--night,#000)]">
            {/* STICKY HERO */}
            <div className="sticky top-0 h-screen w-full">
                <div className="absolute inset-0 animate-pulse bg-muted" />
                <div className="absolute inset-0 bg-linear-to-t from-[var(--night,#000)] via-black/40 to-transparent" />
            </div>

            {/* CONTENT */}
            <div className="relative z-20 -mt-[45vh] px-4 pb-10 md:px-8">
                <div className="mb-5 h-12 w-[40%] animate-pulse rounded-md bg-muted" />

                <div className="mb-5 flex flex-wrap gap-2">
                    {Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className="h-8 w-20 animate-pulse rounded-full bg-muted" />
                    ))}
                </div>

                <div className="mb-6 flex gap-2">
                    <div className="h-10 w-28 animate-pulse rounded-full bg-muted" />
                    <div className="h-10 w-28 animate-pulse rounded-full bg-muted" />
                    <div className="h-10 w-10 animate-pulse rounded-full bg-muted" />
                </div>

                <div className="max-w-2xl space-y-2">
                    <div className="h-3 w-full animate-pulse rounded bg-muted" />
                    <div className="h-3 w-full animate-pulse rounded bg-muted" />
                    <div className="h-3 w-[80%] animate-pulse rounded bg-muted" />
                </div>
            </div>
        </div>
    )
}
