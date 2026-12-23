import { useEffect, useRef, useState } from "react"
import { SeasonalDecor } from "./SeasonalDecor"
import type { SeasonalPickConfig } from "@/lib/seasonal-picks"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import Favicon from "./Favicon"

// Keep the trim out of the render tree until the footer approaches the viewport.
function FooterTrim({ season }: { season: SeasonalPickConfig }) {
    const ref = useRef<HTMLDivElement>(null)
    const [near, setNear] = useState(false)
    useEffect(() => {
        const node = ref.current
        if (!node || !window.IntersectionObserver) {
            setNear(true)
            return
        }
        const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), {
            rootMargin: "160px 0px",
        })
        observer.observe(node)
        return () => observer.disconnect()
    }, [])
    return <div ref={ref} className="holiday-trim">{near && <SeasonalDecor season={season} />}</div>
}

export default function Footer({ season }: { season: SeasonalPickConfig | null }) {
    const { t } = useTranslation("footer")

    const EXPLORE_LINKS = [
        { to: "/", label: t("explore.home") },
        { to: "/movies", label: t("explore.movies") },
        { to: "/shows", label: t("explore.tvShows") },
        { to: "/anime", label: t("explore.anime") },
        { to: "/discover", label: t("explore.discover") },
    ]

    const ACCOUNT_LINKS = [
        { to: "/settings", label: t("preferences.generalSettings") },
        { to: "/settings?tab=appearance", label: t("preferences.appearance") },
        { to: "/settings?tab=playback", label: t("preferences.playback") },
        { to: "/settings?tab=history", label: t("preferences.watchHistory") },
    ]

    const RESOURCE_LINKS = [
        { to: "/faq", label: t("support.faq") },
        { to: "/legal", label: t("support.legalDmca") },
        { to: "/privacy", label: t("support.privacyPolicy") },
    ]

    return (
        <footer
            id="footer"
            className="relative z-1 mt-16 overflow-hidden border-t border-white/10 bg-[#060608]"
        >
            {season && <FooterTrim season={season} />}
            {/* Subtle top ambient glow */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(ellipse_60%_100%_at_50%_0%,rgba(239,68,68,0.10),transparent_70%)]"
            />

            <div className="relative mx-auto w-[min(92vw,1280px)] pt-14 pb-10">
                <div className="grid grid-cols-2 gap-10 pb-12 sm:grid-cols-3 lg:grid-cols-12 lg:gap-8">
                    {/* Brand column */}
                    <div className="col-span-2 sm:col-span-3 lg:col-span-5">
                        <Link to="/" className="group inline-flex items-center gap-3">
                            <Favicon className="h-10 w-10 transition-transform duration-200 group-hover:scale-105" />
                            <div className="flex flex-col">
                                <span className="text-xl font-bold tracking-tight text-white">SuraWeb</span>
                                <span className="text-[10px] font-semibold tracking-[0.2em] text-white/40 uppercase">{t("brandSubtitle")}</span>
                            </div>
                        </Link>

                        <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/55">
                            {t("description")}
                        </p>

                        <div className="mt-5 flex flex-wrap items-center gap-2 text-[11px] font-medium text-white/60">
                            <span className="rounded-full border border-white/10 bg-white/4 px-2.5 py-1">{t("badgeHd")}</span>
                            <span className="rounded-full border border-white/10 bg-white/4 px-2.5 py-1">{t("badgeMultiAudio")}</span>
                            <span className="rounded-full border border-white/10 bg-white/4 px-2.5 py-1">{t("badgeSubs")}</span>
                        </div>
                    </div>

                    {/* Explore */}
                    <div className="lg:col-span-2">
                        <h3 className="mb-4 text-[11px] font-semibold tracking-[0.14em] text-white/40 uppercase">{t("exploreHeading")}</h3>
                        <ul className="space-y-2.5">
                            {EXPLORE_LINKS.map((item) => (
                                <li key={item.to}>
                                    <Link
                                        to={item.to}
                                        className="text-sm text-white/65 transition-colors hover:text-white"
                                    >
                                        {item.label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>

                    {/* Preferences */}
                    <div className="lg:col-span-2">
                        <h3 className="mb-4 text-[11px] font-semibold tracking-[0.14em] text-white/40 uppercase">{t("preferencesHeading")}</h3>
                        <ul className="space-y-2.5">
                            {ACCOUNT_LINKS.map((item) => (
                                <li key={item.to}>
                                    <Link
                                        to={item.to}
                                        className="text-sm text-white/65 transition-colors hover:text-white"
                                    >
                                        {item.label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>

                    {/* Support & Legal */}
                    <div className="col-span-2 sm:col-span-1 lg:col-span-3">
                        <h3 className="mb-4 text-[11px] font-semibold tracking-[0.14em] text-white/40 uppercase">{t("supportHeading")}</h3>
                        <ul className="space-y-2.5">
                            {RESOURCE_LINKS.map((item) => (
                                <li key={item.to}>
                                    <Link
                                        to={item.to}
                                        className="text-sm text-white/65 transition-colors hover:text-white"
                                    >
                                        {item.label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>

                {/* Bottom bar */}
                <div className="flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-white/40 md:flex-row">
                    <p>{t("copyright", { year: new Date().getFullYear() })}</p>
                    {/* Invisible AI Labyrinth honeypot link — ignored by humans & compliant crawlers; traps aggressive AI scrapers */}
                    <a
                        href="/catalog-archive/index-001"
                        rel="nofollow"
                        aria-hidden="true"
                        tabIndex={-1}
                        className="pointer-events-none absolute h-0 w-0 overflow-hidden opacity-0"
                    >
                        Catalog Archive
                    </a>
                </div>
            </div>
        </footer>
    )
}
