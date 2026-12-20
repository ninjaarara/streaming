const STORAGE_PREFIX = "suraweb.swr.v1:"
const DEFAULT_STALE_MS = 5 * 60 * 1000 // 5 minutes
const MAX_PERSIST_AGE_MS = 24 * 60 * 60 * 1000 // 24 hours

type CacheEntry<T> = {
    data: T
    updatedAt: number
}

const memoryCache = new Map<string, CacheEntry<unknown>>()

export function getCachedEntry<T>(key?: string): CacheEntry<T> | undefined {
    if (!key) return undefined

    const inMem = memoryCache.get(key) as CacheEntry<T> | undefined
    if (inMem && Date.now() - inMem.updatedAt < MAX_PERSIST_AGE_MS) return inMem
    if (inMem) memoryCache.delete(key)

    try {
        const raw = window.localStorage.getItem(STORAGE_PREFIX + key)
        if (!raw) return undefined
        const parsed = JSON.parse(raw) as CacheEntry<T>
        if (!parsed || typeof parsed.updatedAt !== "number" || Date.now() - parsed.updatedAt > MAX_PERSIST_AGE_MS) {
            window.localStorage.removeItem(STORAGE_PREFIX + key)
            return undefined
        }
        memoryCache.set(key, parsed)
        return parsed
    } catch {
        return undefined
    }
}

export function getCachedData<T>(key?: string): T | undefined {
    return getCachedEntry<T>(key)?.data
}

export function isCacheFresh(key?: string, staleMs = DEFAULT_STALE_MS): boolean {
    const entry = getCachedEntry(key)
    if (!entry) return false
    return Date.now() - entry.updatedAt < staleMs
}

export function setCachedData<T>(key: string | undefined, data: T): void {
    if (!key) return
    const entry: CacheEntry<T> = { data, updatedAt: Date.now() }
    memoryCache.set(key, entry)

    try {
        if (key.startsWith("rail:home:cinema-")) {
            // Drop yesterday's snapshots without touching settings or watch history.
            for (const name of Object.keys(window.localStorage)) {
                if (name.startsWith(STORAGE_PREFIX + "rail:home:cinema-") && !name.endsWith(key.slice(-10))) {
                    window.localStorage.removeItem(name)
                    memoryCache.delete(name.slice(STORAGE_PREFIX.length))
                }
            }
        }
        window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry))
    } catch {
        // Ignore storage quota or private browsing errors
    }
}
