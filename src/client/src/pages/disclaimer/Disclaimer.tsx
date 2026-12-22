import { Button } from "@/components/ui/button.tsx"
import { LucideHome, ShieldAlert } from "lucide-react"
import { Link } from "react-router-dom"

export default function Disclaimer() {
    return (
        <section className="mx-auto mt-28 mb-16 flex max-w-2xl flex-col items-center px-4 text-center sm:px-6">
            <div className="mb-4 flex size-12 items-center justify-center rounded-2xl border border-white/10 bg-white/6 text-primary">
                <ShieldAlert className="size-6" />
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Disclaimer</h1>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
                SuraWeb is an entertainment platform intended for personal use only. All content availability, quality, and availability windows may vary and are provided on an as-is basis without warranty of any kind. Users are solely responsible for ensuring that their use of the platform complies with all applicable laws and regulations in their region.
            </p>
            <Button asChild className="mt-8">
                <Link to="/">
                    <LucideHome className="mr-2 size-4" />
                    Back to Home
                </Link>
            </Button>
        </section>
    )
}
