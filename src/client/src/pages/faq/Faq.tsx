import { Link } from "react-router-dom"
import { ChevronDown, HelpCircle, Home } from "lucide-react"
import { Button } from "@/components/ui/button"

const FAQ_ITEMS = [
    {
        q: "What is SuraWeb?",
        a: "SuraWeb is a modern web streaming platform designed for discovering and watching movies, TV series, and anime in HD directly in your browser without intrusive pop-ups or ad clutter.",
    },
    {
        q: "Is SuraWeb free to use?",
        a: "Yes. You can browse the catalog, view ratings and trailers, track your watch history, and stream available titles completely free with no account registration required.",
    },
    {
        q: "How do I change audio language, dubbing, or video quality?",
        a: "While watching a video, click the Settings (gear) icon in the bottom-right corner of the player. From there you can switch between available streaming sources, original/dubbed audio tracks, playback speed, and video resolution.",
    },
    {
        q: "How do I enable or synchronize subtitles?",
        a: "Open the Settings (gear) menu in the player and select the Subtitles tab. You can choose from available Indonesian, English, and international subtitles. If a subtitle appears slightly early or late, use the -0.5s / +0.5s Sync buttons right inside the Subtitles tab to adjust timing instantly.",
    },
    {
        q: "How do I switch seasons or episodes while watching a series?",
        a: "For TV shows and anime, click the episode selector button (e.g. S1 · E1) or use the Previous / Next Episode buttons directly in the bottom-right player controls. It works seamlessly in both normal and fullscreen modes.",
    },
    {
        q: "Where is my Continue Watching history stored?",
        a: "Your watch history, playback progress, and appearance preferences are saved locally in your browser storage. You can view, remove individual titles, or clear your entire history anytime in Settings -> Watch History.",
    },
    {
        q: "Why does a stream sometimes take a few seconds to start?",
        a: "SuraWeb automatically checks multiple streaming providers and selects the best available original-audio stream for your title. If one source is slow or unavailable, you can switch to another source inside the player's Source tab.",
    },
] as const

export default function FaqPage() {
    return (
        <section className="mx-auto mt-24 mb-16 max-w-3xl px-4 sm:px-6">
            <header className="mb-8 border-b border-white/10 pb-6">
                <div className="mb-3 inline-flex size-11 items-center justify-center rounded-2xl border border-white/10 bg-white/6 text-primary">
                    <HelpCircle className="size-5" />
                </div>
                <h1 className="text-3xl font-bold tracking-tight text-foreground">Frequently Asked Questions</h1>
                <p className="mt-1.5 text-sm text-muted-foreground">Everything you need to know about watching movies, series, and anime on SuraWeb.</p>
            </header>

            <div className="space-y-3">
                {FAQ_ITEMS.map((item, idx) => (
                    <details
                        key={item.q}
                        open={idx === 0}
                        className="group rounded-2xl border border-white/10 bg-card/60 px-5 py-4 backdrop-blur-sm transition-colors open:border-white/20 open:bg-card/80"
                    >
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-foreground sm:text-base [&::-webkit-details-marker]:hidden">
                            <span>{item.q}</span>
                            <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
                        </summary>
                        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
                    </details>
                ))}
            </div>

            <div className="mt-10 flex justify-center">
                <Button asChild variant="outline" className="border-white/15 bg-white/5 hover:bg-white/10">
                    <Link to="/">
                        <Home className="mr-2 size-4" />
                        Back to Home
                    </Link>
                </Button>
            </div>
        </section>
    )
}
