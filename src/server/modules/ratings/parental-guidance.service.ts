import { sharedWork } from "../../infra/shared-work.js"

const runLookup = sharedWork<Guidance | null>(16)
type Media = { title?: string; name?: string; release_date?: string; first_air_date?: string }
type Guidance = { excerpt: string; url: string }
const cache = new Map<string, { value: Guidance; expires: number }>()

const text = (html: string) =>
    html
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;|&#160;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&#0*39;|&apos;|&rsquo;|&lsquo;/gi, "'")
        .replace(/&quot;|&ldquo;|&rdquo;/gi, '"')
        .replace(/&mdash;/gi, "—")
        .replace(/&ndash;/gi, "–")
        .replace(/&hellip;/gi, "…")
        .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
        .replace(/\s+/g, " ")
        .trim()
const normalize = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "")

export function parseGuidance(html: string, title: string, year?: string): string | null {
    const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)
    if (!h1 || normalize(text(h1[1]).replace(/^Parents['’] Guide to\s*/i, "")) !== normalize(title)) return null
    const header = text(html.slice(h1.index!, h1.index! + 2500))
    const foundYear = header.match(/\b(?:Movie|TV)\s+(\d{4})\b/i)?.[1]
    if (year && foundYear && year !== foundYear) return null
    const section = html.match(/<h3\b[^>]*>\s*Parents Need to Know\s*<\/h3>[\s\S]*?<p\b[^>]*>([\s\S]*?)<\/p>/i)
    if (!section) return null
    const cleaned = text(section[1])
        .replace(/^parents need to know (?:that\s+)?/i, "")
        .replace(/\s+([.,!?;:])/g, "$1")
        .replace(/\(\s+/g, "(")
        .replace(/\s+\)/g, ")")
        .replace(/"\s+([^"]+?)\s+"/g, '"$1"')
        .trim()
    return cleaned.length > 0 ? cleaned : null
}

export async function getParentalGuidance(type: "movie" | "tv", id: string, apiKey: string): Promise<Guidance | null> {
    const cacheKey = `${type}:${id}`
    const saved = cache.get(cacheKey)
    if (saved && saved.expires > Date.now()) return saved.value
    return runLookup(cacheKey, () => loadDetails(type, id, apiKey, cacheKey))
}

async function loadDetails(type: "movie" | "tv", id: string, apiKey: string, cacheKey: string): Promise<Guidance | null> {
    const metadataUrl = new URL(`https://api.themoviedb.org/3/${type}/${id}`)
    metadataUrl.searchParams.set("api_key", apiKey)
    const metadataResponse = await fetch(metadataUrl, { signal: AbortSignal.timeout(8000) })
    if (!metadataResponse.ok) throw new Error("Metadata unavailable")
    const metadata = await metadataResponse.json() as Media
    const title = metadata.title ?? metadata.name
    if (!title) return null
    const slug = title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    if (!slug) return null
    const url = `https://www.commonsensemedia.org/${type === "movie" ? "movie-reviews" : "tv-reviews"}/${slug}`
    const response = await fetch(url, {
        signal: AbortSignal.timeout(10000),
        redirect: "follow",
        headers: {
            "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            accept: "text/html",
        },
    })
    if (!response.ok) return null
    const excerpt = parseGuidance(await response.text(), title, (metadata.release_date ?? metadata.first_air_date)?.slice(0, 4))
    if (!excerpt) return null
    const value = { excerpt, url: response.url || url }
    if (cache.size >= 500) cache.delete(cache.keys().next().value!)
    cache.set(cacheKey, { value, expires: Date.now() + 60 * 60 * 1000 })
    return value
}
