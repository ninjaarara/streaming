import React, { Suspense } from "react"
import { useMediaDrawer } from "@/features/media-drawer/hooks/useMediaDrawer"
import { lazyRetry } from "@/lib/chunk-recovery"

// Performance reason: MediaDrawer pulls in the vaul drawer plus cast/episodes/
// recommendations/trailer UI, none of which is needed until a card is opened. Loading it
// lazily keeps that weight out of the bundle every other route pays for.

const MediaDrawer = lazyRetry(() => import("@/features/media-drawer/MediaDrawer").then((m) => ({ default: m.MediaDrawer })))

export const MediaDrawerRoot: React.FC = () => {
    const { legacyMedia } = useMediaDrawer()
    if (!legacyMedia) return null

    return (
        <Suspense fallback={null}>
            <MediaDrawer key={`${legacyMedia.type}-${legacyMedia.id}`} payload={legacyMedia} />
        </Suspense>
    )
}
