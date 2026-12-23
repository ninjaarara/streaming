import { lazy } from "react"

/**
 * Deployments rename hashed chunk files, so a page kept open across a deploy
 * (or served by an old service worker) asks for chunks that no longer exist.
 * Vite surfaces that as "Failed to fetch dynamically imported module" and the
 * route crashes into the generic React Router error screen.
 *
 * This wrapper clears the stale caches and reloads the page once, pulling the
 * freshly deployed app shell — the user just sees the new version appear.
 */
declare global {
    interface Window {
        __chunkRetry?: boolean
    }
}

export function lazyRetry<T extends { default: React.ComponentType<unknown> }>(importer: () => Promise<T>) {
    return lazy(() =>
        importer().catch((error) => {
            if (!window.__chunkRetry) {
                window.__chunkRetry = true
                if ("caches" in window) {
                    void caches.keys().then((keys) => keys.forEach((key) => void caches.delete(key)))
                }
                void navigator.serviceWorker?.getRegistrations?.().then((registrations) =>
                    registrations.forEach((registration) => void registration.unregister()),
                )
                window.location.reload()
            }
            throw error
        }),
    )
}
