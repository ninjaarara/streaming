import { useParams, useSearchParams, useNavigate } from "react-router-dom"
import { MediaWatchProvider } from "./providers/MediaWatchProvider"
import { useMediaWatch } from "./hooks/useMediaWatch"
import { MediaPlayer } from "./MediaPlayer"
import { ErrorState } from "./ErrorState"
import type { MediaType } from "./types/media.types"
import { Button } from "@/components/ui/button"
import { ChevronLeft } from "lucide-react"
import { useTranslation } from "react-i18next"
import { useState } from "react"

function MediaWatchPageContent({ type, onRetry }: { type: MediaType; onRetry: () => void }) {
    const { id } = useParams<{ id: string }>()
    const [searchParams] = useSearchParams()
    const navigate = useNavigate()

    const season = searchParams.get("s") ? parseInt(searchParams.get("s")!) : type === "tv" ? 1 : undefined

    const episode = searchParams.get("e") ? parseInt(searchParams.get("e")!) : type === "tv" ? 1 : undefined

    const media = useMediaWatch(id ?? "", type, season, episode)

    const { t } = useTranslation("player")
    const goBack = () => {
        if (window.history.state?.idx > 0) navigate(-1)
        else navigate(id ? `/${type}/${encodeURIComponent(id)}` : "/", { replace: true })
    }

    return (
        <div className="relative min-h-screen bg-black text-foreground">
            <div className="absolute top-4 left-4 z-50">
                <Button variant="ghost" className="border border-border" onClick={goBack}>
                    <ChevronLeft className="h-6 w-6" /> {t("states.goBack")}
                </Button>
            </div>

            <div className="h-full w-full bg-black">
                {media.error || media.unavailable ? (
                    <ErrorState error={media.error} onRetry={onRetry} />
                ) : <MediaPlayer />}
            </div>
        </div>
    )
}

export default function MediaWatchPage({ type }: { type: MediaType }) {
    const [attempt, setAttempt] = useState(0)
    return (
        <MediaWatchProvider key={attempt}>
            <MediaWatchPageContent type={type} onRetry={() => setAttempt(value => value + 1)} />
        </MediaWatchProvider>
    )
}
