import { useLocation } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { ChevronDownIcon, ShuffleIcon } from "lucide-react"
import type {
    CountryISO3166_1,
    DiscoverMovieParams,
    DiscoverMovieSortBy,
    DiscoverTVParams,
    DiscoverTVSortBy,
    Genre,
    MovieResultItem,
    DiscoverTVResultItem,
    WatchProviderListItem,
} from "@lorenzopant/tmdb"
import { supportedRegions, useTmdb } from "@/hooks/use-tmdb"
import { useDebouncedValue } from "@/hooks/use-debounce"
import { useAppSettings } from "@/hooks/use-appsettings.ts"
import { useMediaDrawer } from "@/components/media/drawer/hooks/useMediaDrawer"
import { MediaCard } from "@/components/media/MediaRail/MediaCard.tsx"
import { resizeTmdbImage } from "@/lib/tmdb-image"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu.tsx"
import "./discover-filters.css"

type MediaKind = "movie" | "tv" | "anime"
type SortKey = "popularity" | "rating" | "newest" | "oldest" | "az"
type ResultItem = (MovieResultItem | DiscoverTVResultItem) & { media_kind: "movie" | "tv" }

const MEDIA_KIND_OPTIONS: { value: MediaKind; label: string }[] = [
    { value: "movie", label: "Movies" },
    { value: "tv", label: "TV Shows" },
    { value: "anime", label: "Anime" },
]

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
    { value: "popularity", label: "Popular" },
    { value: "rating", label: "Top Rated" },
    { value: "newest", label: "Newest" },
    { value: "oldest", label: "Oldest" },
    { value: "az", label: "A-Z" },
]

const MOVIE_SORT_MAP: Record<SortKey, DiscoverMovieSortBy> = {
    popularity: "popularity.desc",
    rating: "vote_average.desc",
    newest: "primary_release_date.desc",
    oldest: "primary_release_date.asc",
    az: "title.asc",
}

const TV_SORT_MAP: Record<SortKey, DiscoverTVSortBy> = {
    popularity: "popularity.desc",
    rating: "vote_average.desc",
    newest: "first_air_date.desc",
    oldest: "first_air_date.asc",
    az: "name.asc",
}

// TMDB has no native "anime" media type — Animation genre + Japan origin is the standard
// approximation used across most TMDB-backed apps.
const ANIME_GENRE_ID = 16
const ANIME_ORIGIN_COUNTRY = "JP" as CountryISO3166_1

const CURRENT_YEAR = new Date().getFullYear()
const YEARS = Array.from({ length: CURRENT_YEAR - 1950 + 1 }, (_, i) => CURRENT_YEAR - i)
const COUNTRIES = [...supportedRegions].sort((a, b) => a.label.localeCompare(b.label))
const RATINGS = [5, 6, 7, 8, 9]

// Curated popular streaming networks verified to return rich TMDB catalogs under US watch_region
const POPULAR_NETWORKS: readonly { id: number; name: string }[] = [
    { id: 8, name: "Netflix" },
    { id: 1899, name: "HBO Max" },
    { id: 9, name: "Amazon Prime Video" },
    { id: 337, name: "Disney+" },
    { id: 350, name: "Apple TV+" },
    { id: 15, name: "Hulu" },
    { id: 386, name: "Peacock" },
    { id: 283, name: "Crunchyroll" },
    { id: 43, name: "Starz" },
    { id: 526, name: "AMC+" },
    { id: 583, name: "MGM+" },
]
const POPULAR_NETWORK_ORDER = new Map(POPULAR_NETWORKS.map((n, index) => [n.id, index]))
const POPULAR_NETWORK_NAMES = new Map(POPULAR_NETWORKS.map((n) => [n.id, n.name]))

// Verified popular broadcast & cable TV networks (used via TMDB `with_networks`)
const POPULAR_TV_CHANNELS: readonly { id: number; name: string; logo: string }[] = [
    { id: 19, name: "FOX", logo: "https://image.tmdb.org/t/p/w92/1DSpHrWyOORkL9N2QHX7Adt31mQ.png" },
    { id: 54, name: "Disney Channel", logo: "https://image.tmdb.org/t/p/w92/9AxUB1RdRnm0r5ki8Thb69Jo9Ma.png" },
    { id: 281, name: "Disney Junior", logo: "https://image.tmdb.org/t/p/w92/wlkOIl5YUluIn1VjUF829jau4y4.png" },
    { id: 13, name: "Nickelodeon", logo: "https://image.tmdb.org/t/p/w92/aYkLXz4dxHgOrFNH7Jv7Cpy56Ms.png" },
    { id: 56, name: "Cartoon Network", logo: "https://image.tmdb.org/t/p/w92/c5OC6oVCg6QP4eqzW6XIq17CQjI.png" },
    { id: 49, name: "HBO", logo: "https://image.tmdb.org/t/p/w92/tuomPhY2UtuPTqqFnKMVHvSb724.png" },
    { id: 88, name: "FX", logo: "https://image.tmdb.org/t/p/w92/aexGjtcs42DgRtZh7zOxayiry4J.png" },
    { id: 174, name: "AMC", logo: "https://image.tmdb.org/t/p/w92/pmvRmATOCaDykE6JrVoeYxlFHw3.png" },
    { id: 98, name: "TV Tokyo", logo: "https://image.tmdb.org/t/p/w92/jnuO8pZNEBLEq5YaOP1f5OkmG91.png" },
]

function toProviderLogoUrl(path?: string | null): string | null {
    if (!path || path === "/favicon.svg") return null
    if (path.startsWith("http")) return resizeTmdbImage(path, "w92")
    return `https://image.tmdb.org/t/p/w92${path.startsWith("/") ? path : `/${path}`}`
}

function DiscoverFilter({ name, label, children, disabled }: { name: string; label: ReactNode; children: ReactNode; disabled?: boolean }) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="outline" disabled={disabled} className="discover-filter-trigger" aria-label={`${name}: ${label}`}>
                    <span>{label}</span>
                    <ChevronDownIcon className="size-4 opacity-60" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto" data-lenis-prevent>{children}</DropdownMenuContent>
        </DropdownMenu>
    )
}

// Keep only the latest Discover visit. A new history entry starts with defaults.
let lastVisit: {
    key: string
    mediaKind: MediaKind
    genreIds: number[]
    providerIds: number[]
    tvNetworkIds: number[]
    sortKey: SortKey
    fromYear: number | null
    toYear: number | null
    country: CountryISO3166_1 | null
    minimumRating: number | null
    searchText: string
    page: number
    scrollY: number
} | undefined

export default function Discover() {
    const { t } = useTranslation("common")
    const { key } = useLocation()
    const [saved] = useState(() => lastVisit?.key === key ? lastVisit : undefined)
    const restoreScroll = useRef(saved?.scrollY)
    const tmdb = useTmdb()
    const { region } = useAppSettings()
    const { open } = useMediaDrawer()

    const [mediaKind, setMediaKind] = useState<MediaKind>(saved?.mediaKind ?? "movie")
    const [genreIds, setGenreIds] = useState<number[]>(saved?.genreIds ?? [])
    const [providerIds, setProviderIds] = useState<number[]>(saved?.providerIds ?? [])
    const [tvNetworkIds, setTvNetworkIds] = useState<number[]>(saved?.tvNetworkIds ?? [])
    const [sortKey, setSortKey] = useState<SortKey>(saved?.sortKey ?? "popularity")
    const [fromYear, setFromYear] = useState<number | null>(saved?.fromYear ?? null)
    const [toYear, setToYear] = useState<number | null>(saved?.toYear ?? null)
    const [country, setCountry] = useState<CountryISO3166_1 | null>(saved?.country ?? null)
    const [minimumRating, setMinimumRating] = useState<number | null>(saved?.minimumRating ?? null)
    const [searchText, setSearchText] = useState(saved?.searchText ?? "")
    const [page, setPage] = useState(saved?.page ?? 1)

    const effectiveType: "movie" | "tv" = mediaKind === "movie" ? "movie" : "tv"
    const query = useDebouncedValue(searchText.trim(), 350)
    const searchPending = searchText.trim() !== query

    const [genres, setGenres] = useState<Genre[]>([])
    const [providers, setProviders] = useState<WatchProviderListItem[]>([])

    useLayoutEffect(() => {
        return () => {
            lastVisit = { key, mediaKind, genreIds, providerIds, tvNetworkIds, sortKey, fromYear,
                toYear, country, minimumRating, searchText, page, scrollY: window.scrollY }
        }
    }, [key, mediaKind, genreIds, providerIds, tvNetworkIds, sortKey, fromYear, toYear, country, minimumRating, searchText, page])

    function changeKind(next: MediaKind) {
        if (effectiveType !== (next === "movie" ? "movie" : "tv")) {
            setGenreIds([])
            setProviderIds([])
            setTvNetworkIds([])
        }
        setMediaKind(next)
        setPage(1)
    }

    useEffect(() => {
        let mounted = true
        ;(effectiveType === "movie" ? tmdb.genres.movie_list() : tmdb.genres.tv_list())
            .then((data) => {
                if (mounted) setGenres(data.genres)
            })
            .catch((e) => console.error(e))
        return () => {
            mounted = false
        }
    }, [tmdb, effectiveType])

    useEffect(() => {
        let mounted = true
        ;(effectiveType === "movie" ? tmdb.watch_providers.movie_providers() : tmdb.watch_providers.tv_providers())
            .then((data) => {
                if (!mounted) return
                const curated = data.results
                    .filter((p) => POPULAR_NETWORK_ORDER.has(p.provider_id))
                    .map((p) => ({
                        ...p,
                        provider_name: POPULAR_NETWORK_NAMES.get(p.provider_id) ?? p.provider_name,
                    }))
                    .sort((a, b) => (POPULAR_NETWORK_ORDER.get(a.provider_id) ?? 99) - (POPULAR_NETWORK_ORDER.get(b.provider_id) ?? 99))
                setProviders(curated)
            })
            .catch((e) => console.error(e))
        return () => {
            mounted = false
        }
    }, [tmdb, effectiveType])

    function buildMovieParams(pageOverride?: number): DiscoverMovieParams {
        // Checking multiple genres/providers is meant to broaden results ("any of these"),
        // so both use TMDB's OR (`|`) syntax instead of the default AND (`,`).
        const genrePart = genreIds
        const watchRegion = "US" as CountryISO3166_1

        return {
            page: pageOverride ?? page,
            sort_by: MOVIE_SORT_MAP[sortKey],
            ...(genrePart.length ? { with_genres: genrePart.join("|") } : {}),
            ...(providerIds.length ? { with_watch_providers: providerIds.join("|"), watch_region: watchRegion } : {}),
            ...(sortKey === "rating" ? { "vote_count.gte": 50 } : {}),
            ...(country ? { with_origin_country: country } : {}),
            ...(minimumRating !== null ? { "vote_average.gte": minimumRating } : {}),
            ...(fromYear ? { "primary_release_date.gte": `${fromYear}-01-01` } : {}),
            ...(toYear ? { "primary_release_date.lte": `${toYear}-12-31` } : {}),
        }
    }

    function buildTvParams(pageOverride?: number): DiscoverTVParams {
        const genrePart = mediaKind === "anime" ? [...genreIds, ANIME_GENRE_ID] : genreIds
        const watchRegion = "US" as CountryISO3166_1

        return {
            page: pageOverride ?? page,
            sort_by: TV_SORT_MAP[sortKey],
            with_genres: genrePart.join("|"),
            ...(providerIds.length ? { with_watch_providers: providerIds.join("|"), watch_region: watchRegion } : {}),
            ...(tvNetworkIds.length ? { with_networks: tvNetworkIds.join("|") } : {}),
            ...(sortKey === "rating" ? { "vote_count.gte": 50 } : {}),
            ...(mediaKind === "anime" ? { with_origin_country: ANIME_ORIGIN_COUNTRY } : country ? { with_origin_country: country } : {}),
            ...(minimumRating !== null ? { "vote_average.gte": minimumRating } : {}),
            ...(fromYear ? { "first_air_date.gte": `${fromYear}-01-01` } : {}),
            ...(toYear ? { "first_air_date.lte": `${toYear}-12-31` } : {}),
        }
    }

    function fetchPage(pageOverride?: number) {
        if (query) {
            const params = { query, page: pageOverride ?? page }
            return effectiveType === "movie" ? tmdb.search.movies(params) : tmdb.search.tv_series(params)
        }
        return effectiveType === "movie" ? tmdb.discover.movie(buildMovieParams(pageOverride)) : tmdb.discover.tv(buildTvParams(pageOverride))
    }

    function matchesMinimumRating(item: { vote_average: number }) {
        return minimumRating === null || item.vote_average >= minimumRating
    }

    function matchesResults(item: { vote_average: number; genre_ids: number[]; release_date?: string; first_air_date?: string; origin_country?: string[] }) {
        if (!matchesMinimumRating(item)) return false
        if (!query) return true
        if (mediaKind === "anime" && (!item.genre_ids.includes(ANIME_GENRE_ID) || !item.origin_country?.includes(ANIME_ORIGIN_COUNTRY))) return false
        if (genreIds.length && !genreIds.some((id) => item.genre_ids.includes(id))) return false
        const date = item.release_date ?? item.first_air_date
        const year = date ? Number(date.slice(0, 4)) : 0
        return (!fromYear || year >= fromYear) && (!toYear || (year > 0 && year <= toYear))
    }

    const [results, setResults] = useState<ResultItem[]>([])
    const [totalPages, setTotalPages] = useState(1)
    const [isLoading, setIsLoading] = useState(true)

    useLayoutEffect(() => {
        if (isLoading || restoreScroll.current === undefined) return
        window.scrollTo({ top: restoreScroll.current, behavior: "instant" })
        restoreScroll.current = undefined
    }, [isLoading])

    useEffect(() => {
        if (searchPending) return
        let mounted = true

        // eslint-disable-next-line react-hooks/set-state-in-effect
        setIsLoading(true)
        fetchPage()
            .then((data) => {
                if (!mounted) return
                setResults(data.results.filter(matchesResults).map((item) => ({ ...item, media_kind: effectiveType }) as ResultItem))
                setTotalPages(Math.max(1, Math.min(data.total_pages, 500)))
            })
            .catch((e) => {
                console.error(e)
                if (mounted) {
                    setResults([])
                    setTotalPages(1)
                }
            })
            .finally(() => {
                if (mounted) setIsLoading(false)
            })

        return () => {
            mounted = false
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tmdb, effectiveType, mediaKind, sortKey, region, fromYear, toYear, country, minimumRating, page, query, searchPending, genreIds.join(","), providerIds.join(","), tvNetworkIds.join(",")])

    const [isSurprising, setIsSurprising] = useState(false)

    async function surpriseMe() {
        setIsSurprising(true)
        try {
            const first = await fetchPage(1)
            const cappedPages = Math.max(1, Math.min(first.total_pages, 500))
            const randomPage = cappedPages > 1 ? Math.floor(Math.random() * cappedPages) + 1 : 1
            const pageResult = randomPage === 1 ? first : await fetchPage(randomPage)

            const candidates = pageResult.results.filter(matchesMinimumRating)
            if (!candidates.length) {
                toast.error("No matches for these filters.")
                return
            }

            const pick = candidates[Math.floor(Math.random() * candidates.length)]
            open({ type: effectiveType, id: pick.id })
        } catch (e) {
            console.error(e)
            toast.error("Couldn't find a surprise right now.")
        } finally {
            setIsSurprising(false)
        }
    }

    function toggleGenre(id: number) {
        setGenreIds((prev) => (prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]))
        setPage(1)
    }

    function toggleProvider(id: number) {
        setProviderIds((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]))
        setPage(1)
    }

    function toggleTvNetwork(id: number) {
        if (effectiveType === "movie") {
            changeKind("tv")
            setTvNetworkIds([id])
            setPage(1)
            return
        }
        setTvNetworkIds((prev) => (prev.includes(id) ? prev.filter((n) => n !== id) : [...prev, id]))
        setPage(1)
    }

    const totalNetworksSelected = providerIds.length + tvNetworkIds.length

    const selectedMediaKindOption = MEDIA_KIND_OPTIONS.find((o) => o.value === mediaKind) ?? MEDIA_KIND_OPTIONS[0]
    const sortLabel = SORT_OPTIONS.find((o) => o.value === sortKey)?.label ?? "Popular"
    const countryLabel = COUNTRIES.find(({ value }) => value === country)?.label ?? "Country"
    const yearLabel = fromYear && toYear ? (fromYear === toYear ? String(fromYear) : `${fromYear}–${toYear}`) : fromYear ? `${fromYear}+` : toYear ? `Up to ${toYear}` : "Year"

    return (
        <div className="mx-auto w-full max-w-7xl space-y-6 p-8 discover-page">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-semibold">Discover</h1>
                <Button onClick={surpriseMe} disabled={isSurprising || Boolean(searchText.trim())}>
                    <ShuffleIcon className="size-4" />
                    Surprise me
                </Button>
            </div>

            <div role="search">
                <input
                    className="discover-search"
                    type="search"
                    aria-label="Search titles"
                    placeholder="Search..."
                    value={searchText}
                    onChange={(event) => {
                        setSearchText(event.target.value)
                        setPage(1)
                    }}
                />
            </div>

            <div className="discover-filters" role="group" aria-label="Discover filters">
                <DiscoverFilter name="Content type" label={selectedMediaKindOption.label}>
                    <DropdownMenuRadioGroup value={mediaKind} onValueChange={(value) => {
                        changeKind(value as MediaKind)
                    }}>
                        {MEDIA_KIND_OPTIONS.map(({ value, label }) => <DropdownMenuRadioItem key={value} value={value}>{label}</DropdownMenuRadioItem>)}
                    </DropdownMenuRadioGroup>
                </DiscoverFilter>

                <DiscoverFilter name="Genre" label={genreIds.length ? `Genre (${genreIds.length})` : "Genre"}>
                    {genres.map(({ id, name }) => (
                        <DropdownMenuCheckboxItem key={id} checked={genreIds.includes(id)} onCheckedChange={() => toggleGenre(id)} onSelect={(event) => event.preventDefault()}>
                            {name}
                        </DropdownMenuCheckboxItem>
                    ))}
                </DiscoverFilter>

                <DiscoverFilter name="Sort" label={sortLabel} disabled={Boolean(searchText.trim())}>
                    <DropdownMenuRadioGroup value={sortKey} onValueChange={(value) => {
                        setSortKey(value as SortKey)
                        setPage(1)
                    }}>
                        {SORT_OPTIONS.map(({ value, label }) => <DropdownMenuRadioItem key={value} value={value}>{label}</DropdownMenuRadioItem>)}
                    </DropdownMenuRadioGroup>
                </DiscoverFilter>

                <details
                    className="discover-year"
                    onBlur={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "Escape" && event.currentTarget.open) {
                            event.currentTarget.open = false
                            event.currentTarget.querySelector("summary")?.focus()
                        }
                    }}
                >
                    <summary className="discover-filter-trigger" aria-label={`Year: ${yearLabel}`}>
                        <span>{yearLabel}</span><ChevronDownIcon className="size-4 opacity-60" />
                    </summary>
                    <div className="discover-year-panel">
                        <label>From year<select value={fromYear ?? ""} onChange={(event) => {
                            setFromYear(event.target.value ? Number(event.target.value) : null)
                            setPage(1)
                        }}>
                            <option value="">Any</option>
                            {YEARS.filter((year) => !toYear || year <= toYear).map((year) => <option key={year}>{year}</option>)}
                        </select></label>
                        <label>To year<select value={toYear ?? ""} onChange={(event) => {
                            setToYear(event.target.value ? Number(event.target.value) : null)
                            setPage(1)
                        }}>
                            <option value="">Any</option>
                            {YEARS.filter((year) => !fromYear || year >= fromYear).map((year) => <option key={year}>{year}</option>)}
                        </select></label>
                    </div>
                </details>

                <DiscoverFilter name="Networks" label={totalNetworksSelected ? `Networks (${totalNetworksSelected})` : "Networks"} disabled={Boolean(searchText.trim())}>
                    <div className="px-2 py-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Streaming</div>
                    {providers.map((provider) => {
                        const logoUrl = toProviderLogoUrl(provider.logo_path)
                        return (
                            <DropdownMenuCheckboxItem key={provider.provider_id} checked={providerIds.includes(provider.provider_id)} onCheckedChange={() => toggleProvider(provider.provider_id)} onSelect={(event) => event.preventDefault()}>
                                <span className="inline-flex items-center gap-2.5">
                                    {logoUrl && (
                                        <img
                                            src={logoUrl}
                                            alt=""
                                            className="size-5 shrink-0 rounded object-cover"
                                            loading="lazy"
                                        />
                                    )}
                                    <span>{provider.provider_name}</span>
                                </span>
                            </DropdownMenuCheckboxItem>
                        )
                    })}
                    <div className="mt-1.5 border-t border-white/10 px-2 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">TV Channels</div>
                    {POPULAR_TV_CHANNELS.map((channel) => (
                        <DropdownMenuCheckboxItem key={channel.id} checked={tvNetworkIds.includes(channel.id)} onCheckedChange={() => toggleTvNetwork(channel.id)} onSelect={(event) => event.preventDefault()}>
                            <span className="inline-flex items-center gap-2.5">
                                <span className="flex h-5 w-7 shrink-0 items-center justify-center rounded bg-white/95 p-0.5">
                                    <img
                                        src={channel.logo}
                                        alt=""
                                        className="max-h-full max-w-full object-contain"
                                        loading="lazy"
                                    />
                                </span>
                                <span>{channel.name}</span>
                            </span>
                        </DropdownMenuCheckboxItem>
                    ))}
                </DiscoverFilter>

                {mediaKind === "anime" ? (
                    <Button variant="outline" className="discover-filter-trigger" disabled aria-label="Country: Japan for Anime">Japan</Button>
                ) : (
                    <DiscoverFilter name="Country" label={countryLabel} disabled={Boolean(searchText.trim())}>
                        <DropdownMenuRadioGroup value={country ?? "any"} onValueChange={(value) => {
                            setCountry(value === "any" ? null : value as CountryISO3166_1)
                            setPage(1)
                        }}>
                            <DropdownMenuRadioItem value="any">Any country</DropdownMenuRadioItem>
                            {COUNTRIES.map(({ value, label }) => <DropdownMenuRadioItem key={value} value={value}>{label}</DropdownMenuRadioItem>)}
                        </DropdownMenuRadioGroup>
                    </DiscoverFilter>
                )}

                <DiscoverFilter name="Ratings" label={minimumRating === null ? "Ratings" : `${minimumRating}+ rating`}>
                    <DropdownMenuRadioGroup value={minimumRating?.toString() ?? "any"} onValueChange={(value) => {
                        setMinimumRating(value === "any" ? null : Number(value))
                        setPage(1)
                    }}>
                        <DropdownMenuRadioItem value="any">Any rating</DropdownMenuRadioItem>
                        {RATINGS.map((rating) => <DropdownMenuRadioItem key={rating} value={String(rating)}>{rating}+</DropdownMenuRadioItem>)}
                    </DropdownMenuRadioGroup>
                </DiscoverFilter>
            </div>

            {searchText.trim() && <p className="text-sm text-muted-foreground">Clear search to use Sort, Networks, and Country.</p>}

            {isLoading || searchPending ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7">
                    {Array.from({ length: 21 }).map((_, i) => (
                        <Skeleton key={i} className="aspect-2/3 w-full" />
                    ))}
                </div>
            ) : results.length === 0 ? (
                <Empty>
                    <EmptyHeader>
                        <EmptyTitle>No results</EmptyTitle>
                        <EmptyDescription>{query ? "Try a different title or adjust your filters." : "Try widening your filters."}</EmptyDescription>
                    </EmptyHeader>
                </Empty>
            ) : (
                <>
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7">
                        {results.map((item) => {
                            const isMovie = item.media_kind === "movie"
                            const title = isMovie ? (item as MovieResultItem).title : (item as DiscoverTVResultItem).name
                            const date = isMovie ? (item as MovieResultItem).release_date : (item as DiscoverTVResultItem).first_air_date

                            return (
                                <MediaCard
                                    key={item.id}
                                    title={title}
                                    imagePath={item.poster_path}
                                    imageAlt={title}
                                    id={item.id}
                                    type={item.media_kind}
                                    year={date ? new Date(date).getFullYear() : 0}
                                    rating={item.vote_average}
                                />
                            )
                        })}
                    </div>

                    <div className="flex items-center justify-center gap-4 pt-4">
                        <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                            {t("pagination.previous")}
                        </Button>
                        <span className="text-sm text-muted-foreground">
                            {t("pagination.pageOf", { page, totalPages })}
                        </span>
                        <Button variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                            {t("pagination.next")}
                        </Button>
                    </div>
                </>
            )}
        </div>
    )
}
