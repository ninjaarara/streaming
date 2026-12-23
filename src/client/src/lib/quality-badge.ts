const STORAGE_KEY = "sura:4k-titles:v1"
const MAX_ENTRIES = 400

function readSet(): Set<string> {
    try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (!raw) return new Set()
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set()
    } catch {
        return new Set()
    }
}

export function remember4kTitle(type: "movie" | "tv", id: string | number) {
    try {
        const key = `${type}:${id}`
        const set = readSet()
        if (set.has(key)) return
        set.add(key)
        const list = [...set].slice(-MAX_ENTRIES)
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
    } catch {
        // Ignore storage errors in private browsing
    }
}

export function hasKnown4kTitle(type: "movie" | "tv", id: string | number): boolean {
    return readSet().has(`${type}:${id}`)
}
