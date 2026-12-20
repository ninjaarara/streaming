import { useState } from "react"
import { ChevronDown } from "lucide-react"

type Guidance = { excerpt: string; url: string }

export function ParentalGuidance({ type, id }: { type: "movie" | "tv"; id: number }) {
    const [guidance, setGuidance] = useState<Guidance | null>(null)
    const [status, setStatus] = useState<"idle" | "loading" | "ready" | "unavailable">("idle")

    async function load() {
        setStatus("loading")
        try {
            const response = await fetch(`/api/parental-guidance/${type}/${id}`, { cache: "no-store" })
            if (!response.ok) throw new Error("Unavailable")
            const data = await response.json() as { guidance: Guidance | null }
            setGuidance(data.guidance)
            setStatus(data.guidance ? "ready" : "unavailable")
        } catch {
            setStatus("unavailable")
        }
    }

    return (
        <details className="parental-guidance" onToggle={(event) => { if (event.currentTarget.open && status === "idle") void load() }}>
            <summary>Parental Guidance <ChevronDown aria-hidden="true" /></summary>
            <div className="parental-guidance-panel">
                <h2>Parents need to know</h2>
                {status === "loading" && <p>Loading guidance…</p>}
                {status === "unavailable" && <p>Guidance is unavailable for this title.</p>}
                {guidance && <><p>{guidance.excerpt}</p><a href={guidance.url} target="_blank" rel="noopener noreferrer">Read the full guide on Common Sense Media ↗</a></>}
            </div>
        </details>
    )
}
