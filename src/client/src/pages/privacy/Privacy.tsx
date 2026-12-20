import { Link } from "react-router-dom"
import { Home, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function PrivacyPage() {
    return (
        <section className="mx-auto mt-24 mb-16 max-w-3xl px-4 sm:px-6">
            <header className="mb-8 border-b border-white/10 pb-6">
                <div className="mb-3 inline-flex size-11 items-center justify-center rounded-2xl border border-white/10 bg-white/6 text-primary">
                    <ShieldCheck className="size-5" />
                </div>
                <h1 className="text-3xl font-bold tracking-tight text-foreground">Privacy Policy</h1>
                <p className="mt-1.5 text-sm text-muted-foreground">How SuraWeb handles your privacy, local browser data, and essential security cookies.</p>
            </header>

            <div className="space-y-6 text-sm leading-relaxed text-muted-foreground">
                <div className="rounded-2xl border border-white/10 bg-card/60 p-6">
                    <h2 className="mb-2 text-base font-semibold text-foreground">1. No Account &amp; No Tracking</h2>
                    <p>
                        SuraWeb does not require user registration and does not collect personally identifiable information such as your name, email address, or phone number. We do not embed third-party advertising trackers or cross-site analytics pixels.
                    </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-card/60 p-6">
                    <h2 className="mb-2 text-base font-semibold text-foreground">2. Local Browser Storage</h2>
                    <p>
                        Your watch history, playback resume positions, theme mode, accent color, language, and region preferences are stored exclusively in your browser&apos;s <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-foreground">localStorage</code>. This data never leaves your device and can be cleared anytime from{" "}
                        <Link to="/settings" className="text-primary underline-offset-4 hover:underline">
                            Settings
                        </Link>
                        .
                    </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-card/60 p-6">
                    <h2 className="mb-2 text-base font-semibold text-foreground">3. Essential Security Cookie</h2>
                    <p>
                        SuraWeb uses a single strictly necessary, <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-foreground">HttpOnly</code> session cookie solely to protect streaming endpoints from automated abuse and unauthorized cross-site requests. It contains no personal data and expires automatically.
                    </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-card/60 p-6">
                    <h2 className="mb-2 text-base font-semibold text-foreground">4. External Metadata &amp; Media</h2>
                    <p>
                        Movie artwork, trailers, and external ratings are fetched from third-party metadata services. Standard technical request headers (such as IP address and browser user agent) may be processed by those providers when delivering images or video segments.
                    </p>
                </div>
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
