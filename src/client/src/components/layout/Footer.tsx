import { useEffect, useRef, useState } from "react"
import { SeasonalDecor } from "./SeasonalDecor"
import type { SeasonalPickConfig } from "@/lib/seasonal-picks"
import { Link } from "react-router-dom"
import Favicon from "./Favicon"

const EXPLORE_LINKS = [
    { to: "/", label: "Home" },
    { to: "/movies", label: "Movies" },
    { to: "/shows", label: "TV Shows" },
    { to: "/anime", label: "Anime" },
    { to: "/discover", label: "Discover" },
] as const

const ACCOUNT_LINKS = [
    { to: "/settings", label: "General Settings" },
    { to: "/settings?tab=appearance", label: "Appearance" },
    { to: "/settings?tab=playback", label: "Playback" },
    { to: "/settings?tab=history", label: "Watch History" },
] as const

const RESOURCE_LINKS = [
    { to: "/faq", label: "FAQ" },
    { to: "/legal", label: "Legal & DMCA" },
    { to: "/privacy", label: "Privacy Policy" },
    { to: "/disclaimer", label: "Disclaimer" },
] as const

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
                                <span className="text-[10px] font-semibold tracking-[0.2em] text-white/40 uppercase">Cinema Streaming</span>
                            </div>
                        </Link>

                        <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/55">
                            Watch movies, TV series, and anime in crisp HD with original audio, synchronized subtitles, and zero intrusive ads.
                        </p>

                        <div className="mt-5 flex flex-wrap items-center gap-2 text-[11px] font-medium text-white/60">
                            <span className="rounded-full border border-white/10 bg-white/4 px-2.5 py-1">HD &amp; Adaptive HLS</span>
                            <span className="rounded-full border border-white/10 bg-white/4 px-2.5 py-1">Multi-Audio</span>
                            <span className="rounded-full border border-white/10 bg-white/4 px-2.5 py-1">Sub Indo &amp; EN</span>
                        </div>
                    </div>

                    {/* Explore */}
                    <div className="lg:col-span-2">
                        <h3 className="mb-4 text-[11px] font-semibold tracking-[0.14em] text-white/40 uppercase">Explore</h3>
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
                        <h3 className="mb-4 text-[11px] font-semibold tracking-[0.14em] text-white/40 uppercase">Preferences</h3>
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
                        <h3 className="mb-4 text-[11px] font-semibold tracking-[0.14em] text-white/40 uppercase">Support &amp; Legal</h3>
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
                    <p>© {new Date().getFullYear()} SuraWeb. All rights reserved.</p>
                    <p className="text-center md:text-right">
                        SuraWeb does not host any media files on its servers. All streams are indexed from third-party providers.
                    </p>
                </div>
            </div>
        </footer>
    )
}
