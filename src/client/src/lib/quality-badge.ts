export type TitleQualityBadge = "4K" | "HD"

const LEGACY_4K_KEY = "sura:4k-titles:v1"
const STORAGE_KEY = "sura:quality-titles:v2"
const MAX_ENTRIES = 400

function readMap(): Map<string, TitleQualityBadge> {
    const map = new Map<string, TitleQualityBadge>()
    try {
        const legacy = localStorage.getItem(LEGACY_4K_KEY)
        if (legacy) {
            const parsed = JSON.parse(legacy)
            if (Array.isArray(parsed)) {
                for (const k of parsed) map.set(String(k), "4K")
            }
        }
        const raw = localStorage.getItem(STORAGE_KEY)
        if (raw) {
            const parsed = JSON.parse(raw)
            if (Array.isArray(parsed)) {
                for (const entry of parsed) {
                    if (Array.isArray(entry) && (entry[1] === "4K" || entry[1] === "HD")) {
                        const key = String(entry[0])
                        // Never downgrade a known 4K title to HD
                        if (map.get(key) !== "4K") map.set(key, entry[1])
                    }
                }
            }
        }
    } catch {
        // Ignore storage errors in private browsing
    }
    return map
}

export function rememberTitleQuality(type: "movie" | "tv", id: string | number, quality: TitleQualityBadge) {
    try {
        const key = `${type}:${id}`
        const map = readMap()
        const existing = map.get(key)
        if (existing === "4K" || existing === quality) return
        map.set(key, quality)
        const entries = [...map.entries()].slice(-MAX_ENTRIES)
        localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
    } catch {
        // Ignore storage errors in private browsing
    }
}

export function getKnownTitleQuality(type: "movie" | "tv", id: string | number): TitleQualityBadge | null {
    return readMap().get(`${type}:${id}`) ?? null
}

export function remember4kTitle(type: "movie" | "tv", id: string | number) {
    rememberTitleQuality(type, id, "4K")
}

export function hasKnown4kTitle(type: "movie" | "tv", id: string | number): boolean {
    return getKnownTitleQuality(type, id) === "4K"
}
