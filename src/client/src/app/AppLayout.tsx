import { Suspense, useEffect } from "react"
import { ArrowLeft } from "lucide-react"
import { Outlet, useLocation, useNavigate } from "react-router-dom"
import { useSeason, SeasonalDecor, Weather } from "@/components/layout/SeasonalDecor"
import Header from "@/components/layout/Header"
import Footer from "@/components/layout/Footer"
import NavigationProgress from "@/components/layout/NavigationProgress"
import StartupOverlay from "@/components/animations/StartupOverlay.tsx"
import { MediaDrawerRoot } from "@/components/media/drawer/MediaDrawerRoot"
import { useMediaDrawer } from "@/components/media/drawer/hooks/useMediaDrawer.ts"

const PAGE_FALLBACK = (
    <div className="flex min-h-screen w-full items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-primary border-t-transparent" />
    </div>
)

export default function AppLayout() {
    const { isVisible } = useMediaDrawer()
    const { pathname } = useLocation()
    const navigate = useNavigate()
    const season = useSeason()

    // Reset scroll on route change so a new page never opens scrolled
    // to the previous page's position (mobile had no Lenis to mask this).
    useEffect(() => {
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior })
    }, [pathname])

    const isDiscover = /^\/discover\/?$/i.test(pathname)
    const showBack = isDiscover || /^\/(?:movie|tv)\/[^/]+\/?$/i.test(pathname)

    return (
        <div data-holiday={season?.id} className="relative min-h-screen w-full bg-background text-foreground">
            <MediaDrawerRoot />
            {season && <Weather season={season} />}
            {isDiscover && season && (
                <div className="holiday-detail" aria-hidden="true">
                    <SeasonalDecor season={season} />
                </div>
            )}

            {showBack ? (
                <button
                    type="button"
                    aria-label="Back"
                    onClick={() => {
                        if (window.history.state?.idx > 0) navigate(-1)
                        else navigate("/", { replace: true })
                    }}
                    className="absolute top-4 left-4 z-50 inline-flex size-10 cursor-pointer items-center justify-center rounded-lg bg-transparent text-white transition-colors hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                    <ArrowLeft className="size-6" aria-hidden="true" />
                </button>
            ) : (
                <Header season={season} />
            )}

            <div id="app-root" className={`relative flex min-h-screen flex-col transition-all duration-500 ease-out ${isVisible ? "scale-[0.97] opacity-90" : "opacity-100"}`}>
                {/* background effects */}
                {/* Performance reason: this used to animate-pulse 3 large blurred layers forever on every
                    route, forcing the browser to keep recompositing them while scrolling. They're static now —
                    same look, no continuous main-thread/compositor cost. */}
                <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
                    <div className="absolute top-0 left-0 h-full w-full">
                        <div className="absolute -top-48 -left-48 h-[40vw] w-[40vw] rounded-full bg-primary/60 blur-[128px]" />
                        <div className="absolute -top-32 -left-32 h-[30vw] w-[30vw] rounded-full bg-primary/20 blur-[96px]" />
                        <div className="absolute -top-16 -left-16 h-[20vw] w-[20vw] rounded-full bg-primary/10 blur-3xl" />
                    </div>
                </div>

                <main className="relative z-10 mx-auto w-full flex-1 space-y-6">
                    <Suspense fallback={PAGE_FALLBACK}>
                        <Outlet />
                    </Suspense>
                </main>

                <Footer season={season} />
            </div>

            <StartupOverlay />
            <NavigationProgress />
        </div>
    )
}
