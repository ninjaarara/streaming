import React, { Suspense, lazy } from "react"
import { useMediaDrawer } from "@/features/media-drawer/hooks/useMediaDrawer"

// Performance reason: MediaDrawer pulls in the vaul drawer plus cast/episodes/
// recommendations/trailer UI, none of which is needed until a card is opened. Loading it
// lazily keeps that weight out of the bundle every other route pays for.

// Deployments rename hashed chunks, so a page kept open across a deploy asks for
// chunks that no longer exist ("Failed to fetch dynamically imported module").
// Clear stale caches and reload once — the user just sees the new version appear.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyRetry<T extends React.ComponentType<any>>(importer: () => Promise<{ default: T }>) {
    return lazy(() =>
        importer().catch((error) => {
            const w = window as typeof window & { __chunkRetry?: boolean }
            if (!w.__chunkRetry) {
                w.__chunkRetry = true
                if ("caches" in window) void caches.keys().then(keys => keys.forEach(key => void caches.delete(key)))
                void navigator.serviceWorker?.getRegistrations?.().then(regs => regs.forEach(r => void r.unregister()))
                window.location.reload()
            }
            throw error
        }),
    )
}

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
