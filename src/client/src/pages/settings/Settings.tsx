import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import { Link, useSearchParams } from "react-router-dom"
import i18n from "i18next"
import { toast } from "sonner"
import type { CountryISO3166_1 } from "@lorenzopant/tmdb"
import { Check, Clock, Film, Globe, Monitor, Moon, Palette, PlayCircle, RefreshCcw, RotateCcw, Sun, Trash2, Tv, Volume2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import ConfirmDialog from "@/components/layout/ConfirmDialog.tsx"

import { useAppSettings, supportedLocales, type SupportedLocales } from "@/hooks/use-appsettings"
import { supportedRegions, useTmdb } from "@/hooks/use-tmdb.ts"
import { useHistory } from "@/hooks/use-history.ts"
import { useTheme } from "@/app/providers/theme-provider"
import { useColorTheme, colorThemes } from "@/hooks/use-color-theme"
import { cn } from "@/lib/utils"

const VALID_TABS = ["general", "appearance", "playback", "history"] as const
type SettingsTab = (typeof VALID_TABS)[number]

const NAV_ITEMS: { id: SettingsTab; label: string; icon: typeof Globe }[] = [
    { id: "general", label: "General", icon: Globe },
    { id: "appearance", label: "Appearance", icon: Palette },
    { id: "playback", label: "Playback", icon: PlayCircle },
    { id: "history", label: "Watch History", icon: Clock },
]

export default function Settings() {
    const { t } = useTranslation(["settings", "common"])
    const [searchParams, setSearchParams] = useSearchParams()

    const tabFromUrl = searchParams.get("tab")
    const currentTab: SettingsTab = VALID_TABS.includes(tabFromUrl as SettingsTab) ? (tabFromUrl as SettingsTab) : "general"

    useEffect(() => {
        if (tabFromUrl && !VALID_TABS.includes(tabFromUrl as SettingsTab)) {
            const params = new URLSearchParams(searchParams)
            params.delete("tab")
            setSearchParams(params, { replace: true })
        }
    }, [tabFromUrl, searchParams, setSearchParams])

    const selectTab = (tab: SettingsTab) => {
        const params = new URLSearchParams(searchParams)
        if (tab === "general") {
            params.delete("tab")
        } else {
            params.set("tab", tab)
        }
        setSearchParams(params, { replace: true })
    }

    const { theme, setTheme } = useTheme()
    const { colorTheme, setColorTheme } = useColorTheme()
    const { region, locale, autoplayNext, setLocale, setAutoplayNext, setRegion } = useAppSettings()
    const { clear, history, remove } = useHistory()
    const tmdb = useTmdb()

    const handleLanguageChange = (value: string) => {
        setLocale(value as SupportedLocales)
        i18n.changeLanguage(value).catch((err) => {
            console.error("Failed to change language:", err)
        })
        tmdb.cache?.clear()
    }

    const handleRegionChange = (value: string) => {
        setRegion(value === "global" ? undefined : value as CountryISO3166_1)
        tmdb.cache?.clear()
    }

    const handleClearCache = () => {
        tmdb.cache?.clear()
        try {
            const keysToRemove: string[] = []
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i)
                if (key && key.startsWith("swr:")) keysToRemove.push(key)
            }
            keysToRemove.forEach((key) => localStorage.removeItem(key))
        } catch {
            // ignore storage errors
        }
        toast.success("Cached catalog data cleared.")
    }

    return (
        <section className="mx-auto mt-24 mb-16 min-h-[70vh] max-w-5xl px-4 sm:px-6 lg:px-8">
            {/* Page Header */}
            <header className="mb-8 border-b border-white/10 pb-6">
                <h1 className="text-3xl font-bold tracking-tight text-foreground">{t("title", "Settings")}</h1>
                <p className="mt-1.5 text-sm text-muted-foreground">{t("pageDescription", "Manage your language, region, visual theme, playback behavior, and watch history.")}</p>
            </header>

            <div className="grid grid-cols-1 gap-8 md:grid-cols-[220px_1fr]">
                {/* Sidebar / Mobile Pill Navigation */}
                <nav aria-label="Settings sections" className="flex gap-1.5 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
                    {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                        const active = currentTab === id
                        return (
                            <button
                                key={id}
                                type="button"
                                onClick={() => selectTab(id)}
                                className={cn(
                                    "flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors",
                                    active
                                        ? "bg-white/12 text-foreground shadow-xs"
                                        : "text-muted-foreground hover:bg-white/6 hover:text-foreground"
                                )}
                            >
                                <Icon className={cn("size-4 shrink-0", active ? "text-primary" : "text-muted-foreground")} />
                                <span>{t(`tabs.${id}`, label)}</span>
                                {id === "history" && history.length > 0 && (
                                    <span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                                        {history.length}
                                    </span>
                                )}
                            </button>
                        )
                    })}
                </nav>

                {/* Main Content Area */}
                <div className="min-w-0 space-y-6">
                    {/* ---------------- GENERAL ---------------- */}
                    {currentTab === "general" && (
                        <>
                            <div className="rounded-2xl border border-white/10 bg-card/60 p-6 backdrop-blur-sm">
                                <div className="mb-5">
                                    <h2 className="text-base font-semibold text-foreground">{t("languageRegion.title", "Language & Region")}</h2>
                                    <p className="mt-0.5 text-sm text-muted-foreground">{t("languageRegion.description", "Customize interface language and regional catalog metadata.")}</p>
                                </div>

                                <div className="space-y-5">
                                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                                        <div className="space-y-0.5">
                                            <Label className="text-sm font-medium">{t("languageRegion.display", "Display Language")}</Label>
                                            <p className="text-xs text-muted-foreground">{t("languageRegion.displayDescription", "Used for navigation menus, titles, and synopses when available.")}</p>
                                        </div>

                                        <Select value={locale} onValueChange={handleLanguageChange}>
                                            <SelectTrigger className="w-full sm:w-56">
                                                <SelectValue placeholder="Select language" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectGroup>
                                                    <SelectLabel>Language</SelectLabel>
                                                    {[...supportedLocales]
                                                        .sort((a, b) => a.label.localeCompare(b.label))
                                                        .map((l) => (
                                                            <SelectItem key={l.iso639} value={l.iso639}>
                                                                {l.label}
                                                            </SelectItem>
                                                        ))}
                                                </SelectGroup>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <Separator className="bg-white/8" />

                                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                                        <div className="space-y-0.5">
                                            <Label className="text-sm font-medium">{t("languageRegion.contentRegion", "Content Region")}</Label>
                                            <p className="text-xs text-muted-foreground">{t("languageRegion.contentDescription", "Personalizes release dates, age certifications, and regional listings.")}</p>
                                        </div>

                                        <Select value={region ?? "global"} onValueChange={handleRegionChange}>
                                            <SelectTrigger className="w-full sm:w-56">
                                                <SelectValue placeholder="Select region" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectGroup>
                                                    <SelectLabel>Region</SelectLabel>
                                                    <SelectItem value="global">Global</SelectItem>
                                                    {supportedRegions.map((r) => (
                                                        <SelectItem key={r.value} value={r.value}>
                                                            {r.label}
                                                        </SelectItem>
                                                    ))}
                                                </SelectGroup>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>
                            </div>

                            <div className="rounded-2xl border border-white/10 bg-card/60 p-6 backdrop-blur-sm">
                                <div className="mb-5">
                                    <h2 className="text-base font-semibold text-foreground">Storage &amp; Reset</h2>
                                    <p className="mt-0.5 text-sm text-muted-foreground">Manage locally cached metadata or restore default preferences.</p>
                                </div>

                                <div className="space-y-5">
                                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                                        <div className="space-y-0.5">
                                            <Label className="text-sm font-medium">Clear Cached Data</Label>
                                            <p className="text-xs text-muted-foreground">Refresh movie &amp; show listings without affecting your watch history or settings.</p>
                                        </div>

                                        <Button variant="outline" size="sm" onClick={handleClearCache} className="w-fit">
                                            <RotateCcw className="mr-1.5 size-4" />
                                            Clear Cache
                                        </Button>
                                    </div>

                                    <Separator className="bg-white/8" />

                                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                                        <div className="space-y-0.5">
                                            <Label className="text-sm font-medium">Reset All Preferences</Label>
                                            <p className="text-xs text-muted-foreground">Restore all settings to factory defaults and clear local browser storage.</p>
                                        </div>

                                        <ConfirmDialog
                                            title="Reset all preferences?"
                                            description="This will restore all settings to their default values and clear your local watch history."
                                            onConfirm={() => {
                                                localStorage.clear()
                                                location.reload()
                                            }}
                                            trigger={
                                                <Button variant="destructive" size="sm" className="w-fit">
                                                    <RefreshCcw className="mr-1.5 size-4" />
                                                    Reset Settings
                                                </Button>
                                            }
                                        />
                                    </div>
                                </div>
                            </div>
                        </>
                    )}

                    {/* ---------------- APPEARANCE ---------------- */}
                    {currentTab === "appearance" && (
                        <div className="rounded-2xl border border-white/10 bg-card/60 p-6 backdrop-blur-sm">
                            <div className="mb-6">
                                <h2 className="text-base font-semibold text-foreground">Appearance</h2>
                                <p className="mt-0.5 text-sm text-muted-foreground">Personalize the interface mode and accent color across the app.</p>
                            </div>

                            <div className="space-y-6">
                                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                                    <div className="space-y-0.5">
                                        <Label className="text-sm font-medium">Theme Mode</Label>
                                        <p className="text-xs text-muted-foreground">Choose between light, dark, or match your system preference.</p>
                                    </div>

                                    <div className="inline-flex w-fit shrink-0 gap-1 rounded-xl border border-white/10 bg-black/30 p-1">
                                        {(
                                            [
                                                { value: "light", label: "Light", icon: Sun },
                                                { value: "dark", label: "Dark", icon: Moon },
                                                { value: "system", label: "System", icon: Monitor },
                                            ] as const
                                        ).map(({ value, label, icon: Icon }) => (
                                            <button
                                                key={value}
                                                type="button"
                                                onClick={() => setTheme(value)}
                                                className={cn(
                                                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all",
                                                    theme === value ? "bg-white/15 text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                                                )}
                                            >
                                                <Icon className="size-3.5" />
                                                <span>{label}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <Separator className="bg-white/8" />

                                <div>
                                    <Label className="text-sm font-medium">Accent Color</Label>
                                    <p className="mt-0.5 text-xs text-muted-foreground">Applied to primary buttons, active indicators, and highlights.</p>

                                    <div className="mt-4 flex flex-wrap gap-4">
                                        {colorThemes.map((ct) => {
                                            const active = colorTheme === ct.id
                                            return (
                                                <button
                                                    type="button"
                                                    key={ct.id}
                                                    onClick={() => setColorTheme(ct.id)}
                                                    className="group flex flex-col items-center gap-2"
                                                    title={ct.label}
                                                >
                                                    <div
                                                        className={cn(
                                                            `swatch-${ct.id}`,
                                                            "relative flex size-9 items-center justify-center rounded-full ring-offset-2 ring-offset-background transition-all",
                                                            active ? "scale-110 ring-2 ring-foreground" : "hover:scale-105 hover:ring-2 hover:ring-foreground/40"
                                                        )}
                                                    >
                                                        {active && <Check className="size-4 text-white drop-shadow-sm" />}
                                                    </div>
                                                    <span className={cn("text-xs transition-colors", active ? "font-medium text-foreground" : "text-muted-foreground")}>
                                                        {ct.label}
                                                    </span>
                                                </button>
                                            )
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ---------------- PLAYBACK ---------------- */}
                    {currentTab === "playback" && (
                        <div className="rounded-2xl border border-white/10 bg-card/60 p-6 backdrop-blur-sm">
                            <div className="mb-6">
                                <h2 className="text-base font-semibold text-foreground">Playback</h2>
                                <p className="mt-0.5 text-sm text-muted-foreground">Control how movies and episodes play across the video player.</p>
                            </div>

                            <div className="space-y-5">
                                <div className="flex items-center justify-between gap-4">
                                    <div className="space-y-0.5">
                                        <Label className="text-sm font-medium">Autoplay Next Episode</Label>
                                        <p className="text-xs text-muted-foreground">Automatically start the next episode in a series when the current one ends.</p>
                                    </div>

                                    <Switch checked={autoplayNext} onCheckedChange={setAutoplayNext} />
                                </div>

                                <Separator className="bg-white/8" />

                                <div className="flex items-start gap-3 rounded-xl border border-white/8 bg-white/4 p-4">
                                    <Volume2 className="mt-0.5 size-4 shrink-0 text-primary" />
                                    <div className="space-y-0.5">
                                        <p className="text-sm font-medium text-foreground">Original Audio Priority</p>
                                        <p className="text-xs leading-relaxed text-muted-foreground">
                                            The player automatically selects the original language audio track when available. You can switch dubbing, audio tracks, and subtitles anytime inside the player settings.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ---------------- WATCH HISTORY ---------------- */}
                    {currentTab === "history" && (
                        <div className="rounded-2xl border border-white/10 bg-card/60 p-6 backdrop-blur-sm">
                            <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                                <div>
                                    <h2 className="text-base font-semibold text-foreground">Watch History</h2>
                                    <p className="mt-0.5 text-sm text-muted-foreground">Recently watched movies and episodes saved in this browser.</p>
                                </div>

                                <ConfirmDialog
                                    title="Clear watch history?"
                                    description="All watched titles and saved playback progress will be permanently removed."
                                    onConfirm={clear}
                                    trigger={
                                        <Button variant="destructive" size="sm" disabled={!history.length} className="w-fit">
                                            <Trash2 className="mr-1.5 size-4" />
                                            Clear All
                                        </Button>
                                    }
                                />
                            </div>

                            {!history.length ? (
                                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/12 py-12 text-center">
                                    <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-white/8 text-muted-foreground">
                                        <Clock className="size-5" />
                                    </div>
                                    <p className="text-sm font-medium text-foreground">No watch history yet</p>
                                    <p className="mt-1 max-w-xs text-xs text-muted-foreground">Movies and TV episodes you watch will appear here so you can pick up right where you left off.</p>
                                </div>
                            ) : (
                                <div className="divide-y divide-white/8 overflow-hidden rounded-xl border border-white/10">
                                    {history.map((entry) => {
                                        const isMovie = entry.kind === "movie"
                                        const title = isMovie ? entry.item.title : entry.item.tvshowtitle
                                        const episodeBadge = !isMovie ? `S${entry.item.season_number} · E${entry.item.episode_number}` : null
                                        const href = isMovie ? `/movie/${entry.item.id}` : `/tv/${entry.item.show_id}`
                                        const key = isMovie ? `movie-${entry.item.id}` : `tv-${entry.item.show_id}-${entry.item.season_number}-${entry.item.episode_number}`
                                        const pct = entry.progress && entry.duration && entry.duration > 0 ? Math.min(100, Math.round((entry.progress / entry.duration) * 100)) : null

                                        return (
                                            <div key={key} className="flex items-center justify-between gap-4 bg-black/20 px-4 py-3 transition-colors hover:bg-white/4">
                                                <Link to={href} className="flex min-w-0 flex-1 items-center gap-3">
                                                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/8 text-muted-foreground">
                                                        {isMovie ? <Film className="size-4" /> : <Tv className="size-4" />}
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="truncate text-sm font-medium text-foreground hover:text-primary">{title}</p>
                                                        <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                                                            <span>{isMovie ? "Movie" : episodeBadge}</span>
                                                            {pct !== null && (
                                                                <>
                                                                    <span>·</span>
                                                                    <span>{pct}% watched</span>
                                                                </>
                                                            )}
                                                        </div>
                                                    </div>
                                                </Link>

                                                <ConfirmDialog
                                                    title="Remove from history?"
                                                    description={`Remove "${title}" from your watch history?`}
                                                    onConfirm={() => remove(entry)}
                                                    trigger={
                                                        <Button variant="ghost" size="icon" className="size-8 shrink-0 text-muted-foreground hover:text-destructive" aria-label={`Remove ${title}`}>
                                                            <Trash2 className="size-4" />
                                                        </Button>
                                                    }
                                                />
                                            </div>
                                        )
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </section>
    )
}
