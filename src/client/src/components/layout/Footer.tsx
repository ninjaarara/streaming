import { Link } from "react-router-dom"
import { Separator } from "@/components/ui/separator"
import { toast } from "sonner"
import { Clock, Compass, Film, Info, Settings2, ShieldCheck, Sparkles, Tv } from "lucide-react"
import { Button } from "@/components/ui/button"
import Favicon from "./Favicon"

export default function Footer() {
    return (
        <footer id="footer" className="z-1 mt-12 border-t border-white/10 bg-background py-8 md:py-12">
            <div className="mx-auto w-[min(92vw,1240px)]">
                <div className="mb-8 grid grid-cols-2 gap-8 md:grid-cols-3">
                    {/* Brand */}
                    <div className="col-span-2 md:col-span-1">
                        <Link to="/" className="mb-3 inline-flex items-center gap-2.5 md:mb-4">
                            <Favicon width={36} height={36} />
                            <span className="text-lg font-bold tracking-tight text-foreground md:text-xl">CinePro</span>
                        </Link>
                        <p className="max-w-xs text-xs leading-relaxed text-muted-foreground md:text-sm">
                            Stream movies, series, and anime in HD — fast, clean, and free from intrusive ads.
                        </p>
                    </div>

                    {/* Browse */}
                    <div>
                        <h3 className="mb-3 text-sm font-semibold text-foreground md:mb-4">Browse</h3>
                        <ul className="space-y-2">
                            <li>
                                <Link to="/movies" className="inline-flex items-center gap-2 text-xs text-muted-foreground transition-colors hover:text-foreground md:text-sm">
                                    <Film className="h-4 w-4" /> Movies
                                </Link>
                            </li>
                            <li>
                                <Link to="/shows" className="inline-flex items-center gap-2 text-xs text-muted-foreground transition-colors hover:text-foreground md:text-sm">
                                    <Tv className="h-4 w-4" /> TV Shows
                                </Link>
                            </li>
                            <li>
                                <Link to="/anime" className="inline-flex items-center gap-2 text-xs text-muted-foreground transition-colors hover:text-foreground md:text-sm">
                                    <Sparkles className="h-4 w-4" /> Anime
                                </Link>
                            </li>
                            <li>
                                <Link to="/discover" className="inline-flex items-center gap-2 text-xs text-muted-foreground transition-colors hover:text-foreground md:text-sm">
                                    <Compass className="h-4 w-4" /> Discover
                                </Link>
                            </li>
                        </ul>
                    </div>

                    {/* Account & Legal */}
                    <div>
                        <h3 className="mb-3 text-sm font-semibold text-foreground md:mb-4">Account &amp; Info</h3>
                        <ul className="space-y-2">
                            <li>
                                <Link to="/settings" className="inline-flex items-center gap-2 text-xs text-muted-foreground transition-colors hover:text-foreground md:text-sm">
                                    <Settings2 className="h-4 w-4" /> Settings
                                </Link>
                            </li>
                            <li>
                                <Link to="/settings?tab=history" className="inline-flex items-center gap-2 text-xs text-muted-foreground transition-colors hover:text-foreground md:text-sm">
                                    <Clock className="h-4 w-4" /> Watch History
                                </Link>
                            </li>
                            <li>
                                <Link to="/disclaimer" className="inline-flex items-center gap-2 text-xs text-muted-foreground transition-colors hover:text-foreground md:text-sm">
                                    <Info className="h-4 w-4" /> Disclaimer
                                </Link>
                            </li>
                        </ul>
                    </div>
                </div>

                <Separator className="mb-6 bg-white/10" />

                <div className="flex flex-col items-center justify-between gap-4 md:flex-row">
                    <p className="text-center text-xs text-muted-foreground md:text-left md:text-sm">
                        © {new Date().getFullYear()} CinePro. All rights reserved.
                    </p>

                    <Button
                        onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
                            e.preventDefault()
                            toast.success("CinePro stores only essential playback preferences and watch history locally in your browser. No tracking or third-party ad cookies are used.")
                        }}
                        variant="outline"
                        size="sm"
                        className="border-white/15 bg-white/4 text-xs text-muted-foreground hover:bg-white/10 hover:text-foreground"
                    >
                        <ShieldCheck className="mr-1.5 h-4 w-4" />
                        Privacy &amp; Cookies
                    </Button>
                </div>
            </div>
        </footer>
    )
}
