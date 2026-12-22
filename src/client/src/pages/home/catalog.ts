import type { MovieResultItem, TVSeriesResultItem, PaginatedResponse } from "@lorenzopant/tmdb"
import { firstUpcomingTheatricalDate } from "@/lib/cinema-release"
import type { TitleFallbackPatcher } from "@/lib/browser-tmdb"

declare global {
    interface Window {
        suraInitialCatalog?: Promise<Response | null>
    }
}

type Movies = PaginatedResponse<MovieResultItem>
type Shows = PaginatedResponse<TVSeriesResultItem>
type Main = { movies: Movies; tv: Shows; trendingMovies: Movies; trendingTv: Shows; anime: Shows; rated: Movies }
type Cinema = { movies: MovieResultItem[]; dates: Record<number, string[]> }

export function createCatalog(language: string, region: string, enabled: boolean, patchTitles?: TitleFallbackPatcher) {
    async function request<T>(section: string): Promise<T> {
        const query = new URLSearchParams({ language, region, section })
        const early = section === "main" && language === "en" && region === "global" && typeof window !== "undefined" && window.suraInitialCatalog
        if (early) delete window.suraInitialCatalog
        const response = early ? await early : await fetch("/api/v1/home?" + query, {
            signal: AbortSignal.timeout(section === "main" ? 8500 : 45000),
        })
        if (!response) throw new Error("Initial catalog unavailable")
        if (response.status === 429) throw new RangeError("Home request limit reached")
        if (!response.ok) throw new Error("Home catalog unavailable")
        return response.json()
    }

    let snapshot: Promise<Main> | undefined
    let expires = 0
    function main() {
        if (!snapshot || Date.now() >= expires) {
            expires = Date.now() + 5 * 60_000
            snapshot = request<Main>("main").then(async data => {
                // Home rails bypass the TMDB SDK — apply the English-title
                // fallback (untranslated originals like ドラえもん) here too.
                if (patchTitles && language.split("-")[0] !== "en") await patchTitles(data)
                return data
            }).catch(error => {
                snapshot = undefined
                throw error
            })
        }
        return snapshot
    }

    return {
        async read<T>(select: (data: Main) => T, fallback: () => Promise<T>) {
            if (!enabled) return fallback()
            try {
                return select(await main())
            } catch (error) {
                if (error instanceof RangeError) throw error
                return fallback()
            }
        },
        async cinema(section: "now" | "upcoming", today: string, fallback: () => Promise<{ results: MovieResultItem[] }>) {
            if (!enabled) return fallback()
            const { movies, dates } = await request<Cinema>(section)
            const results = movies.flatMap(movie => {
                const days = dates[movie.id] ?? []
                const date = section === "now" ? days.filter(day => day <= today).at(-1) : firstUpcomingTheatricalDate(days, today)
                return date ? [{ ...movie, release_date: date }] : []
            })
            if (section === "upcoming") results.sort((a, b) => a.release_date.localeCompare(b.release_date))
            return { results }
        },
    }
}
