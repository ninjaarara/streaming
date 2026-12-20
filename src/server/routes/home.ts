import { readCatalogJson } from "../services/catalog-json.js"
import type { FastifyInstance } from "fastify"
import type { MovieResultItem, TVSeriesResultItem, PaginatedResponse } from "@lorenzopant/tmdb"
import { CatalogCache } from "../services/catalog-cache.js"
import { sharedCache } from "../services/shared-cache.js"

type Releases = { results: { iso_3166_1: string; release_dates: { type: number; release_date: string }[] }[] }
type Query = { language: string; region: string; section: "main" | "now" | "upcoming" }
const minute = 60_000

export function registerHome(app: FastifyInstance) {
    const token = app.config.TMDB_API_KEY || app.config.VITE_TMDB_API_KEY
    const redis = sharedCache(app)
    const main = new CatalogCache<unknown>(64, 15 * minute, 4, redis)
    const cinema = new CatalogCache<unknown>(128, 60 * minute, 4, redis)
    const releases = new CatalogCache<Releases>(4000, 60 * minute, 24)
    const nowPlaying = new CatalogCache<PaginatedResponse<MovieResultItem>>(128, 15 * minute, 8)

    async function get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
        const url = new URL("https://api.themoviedb.org/3/" + path)
        url.search = new URLSearchParams(params).toString()
        const headers: Record<string, string> = {}
        if (token.includes(".")) headers.Authorization = "Bearer " + token
        else url.searchParams.set("api_key", token)
        const response = await fetch(url, { headers, signal: AbortSignal.timeout(8000), redirect: "error" })
        if (!response.ok) {
            await response.body?.cancel()
            throw new Error("Catalog upstream unavailable")
        }
        return readCatalogJson<T>(response)
    }

    function load({ language, region, section }: Query) {
        const key = [language, region, section].join(":")
        const params: Record<string, string> = region === "global" ? { language } : { language, region }
        async function list<T extends MovieResultItem | TVSeriesResultItem>(path: string, extra = {}) {
            const page = await get<PaginatedResponse<T>>(path, { ...params, ...extra })
            for (const item of page.results) {
                for (const field of ["poster_path", "backdrop_path"] as const) {
                    if (item[field]?.startsWith("/")) item[field] = "https://image.tmdb.org/t/p/original" + item[field]
                }
            }
            return page
        }
        function currentMovies() {
            return nowPlaying.get(language + ":" + region, () => list<MovieResultItem>("movie/now_playing"))
        }
        async function loadMain() {
            const [movies, tv, trendingMovies, trendingTv, anime, rated] = await Promise.all([
                currentMovies(), list<TVSeriesResultItem>("tv/popular"),
                list<MovieResultItem>("trending/movie/day"), list<TVSeriesResultItem>("trending/tv/day"),
                list<TVSeriesResultItem>("discover/tv", { with_genres: "16", with_origin_country: "JP", sort_by: "popularity.desc" }),
                list<MovieResultItem>("movie/top_rated"),
            ])
            return { movies, tv, trendingMovies, trendingTv, anime, rated }
        }
        async function loadCinema() {
            const path = section === "now" ? "movie/now_playing" : "movie/upcoming"
            const first = section === "now" ? await currentMovies() : await list<MovieResultItem>(path)
            const count = section === "now" ? 1 : Math.min(5, first.total_pages)
            const extra = await Promise.allSettled(Array.from({ length: count - 1 }, (_, i) => list<MovieResultItem>(path, { page: String(i + 2) })))
            const films = new Map([first, ...extra.flatMap(r => r.status === "fulfilled" ? [r.value] : [])].flatMap(page => page.results.map(movie => [movie.id, movie] as const)))
            const dates: Record<number, string[]> = {}
            const ids = films.keys()
            // Date records are shared across languages and regions. Apply today's cutoff in the viewer's timezone.
            const deadline = Date.now() + 18000
            await Promise.all(Array.from({ length: 5 }, async () => {
                for (const id of ids) {
                    if (Date.now() > deadline) break
                    const data = await releases.get(String(id), () => get<Releases>("movie/" + id + "/release_dates")).catch(() => null)
                    if (!data) continue
                    dates[id] = data.results.filter(r => region === "global" || r.iso_3166_1 === region)
                        .flatMap(r => r.release_dates).filter(r => r.type === 2 || r.type === 3)
                        .map(r => r.release_date.slice(0, 10)).filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort()
                }
            }))
            if (films.size && !Object.keys(dates).length) throw new Error("No release records")
            return { movies: [...films.values()], dates }
        }
        return section === "main" ? main.get(key, loadMain) : cinema.get(key, loadCinema)
    }

    // Prepare common global catalogs without blocking startup or doing work in a static build.
    if (token && process.env.NODE_ENV === "production" && !app.config.VITE_STANDALONE) {
        app.addHook("onListen", async () => {
            async function warm() {
                if (redis?.status === "connecting") await new Promise(resolve => setTimeout(resolve, 500))
                for (const section of ["main", "now", "upcoming"] as const) {
                    const results = await Promise.allSettled(["id", "en"].map(language => load({ language, region: "global", section })))
                    if (results.some(result => result.status === "rejected")) app.log.warn({ section }, "Catalog warmup incomplete")
                }
            }
            void warm()
        })
    }

    app.get<{ Querystring: Query }>("/api/v1/home", {
        config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
        schema: { querystring: {
            type: "object", required: ["language", "region", "section"],
            properties: {
                language: { enum: ["en", "id", "zh", "hi", "ko", "de", "fr", "es", "it"] },
                region: { type: "string", pattern: "^(global|[A-Z]{2})$" },
                section: { enum: ["main", "now", "upcoming"] },
            },
        } },
    }, async (request, reply) => {
        if (!token) return reply.code(503).send({ error: "Home catalog unavailable" })
        try {
            const data = await load(request.query)
            return reply.header("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=60").send(data)
        } catch {
            return reply.header("Retry-After", "15").code(503).send({ error: "Catalog temporarily unavailable" })
        }
    })
}
