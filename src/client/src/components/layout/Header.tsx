import { Crown } from "./Crown"
import type { SeasonalPickConfig } from "@/lib/seasonal-picks"
import { lazy, Suspense, useEffect, useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { useElementSize } from "@/hooks/use-element-size"
import { LucideSearch, Settings2 } from "lucide-react"
import { Link, useLocation } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { useAppSettings } from "@/hooks/use-appsettings.ts"
import { GlassFilter } from "@/components/ui/glass-filter"
import { SeasonalDecor } from "./SeasonalDecor"
import Favicon from "./Favicon"

const SearchDialog = lazy(() => import("./SearchDialog").then(module => ({ default: module.SearchDialog })))

const NAV_LINKS = [
    { to: "/", labelKey: "common:home" },
    { to: "/movies", labelKey: "common:movie.plural" },
    { to: "/shows", labelKey: "common:tvShow.plural" },
    { to: "/anime", labelKey: "common:anime" },
    { to: "/discover", labelKey: "common:discover" },
] as const

const iconButtonClass = "text-white/70 hover:bg-white/10 hover:text-white"

export default function Header({ season }: { season: SeasonalPickConfig | null }) {
    const { t } = useTranslation(["header", "common", "settings"])
    const { setShowSearch, showSearch } = useAppSettings()
    const location = useLocation()
    // keyboard shortcut
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const nav = navigator as Navigator & { userAgentData?: { platform: string } }

            const platform = nav.userAgentData?.platform ?? navigator.userAgent ?? ""
            const isMac = platform.toLowerCase().includes("mac")

            const modKey = isMac ? e.metaKey : e.ctrlKey

            if (modKey && e.key.toLowerCase() === "f") {
                e.preventDefault()
                setShowSearch(!showSearch)
            }
        }

        window.addEventListener("keydown", handleKeyDown)
        return () => window.removeEventListener("keydown", handleKeyDown)
    }, [showSearch, setShowSearch])

    // Keep the dialog mounted after first use to preserve the last search.
    const [loadedSearch, setLoadedSearch] = useState(false)
    const needsSearch = showSearch || /[?&](q|type)=/.test(location.search)
    useEffect(() => {
        if (needsSearch) setLoadedSearch(true)
    }, [needsSearch])

    const [glassRef, { width: glassWidth, height: glassHeight }] = useElementSize<HTMLDivElement>()
    const filterId = `header-glass-${useId().replace(/:/g, "")}`
    const hasGlassSize = glassWidth > 0 && glassHeight > 0

    return (
        <>
            <header className="fixed top-0 left-0 z-19 flex w-full justify-center py-4">
                <div
                    ref={glassRef}
                    data-season={season?.id}
                    className="relative inline-flex items-center gap-1 overflow-hidden rounded-full bg-black/20 px-1.5 py-1.5 shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.1),0_4px_16px_rgba(0,0,0,0.1),0_8px_24px_rgba(0,0,0,0.08)] transition-opacity duration-[260ms] ease-out"
                    style={hasGlassSize ? { backdropFilter: `url(#${filterId}) saturate(1)` } : undefined}
                >
                    {season && <><Crown season={season} /><SeasonalDecor season={season} /></>}
                    {/* Logo */}
                    <Link to="/" className="mr-1 flex items-center px-1.5" aria-label="SuraWeb Home">
                        <Favicon className="h-9 w-9 transition-transform duration-200 hover:scale-105" />
                    </Link>

                    {/* Nav links (hidden below sm to avoid overflowing the pill on narrow screens) */}
                    <div className="hidden items-center sm:flex">
                        {NAV_LINKS.map((link) => {
                            const active = location.pathname === link.to
                            return (
                                <Link key={link.to} to={link.to} className="relative px-4 py-2">
                                    <span className={`relative z-10 text-sm font-medium transition-colors ${active ? "text-white" : "text-white/70 hover:text-white"}`}>{t(link.labelKey)}</span>
                                    <div className={`absolute inset-0 rounded-full bg-white/15 transition-opacity ${active ? "opacity-100" : "opacity-0"}`} />
                                </Link>
                            )
                        })}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1 px-1">
                        <Button variant="ghost" size="icon" className={iconButtonClass} onClick={() => setShowSearch(!showSearch)} aria-label={t("header:searchPlaceholder")}>
                            <LucideSearch className="size-5" />
                        </Button>

                        <Button asChild variant="ghost" size="icon" className={iconButtonClass}>
                            <Link to="/settings" aria-label={t("settings:title")}>
                                <Settings2 className="size-5" />
                            </Link>
                        </Button>
                    </div>
                </div>

                {hasGlassSize && <GlassFilter id={filterId} width={glassWidth} height={glassHeight} radius={glassHeight / 2} />}
            </header>

            {(needsSearch || loadedSearch) && <Suspense fallback={null}><SearchDialog /></Suspense>}
        </>
    )
}
