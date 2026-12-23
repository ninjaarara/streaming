import { lazy, useEffect } from "react"
import { Toaster } from "@/components/ui/sonner"
import { Route, Routes } from "react-router-dom"
import { useIsMobile } from "@/hooks/use-mobile.ts"
import Lenis from "lenis"
import { preloadRoute } from "@/lib/route-preload"

import HomePage from "@/pages/home/Home"

// Deployments rename hashed chunks, so a page kept open across a deploy asks for
// chunks that no longer exist ("Failed to fetch dynamically imported module").
// Clear stale caches and reload once — the user just sees the new version appear.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyRetry<T extends React.ComponentType<any>>(importer: () => Promise<{ default: T }>) {
    return lazy(() =>
        importer().catch((error) => {
            const w = window as typeof window & { __chunkRetry?: boolean }
            if (!w.__chunkRetry) {
                w.__chunkRetry = true
                if ("caches" in window) void caches.keys().then(keys => keys.forEach(key => void caches.delete(key)))
                void navigator.serviceWorker?.getRegistrations?.().then(regs => regs.forEach(r => void r.unregister()))
                window.location.reload()
            }
            throw error
        }),
    )
}

const MoviesPage = lazyRetry(() => import("@/pages/movies/Movies"))
const ShowsPage = lazyRetry(() => import("@/pages/shows/Shows"))
const AnimePage = lazyRetry(() => import("@/pages/anime/Anime"))
const DiscoverPage = lazyRetry(() => import("@/pages/discover/Discover"))

const WatchMoviePage = lazyRetry(() => import("@/pages/watch/movie/WatchMoviePage.tsx"))
const WatchTvPage = lazyRetry(() => import("@/pages/watch/tv/WatchTvPage.tsx"))
const NotFound = lazyRetry(() => import("@/pages/404/NotFound"))
const Settings = lazyRetry(() => import("@/pages/settings/Settings"))
const Disclaimer = lazyRetry(() => import("@/pages/disclaimer/Disclaimer"))
const FaqPage = lazyRetry(() => import("@/pages/faq/Faq"))
const LegalPage = lazyRetry(() => import("@/pages/legal/Legal"))
const PrivacyPage = lazyRetry(() => import("@/pages/privacy/Privacy"))
const MediaDetailsPage = lazyRetry(() => import("@/features/media-drawer/MediaDrawer").then(({ MediaDetailsPage }) => ({ default: MediaDetailsPage })))

import AppLayout from "@/app/AppLayout.tsx"
import BlankLayout from "@/app/BlankLayout"
import { registerPreloader } from "@/lib/route-preload"

registerPreloader("/movies", () => import("@/pages/movies/Movies"))
registerPreloader("/shows", () => import("@/pages/shows/Shows"))
registerPreloader("/anime", () => import("@/pages/anime/Anime"))
registerPreloader("/discover", () => import("@/pages/discover/Discover"))
registerPreloader("/settings", () => import("@/pages/settings/Settings"))

export default function App() {
    const isMobile = useIsMobile()

    // Discourage casual "view source"/inspect attempts: block context menu and
    // devtools shortcuts. Determined users can bypass this — it is deterrent only.
    useEffect(() => {
        const onContextMenu = (e: MouseEvent) => e.preventDefault()
        const onKeyDown = (e: KeyboardEvent) => {
            const key = e.key.toLowerCase()
            const target = e.target as HTMLElement | null
            const typing = !!target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
            if (key === "f12" || (!typing && ((e.ctrlKey && e.shiftKey && ["i", "j", "c"].includes(key)) || (e.ctrlKey && key === "u")))) {
                e.preventDefault()
            }
        }
        document.addEventListener("contextmenu", onContextMenu)
        document.addEventListener("keydown", onKeyDown)
        return () => {
            document.removeEventListener("contextmenu", onContextMenu)
            document.removeEventListener("keydown", onKeyDown)
        }
    }, [])

    // Preload all nav-route chunks when the browser is idle so page transitions
    // never wait on a network round-trip, even on first hover-free navigation.
    useEffect(() => {
        const idle = "requestIdleCallback" in window ? window.requestIdleCallback : (cb: () => void) => setTimeout(cb, 1500)
        const handle = idle(() => {
            for (const path of ["/movies", "/shows", "/anime", "/discover", "/settings"]) preloadRoute(path)
        })
        return () => "cancelIdleCallback" in window && handle !== undefined ? window.cancelIdleCallback(handle as number) : undefined
    }, [])

    useEffect(() => {
        if (!isMobile) {
            const lenis = new Lenis({
                autoRaf: true,
                prevent: (node) => node.classList.contains("lenis-disabled"),
            })

            return () => lenis.destroy()
        }
    }, [isMobile])

    return (
        <>
            {/* Performance reason: the Suspense boundary used to wrap the whole <Routes>
                tree, so React held back AppLayout (header, branding, background) from
                painting at all until the lazy page chunk for the matched route had loaded.
                Each layout now owns its own Suspense around just its <Outlet/>, so the
                shell paints immediately and only the page content shows a fallback. */}
            <Routes>
                {/* MAIN APP */}
                <Route element={<AppLayout />}>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/movie/:id" element={<MediaDetailsPage type="movie" />} />
                    <Route path="/tv/:id" element={<MediaDetailsPage type="tv" />} />
                    <Route path="/movies" element={<MoviesPage />} />
                    <Route path="/shows" element={<ShowsPage />} />
                    <Route path="/anime" element={<AnimePage />} />
                    <Route path="/discover" element={<DiscoverPage />} />
                    <Route path="/settings" element={<Settings />} />
                    <Route path="/disclaimer" element={<Disclaimer />} />
                    <Route path="/faq" element={<FaqPage />} />
                    <Route path="/legal" element={<LegalPage />} />
                    <Route path="/privacy" element={<PrivacyPage />} />
                    <Route path="*" element={<NotFound />} />
                </Route>

                <Route element={<BlankLayout />}>
                    <Route path="/watch/movie/:id" element={<WatchMoviePage />} />
                    <Route path="/watch/tv/:id" element={<WatchTvPage />} />
                </Route>
            </Routes>

            <Toaster />
        </>
    )
}
