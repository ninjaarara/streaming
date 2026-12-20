import React, { Suspense, lazy } from "react"
import { useMediaDrawer } from "@/components/media/drawer/hooks/useMediaDrawer"

// Performance reason: MediaDrawer pulls in the vaul drawer plus cast/episodes/
// recommendations/trailer UI, none of which is needed until a card is opened. Loading it
// lazily keeps that weight out of the bundle every other route pays for.
const MediaDrawer = lazy(() => import("@/components/media/drawer/MediaDrawer").then((m) => ({ default: m.MediaDrawer })))

export const MediaDrawerRoot: React.FC = () => {
    const { legacyMedia } = useMediaDrawer()
    if (!legacyMedia) return null

    return (
        <Suspense fallback={null}>
            <MediaDrawer key={`${legacyMedia.type}-${legacyMedia.id}`} payload={legacyMedia} />
        </Suspense>
    )
}
