import React, { useMemo } from "react"
import { usePersistentState } from "@/hooks/use-localstorage"
import { AppSettingsContext, type SupportedLocales } from "@/hooks/use-appsettings"
import type { CountryISO3166_1, Timezone, TMDBOptions } from "@lorenzopant/tmdb"

function getInitialContentRegion(): string {
    try {
        const previous = JSON.parse(localStorage.getItem("app.cinemaRegion") ?? '"global"')
        return typeof previous === "string" && /^[A-Z]{2}$/.test(previous) ? previous : "global"
    } catch {
        return "global"
    }
}

const DEFAULT_TMDB_OPTIONS: TMDBOptions = {
    language: "en-US",
    region: undefined,
    images: {
        secure_images_url: true,
        autocomplete_paths: true,
        default_image_sizes: {
            posters: "original",
            backdrops: "original",
            logos: "original",
        },
        fallback_url: "/favicon.svg",
    },
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone as Timezone,
    cache: true,
}

export function AppSettingsProvider({ children }: { children: React.ReactNode }) {
    const standalone = import.meta.env.VITE_STANDALONE === "true"

    const [locale, setLocale] = usePersistentState<SupportedLocales>("app.locale", "en")
    const [contentRegion, setContentRegion] = usePersistentState<string>("app.contentRegion", getInitialContentRegion())
    const region = contentRegion === "global" ? undefined : contentRegion as CountryISO3166_1
    const setRegion = React.useCallback((value: CountryISO3166_1 | undefined) => setContentRegion(value ?? "global"), [setContentRegion])

    const [showSearch, setShowSearch] = usePersistentState<boolean>("app.showSearch", false)
    const [autoplayNext, setAutoplayNext] = usePersistentState<boolean>("app.autoplayNext", true)

    const [tmdbApiKey, setTmdbApiKey] = usePersistentState<string>(standalone ? "app.tmdbApiKey" : "app.customTmdbApiKey", import.meta.env.VITE_TMDB_API_KEY)

    const tmdbOptions = useMemo<TMDBOptions>(
        () => ({
            ...DEFAULT_TMDB_OPTIONS,
            language: locale,
            region,
        }),
        [locale, region]
    )

    const setTmdbOptions = React.useCallback(
        (updater: React.SetStateAction<TMDBOptions>) => {
            const next = typeof updater === "function" ? updater(tmdbOptions) : updater
            if (next.language && next.language !== locale) setLocale(next.language as SupportedLocales)
            if (next.region !== region) setRegion(next.region)
        },
        [tmdbOptions, locale, region, setLocale, setRegion]
    )

    const value = useMemo(
        () => ({
            locale,
            region,
            autoplayNext,
            standalone,
            showSearch,
            tmdbApiKey,
            tmdbOptions,

            setLocale,
            setRegion,
            setAutoplayNext,
            setShowSearch,
            setTmdbApiKey,
            setTmdbOptions,
        }),
        [locale, region, autoplayNext, standalone, showSearch, tmdbApiKey, tmdbOptions, setLocale, setRegion, setAutoplayNext, setShowSearch, setTmdbApiKey, setTmdbOptions]
    )

    return <AppSettingsContext.Provider value={value}>{children}</AppSettingsContext.Provider>
}
