import { Spinner } from "@/components/ui/spinner"
import React from "react"
import { useTranslation } from "react-i18next"

export function LoadingState({ message }: { message?: string | React.ReactNode }) {
    const { t } = useTranslation("player")
    const displayMessage = message || t("states.loading")

    return (
        <div className="flex h-screen min-h-100 w-full flex-col items-center justify-center gap-4 rounded-xl bg-background/80 px-6 text-center backdrop-blur-sm">
            <Spinner className="h-10 w-10 text-primary sm:h-12 sm:w-12" />
            <div className="max-w-xs animate-pulse text-center text-muted-foreground sm:max-w-md">{displayMessage}</div>
        </div>
    )
}
