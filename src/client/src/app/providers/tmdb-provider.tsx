import React, { useMemo } from "react"
import { createBrowserTmdb } from "@/lib/browser-tmdb"
import { TmdbContext } from "@/hooks/use-tmdb"
import { useAppSettings } from "@/hooks/use-appsettings"

export function TMDBProvider({ children }: { children: React.ReactNode }) {
    const { tmdbApiKey, tmdbOptions, standalone } = useAppSettings()

    const language = tmdbOptions.language
    const region = tmdbOptions.region
    const timezone = tmdbOptions.timezone
    const cache = tmdbOptions.cache
    const images = tmdbOptions.images

    const tmdb = useMemo(
        () => createBrowserTmdb(tmdbApiKey, { language, region, timezone, cache, images }, !standalone && !tmdbApiKey ? window.location.origin : undefined),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [tmdbApiKey, standalone, language, region, timezone, cache, images]
    )

    return <TmdbContext.Provider value={{ tmdb }}>{children}</TmdbContext.Provider>
}
