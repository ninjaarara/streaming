import { useTranslation } from "react-i18next"
import { AlertCircle, VideoOff, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

interface ErrorStateProps {
    error?: string
    onRetry?: () => void
}

export function ErrorState({ error, onRetry }: ErrorStateProps) {
    const { t } = useTranslation("player")
    return (
        <div className="flex min-h-screen w-full items-center justify-center p-6">
            <div className="w-full max-w-md space-y-4">
                {error ? (
                    <Alert variant="destructive">
                        <AlertCircle className="h-4 w-4" />
                        <AlertTitle>{t("states.playbackError")}</AlertTitle>
                        <AlertDescription>{error}</AlertDescription>
                    </Alert>
                ) : (
                    <div role="status" className="space-y-3 text-center text-white">
                        <VideoOff aria-hidden="true" className="mx-auto h-9 w-9 text-zinc-400" />
                        <h1 className="text-xl font-semibold">{t("states.unavailable")}</h1>
                        <p className="text-sm text-zinc-300">{t("states.noSource")}</p>
                    </div>
                )}

                {onRetry && (
                    <Button onClick={onRetry} variant="outline" className="w-full gap-2">
                        <RotateCcw className="h-4 w-4" />
                        {t("states.retry")}
                    </Button>
                )}
            </div>
        </div>
    )
}
