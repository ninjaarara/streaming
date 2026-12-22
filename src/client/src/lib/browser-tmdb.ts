import { TMDB, type TMDBOptions } from "@lorenzopant/tmdb"

// Some titles have no translation for the user's language (e.g. Pokémon films in
// Indonesian). TMDB then returns the ORIGINAL-language title (Japanese), which
// reads as broken. Per user decision: fall back to ENGLISH in that case.
// Implementation: a response interceptor scans every response; items whose
// title still equals the original title and whose original language is neither
// English nor the requested language get patched from an en-US instance.

type MediaItem = {
    id?: number
    title?: string
    name?: string
    original_title?: string
    original_name?: string
    original_language?: string
    overview?: string
    media_type?: string
    release_date?: string
    first_air_date?: string
}

function collectMediaItems(node: unknown, out: MediaItem[], depth = 0): void {
    if (depth > 4 || !node || typeof node !== "object") return
    if (Array.isArray(node)) {
        for (const child of node) collectMediaItems(child, out, depth + 1)
        return
    }
    const item = node as Record<string, unknown>
    const hasTitle = (typeof item.title === "string" && item.title) || (typeof item.name === "string" && item.name)
    const hasOriginal = (typeof item.original_title === "string" && item.original_title) || (typeof item.original_name === "string" && item.original_name)
    if (typeof item.id === "number" && hasTitle && hasOriginal && (item.release_date || item.first_air_date || item.media_type)) {
        out.push(item as unknown as MediaItem)
    }
    for (const value of Object.values(item)) {
        if (value && typeof value === "object") collectMediaItems(value, out, depth + 1)
    }
}

function isUntranslated(item: MediaItem, localeBase: string): boolean {
    const localized = item.title ?? item.name ?? ""
    const original = item.original_title ?? item.original_name ?? ""
    const originalLanguage = item.original_language ?? ""
    // Untranslated = TMDB fell back to the original-language title. Skip items
    // whose original language already matches English or the requested language.
    return localized.length > 0 && localized === original && originalLanguage !== "" && originalLanguage !== "en" && originalLanguage !== localeBase
}

function isTvItem(item: MediaItem): boolean {
    if (item.media_type) return item.media_type === "tv"
    return Boolean(item.first_air_date)
}

export type TitleFallbackPatcher = (data: unknown) => Promise<void>

function wireEnglishTitleFallback(client: unknown, enTmdb: TMDB, localeBase: string): TitleFallbackPatcher {
    const enCache = new Map<string, { title?: string; name?: string; overview?: string }>()

    async function patch(data: unknown): Promise<void> {
        const items: MediaItem[] = []
        collectMediaItems(data, items)
        const pending = items.filter((item) => isUntranslated(item, localeBase) && typeof item.id === "number")
        if (!pending.length) return
        await Promise.all(pending.map(async (item) => {
            const type = isTvItem(item) ? "tv" : "movie"
            const cacheKey = `${type}:${item.id}`
            try {
                let en = enCache.get(cacheKey)
                if (!en) {
                    const detail = type === "tv"
                        ? await enTmdb.tv_series.details({ series_id: item.id! })
                        : await enTmdb.movies.details({ movie_id: item.id! })
                    const record = detail as unknown as { title?: string; name?: string; overview?: string }
                    en = { title: record.title ?? record.name, name: record.name ?? record.title, overview: record.overview }
                    enCache.set(cacheKey, en)
                }
                if (typeof item.title === "string" && typeof en?.title === "string") item.title = en.title
                if (typeof item.name === "string" && typeof en?.name === "string") item.name = en.name
                if (typeof item.overview === "string" && !item.overview && typeof en?.overview === "string") item.overview = en.overview
            } catch {
                // English fallback is best-effort; keep original data on failure.
            }
        }))
    }

    if (client && typeof client === "object") {
        // SDK reads this field per-request — patch every SDK response in one place.
        Reflect.set(client, "onSuccessInterceptor", (data: unknown) => patch(data))
    }
    return patch
}

export function createBrowserTmdb(key: string, options: ConstructorParameters<typeof TMDB>[1], proxyOrigin?: string) {
    const tmdb = new TMDB(proxyOrigin ? "server-proxy" : key, options)
    if (proxyOrigin) {
        const client: unknown = Reflect.get(tmdb, "client")
        if (!client || typeof client !== "object" || Reflect.get(client, "baseUrl") !== "https://api.themoviedb.org/3") {
            throw new Error("Unsupported TMDB transport")
        }
        Reflect.set(client, "baseUrl", `${proxyOrigin}/api/v1/tmdb`)
    }

    const language = (options as { language?: string } | undefined)?.language ?? ""
    const localeBase = language.split("-")[0]
    if (localeBase && localeBase !== "en") {
        // English twin used to source fallback titles/overviews.
        const enTmdb = new TMDB(proxyOrigin ? "server-proxy" : key, { ...(options as TMDBOptions), language: "en-US" })
        if (proxyOrigin) {
            const enClient: unknown = Reflect.get(enTmdb, "client")
            if (enClient && typeof enClient === "object") Reflect.set(enClient, "baseUrl", `${proxyOrigin}/api/v1/tmdb`)
        }
        const client: unknown = Reflect.get(tmdb, "client")
        wireEnglishTitleFallback(client, enTmdb, localeBase)
    }

    return tmdb
}

// Home catalog rails fetch the backend directly (bypassing the TMDB SDK), so
// Home wires the same English-title fallback into its own pipeline.
export function createEnglishTitleFallbackPatcher(key: string, options: ConstructorParameters<typeof TMDB>[1], proxyOrigin?: string): TitleFallbackPatcher {
    const language = (options as { language?: string } | undefined)?.language ?? ""
    const localeBase = language.split("-")[0]
    if (!localeBase || localeBase === "en") return async () => {}
    const enTmdb = new TMDB(proxyOrigin ? "server-proxy" : key, { ...(options as TMDBOptions), language: "en-US" })
    if (proxyOrigin) {
        const enClient: unknown = Reflect.get(enTmdb, "client")
        if (enClient && typeof enClient === "object") Reflect.set(enClient, "baseUrl", `${proxyOrigin}/api/v1/tmdb`)
    }
    const enCache = new Map<string, { title?: string; name?: string; overview?: string }>()
    return async (data: unknown) => {
        const items: MediaItem[] = []
        collectMediaItems(data, items)
        const pending = items.filter((item) => isUntranslated(item, localeBase) && typeof item.id === "number")
        await Promise.all(pending.map(async (item) => {
            const type = isTvItem(item) ? "tv" : "movie"
            const cacheKey = `${type}:${item.id}`
            try {
                let en = enCache.get(cacheKey)
                if (!en) {
                    const detail = type === "tv"
                        ? await enTmdb.tv_series.details({ series_id: item.id! })
                        : await enTmdb.movies.details({ movie_id: item.id! })
                    const record = detail as unknown as { title?: string; name?: string; overview?: string }
                    en = { title: record.title ?? record.name, name: record.name ?? record.title, overview: record.overview }
                    enCache.set(cacheKey, en)
                }
                if (typeof item.title === "string" && typeof en?.title === "string") item.title = en.title
                if (typeof item.name === "string" && typeof en?.name === "string") item.name = en.name
                if (typeof item.overview === "string" && !item.overview && typeof en?.overview === "string") item.overview = en.overview
            } catch {
                // best-effort
            }
        }))
    }
}
