import { lazy } from "react"
import type React from "react"

const RELOAD_STORAGE_KEY = "sura:chunk-recovery-at"
const RELOAD_COOLDOWN_MS = 15_000

let versionSkewed = false

export function markVersionSkewed() {
    versionSkewed = true
}

export function isVersionSkewed(): boolean {
    return versionSkewed
}

export function isChunkLoadError(error: unknown): boolean {
    const msg = error instanceof Error ? error.message : String(error ?? "")
    return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Unable to preload CSS/i.test(msg)
}

/**
 * Clears stale Cache Storage & Service Workers and performs a single clean reload
 * (guarded by a 15s sessionStorage cooldown so it can never infinite-loop).
 * Returns true if a reload was initiated.
 */
export function recoverFromChunkError(): boolean {
    try {
        const last = Number(sessionStorage.getItem(RELOAD_STORAGE_KEY) || "0")
        if (Date.now() - last < RELOAD_COOLDOWN_MS) return false
        sessionStorage.setItem(RELOAD_STORAGE_KEY, String(Date.now()))
    } catch {
        // sessionStorage unavailable (private mode) — still allow one in-memory reload
        const w = window as typeof window & { __chunkReloaded?: boolean }
        if (w.__chunkReloaded) return false
        w.__chunkReloaded = true
    }

    const cleanup: Promise<unknown>[] = []
    if ("caches" in window) {
        cleanup.push(
            caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).catch(() => undefined)
        )
    }
    if (navigator.serviceWorker?.getRegistrations) {
        cleanup.push(
            navigator.serviceWorker.getRegistrations().then((regs) => Promise.all(regs.map((r) => r.unregister()))).catch(() => undefined)
        )
    }

    // Wait briefly (max 1.2s) for stale SW/cache cleanup so the reload fetches the fresh index.html
    void Promise.race([
        Promise.all(cleanup),
        new Promise((resolve) => window.setTimeout(resolve, 1200)),
    ]).finally(() => {
        window.location.reload()
    })

    return true
}

/**
 * Resilient React.lazy wrapper:
 * 1. Retries the import once after 350ms (handles transient network drops on Back from HLS playback).
 * 2. If it still fails due to a stale/missing chunk after a deploy, triggers a clean cache-busted reload
 *    and returns a never-resolving promise so the ErrorBoundary NEVER flashes an error screen.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyRetry<T extends React.ComponentType<any>>(importer: () => Promise<{ default: T }>) {
    return lazy(async () => {
        try {
            return await importer()
        } catch (firstError) {
            await new Promise((resolve) => window.setTimeout(resolve, 350))
            try {
                return await importer()
            } catch (secondError) {
                if (isChunkLoadError(secondError) || isChunkLoadError(firstError)) {
                    if (recoverFromChunkError()) {
                        return new Promise<{ default: T }>(() => undefined)
                    }
                }
                throw secondError
            }
        }
    })
}
