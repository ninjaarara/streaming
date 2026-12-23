import { sharedWork } from "../../infra/shared-work.js"

const runLookup = sharedWork<Rating[]>(16)
type Rating = { source: "imdb" | "tomatoes" | "popcorn"; value: number }
type Metadata = { title?: string; original_title?: string; name?: string; original_name?: string; release_date?: string; first_air_date?: string; imdb_id?: string; external_ids?: { imdb_id?: string } }

const cache = new Map<string, { expires: number; ratings: Rating[] }>()
const headers = { "user-agent": "Mozilla/5.0 (compatible; SuraWeb/1.0)", accept: "text/html,application/json" }

async function getText(url: string): Promise<string> {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(10000), redirect: "error" })
    if (!response.ok) throw new Error(`Upstream returned ${response.status}`)
    return response.text()
}

function structuredData(html: string): Record<string, unknown>[] {
    const result: Record<string, unknown>[] = []
    for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)) {
        try {
            const data: unknown = JSON.parse(match[1])
            for (const item of Array.isArray(data) ? data : [data]) {
                if (item && typeof item === "object") result.push(item as Record<string, unknown>)
            }
        } catch { /* Ignore malformed structured data. */ }
    }
    return result
}

const normalize = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "")

export function parseImdb(html: string): number | undefined {
    for (const item of structuredData(html)) {
        const rating = item.aggregateRating as { ratingValue?: string | number } | undefined
        const value = Number(rating?.ratingValue)
        if (Number.isFinite(value) && value >= 0 && value <= 10) return value
    }
}

export function parseDatasetRating(json: string, imdbId: string): number | undefined {
    const data: unknown = JSON.parse(json)
    if (!Array.isArray(data)) return undefined
    const item = data.find((entry) => entry?.imdbId === imdbId)
    const rating = item?.rating
    return typeof rating === "number" && Number.isFinite(rating) && rating >= 0 && rating <= 10 ? rating : undefined
}

export function parseRottenTomatoes(html: string, names: string[], year: string | undefined): Rating[] {
    const data = structuredData(html).find((item) => typeof item.name === "string" && names.some((name) => normalize(name) === normalize(item.name as string)))
    if (!data) return []
    const pageYear = String(data.dateCreated ?? data.datePublished ?? "").slice(0, 4)
    if (year && /^\d{4}$/.test(pageYear) && Math.abs(Number(year) - Number(pageYear)) > 1) return []
    // Only read the main scorecard; recommendations contain scores for other titles.
    const card = html.match(/<media-scorecard\b[\s\S]*?<\/media-scorecard>/i)?.[0] ?? ""
    const read = (slot: string) => {
        const match = card.match(new RegExp(`<rt-text\\b[^>]*slot=["']${slot}["'][^>]*>\\s*(\\d{1,3})%`, "i"))
        const value = match ? Number(match[1]) : NaN
        return Number.isFinite(value) && value <= 100 ? value : undefined
    }
    const result: Rating[] = []
    const critics = read("critics-score")
    const audience = read("audience-score")
    if (critics !== undefined) result.push({ source: "tomatoes", value: critics })
    if (audience !== undefined) result.push({ source: "popcorn", value: audience })
    return result
}

export async function getRatings(type: "movie" | "tv", id: string, apiKey: string): Promise<Rating[]> {
    const key = `${type}:${id}`
    const saved = cache.get(key)
    if (saved && saved.expires > Date.now()) return saved.ratings
    return runLookup(key, () => loadDetails(type, id, apiKey, key))
}

async function loadDetails(type: "movie" | "tv", id: string, apiKey: string, key: string): Promise<Rating[]> {
    const tmdb = new URL(`https://api.themoviedb.org/3/${type}/${id}`)
    tmdb.searchParams.set("api_key", apiKey)
    tmdb.searchParams.set("append_to_response", "external_ids")
    const metadata = JSON.parse(await getText(tmdb.toString())) as Metadata
    const names = [metadata.title, metadata.original_title, metadata.name, metadata.original_name].filter((v): v is string => !!v)
    const year = (metadata.release_date ?? metadata.first_air_date)?.slice(0, 4)
    const imdbId = metadata.imdb_id ?? metadata.external_ids?.imdb_id
    const imdb = async (): Promise<Rating[]> => {
        if (!imdbId || !/^tt\d+$/.test(imdbId)) return []
        let value: number | undefined
        try {
            const url = new URL("https://api.agregarr.org/api/ratings")
            url.searchParams.set("id", imdbId)
            value = parseDatasetRating(await getText(url.toString()), imdbId)
        } catch { /* Keep the IMDb page as a fallback. */ }
        if (value === undefined) {
            value = parseImdb(await getText(`https://www.imdb.com/title/${imdbId}/`))
        }
        return value === undefined ? [] : [{ source: "imdb", value }]
    }
    const rotten = async (): Promise<Rating[]> => {
        if (!names.length) return []
        const search = new URL("https://www.rottentomatoes.com/search")
        search.searchParams.set("search", names[0])
        const html = await getText(search.toString())
        const paths = new Set<string>()
        const prefix = type === "movie" ? "m" : "tv"
        for (const match of html.matchAll(/href=["'](?:https:\/\/www\.rottentomatoes\.com)?\/(m|tv)\/([a-z0-9_]+)["']/gi)) {
            if (match[1] === prefix) paths.add(`/${match[1]}/${match[2]}`)
        }
        const candidates = [...paths].filter((path) => names.some((name) => {
            const slug = normalize(path.split("/").pop() ?? "")
            const title = normalize(name)
            return slug === title || slug.startsWith(title) || title.startsWith(slug)
        })).slice(0, 5)
        for (const path of candidates) {
            const ratings = parseRottenTomatoes(await getText(`https://www.rottentomatoes.com${path}`), names, year)
            if (ratings.length) return ratings
        }
        return []
    }
    const outcomes = await Promise.allSettled([imdb(), rotten()])
    const ratings = outcomes.flatMap((outcome) => outcome.status === "fulfilled" ? outcome.value : [])
    if (ratings.length) {
        if (cache.size >= 500) cache.delete(cache.keys().next().value!)
        cache.set(key, { ratings, expires: Date.now() + 60 * 60 * 1000 })
    }
    return ratings
}
