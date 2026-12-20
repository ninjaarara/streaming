import { Link } from "react-router-dom"
import { Home, Scale } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function LegalPage() {
    return (
        <section className="mx-auto mt-24 mb-16 max-w-3xl px-4 sm:px-6">
            <header className="mb-8 border-b border-white/10 pb-6">
                <div className="mb-3 inline-flex size-11 items-center justify-center rounded-2xl border border-white/10 bg-white/6 text-primary">
                    <Scale className="size-5" />
                </div>
                <h1 className="text-3xl font-bold tracking-tight text-foreground">Legal Notice &amp; DMCA</h1>
                <p className="mt-1.5 text-sm text-muted-foreground">Important legal information regarding media indexing, third-party sources, and copyright compliance on SuraWeb.</p>
            </header>

            <div className="space-y-6 text-sm leading-relaxed text-muted-foreground">
                <div className="rounded-2xl border border-white/10 bg-card/60 p-6">
                    <h2 className="mb-2 text-base font-semibold text-foreground">1. No Hosted Media</h2>
                    <p>
                        SuraWeb does not host, store, upload, or distribute any video, audio, or subtitle files on its own servers. All playable streams and media references are dynamically indexed from independent third-party providers across the internet.
                    </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-card/60 p-6">
                    <h2 className="mb-2 text-base font-semibold text-foreground">2. Copyright &amp; Intellectual Property</h2>
                    <p>
                        All movie posters, backdrops, logos, titles, and metadata remain the property of their respective copyright holders. Because SuraWeb has no control over third-party hosting providers, any copyright removal requests should be directed to the originating third-party host responsible for storing the file.
                    </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-card/60 p-6">
                    <h2 className="mb-2 text-base font-semibold text-foreground">3. Terms of Use</h2>
                    <p>
                        By accessing SuraWeb, you acknowledge that you are solely responsible for ensuring that your use of the platform complies with all applicable local laws and regulations. Automated scraping, abuse of API endpoints, or unauthorized redistribution of streams is strictly prohibited.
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
