import { useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
    Camera,
    Captions,
    Check,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Clock,
    Expand,
    Globe,
    Keyboard,
    Monitor,
    PictureInPicture2,
    RotateCcw,
    Search,
    Settings,
    SlidersHorizontal,
    Volume2,
    X,
} from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Slider } from "@/components/ui/slider"
import { useMediaWatchContext } from "./providers/MediaWatchProvider"
import { useSubtitles } from "./hooks/useSubtitles"
import { useAudioTracks } from "./hooks/useAudioTracks"
import type { NormalizedSubtitle } from "./types/source.types"
import { normalizeQuality } from "@/lib/strings.utils.ts"
import { getPreferredSource, isDubbedSource, isLk21SubIndoSource, isOriginalSource, qualityScore } from "./utils/playback"
import { languageKey } from "./utils/subtitle-selection"
import { formatTime } from "./utils/time"

type SettingsView =
    | "main"
    | "quality"
    | "subtitles"
    | "subtitle-lang"
    | "subtitle-style"
    | "subtitle-speed"
    | "audio"
    | "server"
    | "playback"
    | "sleep"
    | "shortcuts"

interface PlayerSettingsProps {
    ref: React.RefObject<HTMLDivElement | null>

    playbackRate: number
    onPlaybackRateChange: (rate: number) => void

    qualities: {
        index: number
        height: number
        label: string
    }[]

    currentQuality: number
    autoQualityLabel?: string
    onQualityChange: (level: number) => void

    hlsAudioTracks: {
        index: number
        label: string
        lang?: string
    }[]
    currentAudioTrack: number
    onAudioTrackChange: (trackIndex: number) => void

    isFilled?: boolean
    onToggleVideoFit?: () => void
    isPiP?: boolean
    onTogglePiP?: () => void
    brightness: number
    onBrightnessChange: (value: number) => void
    dimOnPause: boolean
    onDimOnPauseChange: (value: boolean) => void
    autoSkipIntro: boolean
    onAutoSkipIntroChange: (value: boolean) => void
    autoSkipRecap: boolean
    onAutoSkipRecapChange: (value: boolean) => void
    autoSkipCredits: boolean
    onAutoSkipCreditsChange: (value: boolean) => void
    sleepTimer: number | "end" | null
    onSleepTimerChange: (value: number | "end" | null) => void
    onScreenshot: () => void
}

const LANG_TO_COUNTRY: Record<string, string> = {
    // 2-letter ISO-639-1 & regional variants
    af: "za", am: "et", ar: "sa", az: "az", be: "by", bg: "bg", bn: "bd", bs: "ba",
    ca: "es", cs: "cz", cy: "gb-wls", da: "dk", de: "de", el: "gr", en: "gb", "en-us": "us", "en-gb": "gb",
    es: "es", "es-mx": "mx", "es-la": "mx", et: "ee", eu: "es", fa: "ir", fi: "fi", fil: "ph", fr: "fr",
    "fr-ca": "ca", ga: "ie", gd: "gb-sct", gl: "es", gu: "in", ha: "ng", he: "il", hi: "in", hr: "hr",
    ht: "ht", hu: "hu", hy: "am", id: "id", ig: "ng", is: "is", it: "it", iw: "il", ja: "jp", jv: "id",
    ka: "ge", kk: "kz", km: "kh", kn: "in", ko: "kr", ku: "iq", ky: "kg", lb: "lu", lo: "la", lt: "lt",
    lv: "lv", mg: "mg", mi: "nz", mk: "mk", ml: "in", mn: "mn", mr: "in", ms: "my", mt: "mt", my: "mm",
    nb: "no", ne: "np", nl: "nl", nn: "no", no: "no", ny: "mw", pa: "in", pb: "br", pl: "pl", ps: "af",
    pt: "pt", "pt-br": "br", "pt-pt": "pt", ro: "ro", ru: "ru", rw: "rw", sd: "pk", si: "lk", sk: "sk",
    sl: "si", sm: "ws", sn: "zw", so: "so", sq: "al", sr: "rs", st: "ls", su: "id", sv: "se", sw: "ke",
    ta: "in", te: "in", tg: "tj", th: "th", tk: "tm", tl: "ph", tr: "tr", tt: "ru", tw: "gh", uk: "ua",
    ur: "pk", uz: "uz", vi: "vn", xh: "za", yi: "il", yo: "ng", zh: "cn", "zh-cn": "cn", "zh-sg": "sg",
    "zh-tw": "tw", "zh-hk": "hk", zhs: "cn", zht: "tw", zu: "za",
    // 3-letter ISO-639-2 / B & T codes
    afr: "za", alb: "al", amh: "et", ara: "sa", arm: "am", aze: "az", baq: "es", bel: "by", ben: "bd",
    bos: "ba", bul: "bg", bur: "mm", cat: "es", ces: "cz", chi: "cn", cym: "gb-wls", cze: "cz", dan: "dk",
    deu: "de", dut: "nl", ell: "gr", eng: "gb", est: "ee", eus: "es", fas: "ir", fin: "fi", fra: "fr",
    fre: "fr", geo: "ge", ger: "de", gla: "gb-sct", gle: "ie", glg: "es", gre: "gr", guj: "in", hat: "ht",
    hau: "ng", heb: "il", hin: "in", hrv: "hr", hun: "hu", hye: "am", ibo: "ng", ice: "is", ind: "id",
    isl: "is", ita: "it", jav: "id", jpn: "jp", kan: "in", kat: "ge", kaz: "kz", khm: "kh", kin: "rw",
    kir: "kg", kor: "kr", kur: "iq", lao: "la", lav: "lv", lit: "lt", ltz: "lu", mac: "mk", mal: "in",
    mao: "nz", mar: "in", may: "my", mkd: "mk", mlg: "mg", mlt: "mt", mon: "mn", mri: "nz", msa: "my",
    mya: "mm", nep: "np", nld: "nl", nno: "no", nob: "no", nor: "no", nya: "mw", pan: "in", per: "ir",
    pob: "br", pol: "pl", por: "pt", pus: "af", ron: "ro", rum: "ro", rus: "ru", sin: "lk", slk: "sk",
    slo: "sk", slv: "si", smo: "ws", sna: "zw", snd: "pk", som: "so", sot: "ls", spa: "es", sqi: "al",
    srp: "rs", sun: "id", swa: "ke", swe: "se", tam: "in", tel: "in", tgk: "tj", tgl: "ph", tha: "th",
    tuk: "tm", tur: "tr", ukr: "ua", urd: "pk", uzb: "uz", vie: "vn", wel: "gb-wls", xho: "za", yid: "il",
    yor: "ng", zho: "cn", zsm: "my", zul: "za",
    // Common full names (fallback when code is missing/und)
    afrikaans: "za", albanian: "al", amharic: "et", arabic: "sa", arab: "sa", armenian: "am", azerbaijani: "az",
    basque: "es", belarusian: "by", bengali: "bd", bosnian: "ba", brazilian: "br", bulgarian: "bg", burmese: "mm",
    cantonese: "hk", catalan: "es", chinese: "cn", croatian: "hr", czech: "cz", danish: "dk", denmark: "dk",
    dutch: "nl", english: "gb", inggris: "gb", estonian: "ee", farsi: "ir", filipino: "ph", finnish: "fi",
    french: "fr", prancis: "fr", galician: "es", georgian: "ge", german: "de", jerman: "de", greek: "gr",
    yunani: "gr", gujarati: "in", hebrew: "il", hindi: "in", hungarian: "hu", icelandic: "is", indonesian: "id",
    indonesia: "id", irish: "ie", italian: "it", italia: "it", japanese: "jp", jepang: "jp", javanese: "id",
    kannada: "in", kazakh: "kz", khmer: "kh", korean: "kr", korea: "kr", kurdish: "iq", latvian: "lv",
    lithuanian: "lt", macedonian: "mk", malay: "my", melayu: "my", malayalam: "in", maltese: "mt", mandarin: "cn",
    marathi: "in", mongolian: "mn", nepali: "np", norwegian: "no", persian: "ir", polish: "pl", portuguese: "pt",
    punjabi: "in", romanian: "ro", russian: "ru", rusia: "ru", serbian: "rs", sinhala: "lk", slovak: "sk",
    slovenian: "si", somali: "so", spanish: "es", spanyol: "es", sundanese: "id", swahili: "ke", swedish: "se",
    tagalog: "ph", taiwan: "tw", tamil: "in", telugu: "in", thai: "th", turkish: "tr", turki: "tr",
    ukrainian: "ua", urdu: "pk", uzbek: "uz", vietnamese: "vn", vietnam: "vn", welsh: "gb-wls", zulu: "za",
}

function resolveCountryCode(code?: string, name?: string): string | undefined {
    const c = (code || "").toLowerCase().trim().replace(/_/g, "-")
    if (c && LANG_TO_COUNTRY[c]) return LANG_TO_COUNTRY[c]
    const base = c.split("-")[0]
    if (base && LANG_TO_COUNTRY[base]) return LANG_TO_COUNTRY[base]
    const n = (name || "").toLowerCase()
    if (n.includes("brazil") || n.includes("br-pt")) return "br"
    if (n.includes("traditional") || n.includes("taiwan")) return "tw"
    if (n.includes("hong kong") || n.includes("cantonese")) return "hk"
    if (n.includes("latin") || n.includes("mexico")) return "mx"
    for (const word of n.split(/[^a-z]+/)) {
        if (word && LANG_TO_COUNTRY[word]) return LANG_TO_COUNTRY[word]
    }
    return undefined
}

const SUBTITLE_SPEED_PRESETS = [
    { value: 1, labelId: "Normal", labelEn: "Normal" },
    { value: 23.976 / 25, labelId: "Subtitle dimulai terlalu awal · 25 → 23.976 fps", labelEn: "Starts too early · 25 → 23.976 fps" },
    { value: 25 / 23.976, labelId: "Subtitle terlambat · 23.976 → 25 fps", labelEn: "Runs too late · 23.976 → 25 fps" },
    { value: 23.976 / 29.97, labelId: "Subtitle berjalan terlalu cepat · 29.97 → 23.976 fps", labelEn: "Runs too fast · 29.97 → 23.976 fps" },
    { value: 29.97 / 23.976, labelId: "Subtitle terlambat · 23.976 → 29.97 fps", labelEn: "Runs too late · 23.976 → 29.97 fps" },
    { value: 25 / 29.97, labelId: "Subtitle dimulai terlalu cepat · 29.97 → 25 fps", labelEn: "Starts too fast · 29.97 → 25 fps" },
    { value: 29.97 / 25, labelId: "Subtitle terlambat · 25 → 29.97 fps", labelEn: "Runs too late · 25 → 29.97 fps" },
    { value: 23.976 / 24, labelId: "Sedikit terlalu awal · 24 → 23.976 fps", labelEn: "Slightly too early · 24 → 23.976 fps" },
    { value: 24 / 23.976, labelId: "Sedikit terlambat · 23.976 → 24 fps", labelEn: "Slightly too late · 23.976 → 24 fps" },
]

function CountryFlag({ code, name }: { code?: string; name?: string }) {
    const country = resolveCountryCode(code, name)
    if (!country) {
        return (
            <span className="flex h-4 w-6 shrink-0 items-center justify-center rounded-[3px] bg-white/10 text-white/70">
                <Globe className="size-3" />
            </span>
        )
    }
    return (
        <img
            src={`https://flagcdn.com/${country}.svg`}
            alt={country.toUpperCase()}
            loading="lazy"
            decoding="async"
            className="h-4 w-6 shrink-0 rounded-[3px] object-cover shadow-xs ring-1 ring-white/15"
        />
    )
}

function ToggleSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            onClick={() => onChange(!checked)}
            className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:text-white"
        >
            <span className="text-sm font-medium text-white/90">{label}</span>
            <span
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    checked ? "bg-sky-400" : "bg-white/20"
                }`}
            >
                <span
                    className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${
                        checked ? "translate-x-5.5" : "translate-x-0.5"
                    }`}
                />
            </span>
        </button>
    )
}

const SCROLL_CLASS =
    "min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.25)_transparent]"

export function PlayerSettings({
    ref,
    playbackRate,
    onPlaybackRateChange,
    qualities,
    currentQuality,
    autoQualityLabel,
    onQualityChange,
    hlsAudioTracks,
    currentAudioTrack,
    onAudioTrackChange,
    isFilled = false,
    onToggleVideoFit,
    onTogglePiP,
    brightness,
    onBrightnessChange,
    dimOnPause,
    onDimOnPauseChange,
    autoSkipIntro,
    onAutoSkipIntroChange,
    autoSkipRecap,
    onAutoSkipRecapChange,
    autoSkipCredits,
    onAutoSkipCreditsChange,
    sleepTimer,
    onSleepTimerChange,
    onScreenshot,
}: PlayerSettingsProps) {
    const { t, i18n } = useTranslation("player")
    const {
        state,
        selectSource,
        subtitleOffset,
        setSubtitleOffset,
        subtitleSpeed,
        setSubtitleSpeed,
        subtitleStyle,
        setSubtitleStyle,
        uploadSubtitleFile,
    } = useMediaWatchContext()
    const { subtitles, selectedSubtitle, selectSubtitle, subtitleEndTimes, burnedIn, checking, ready, corrections, aligned, requestLanguages, generating, failed } = useSubtitles()
    const { audioTracks, selectedAudioTrack, selectAudioTrack } = useAudioTracks()

    const [open, setOpen] = useState(false)
    const [view, setView] = useState<SettingsView>("main")
    const [expandedSubLangs, setExpandedSubLangs] = useState<Record<string, boolean>>({})
    const [showAllSubLangs, setShowAllSubLangs] = useState<Record<string, boolean>>({})
    const [subSearch, setSubSearch] = useState("")
    const fileInputRef = useRef<HTMLInputElement>(null)

    const sources = useMemo(() => {
        return state.media?.playback.sources ? [...state.media.playback.sources] : []
    }, [state.media?.playback.sources])

    const selectedSource = state.media?.playback.selectedSource
    const originalLanguage = state.media?.originalLanguage

    const preferredOriginalSource = useMemo(() => {
        const originals = sources.filter((s) => isOriginalSource(s, originalLanguage))
        return originals.length > 0 ? getPreferredSource(originals, originalLanguage) : undefined
    }, [sources, originalLanguage])

    const dubbedSources = useMemo(() => {
        const labelCounts: Record<string, number> = {}
        const list: { label: string; displayLabel: string; source: (typeof sources)[number] }[] = []
        for (const source of sources) {
            if (!isDubbedSource(source, originalLanguage)) continue
            const label = source.audioTracks?.[0]?.label?.trim()
            if (!label) continue
            const key = label.toLowerCase()
            labelCounts[key] = (labelCounts[key] || 0) + 1
            const count = labelCounts[key]
            list.push({
                label,
                displayLabel: count > 1 ? `${label} (${count})` : label,
                source,
            })
        }
        return list
    }, [sources, originalLanguage])

    const categorizedServers = useMemo(() => {
        const indexToLetter = (index: number): string => {
            let n = index
            let out = ""
            do {
                out = String.fromCharCode(65 + (n % 26)) + out
                n = Math.floor(n / 26) - 1
            } while (n >= 0)
            return out
        }

        const isSameSource = (a: (typeof sources)[number], b?: (typeof sources)[number]) =>
            Boolean(b && (a === b || a.url === b.url))

        const originals: typeof sources = []
        const subIndos: typeof sources = []
        const dubs: typeof sources = []
        for (const source of sources) {
            if (isDubbedSource(source, originalLanguage)) dubs.push(source)
            else if (isLk21SubIndoSource(source)) subIndos.push(source)
            else originals.push(source)
        }

        const sortByBest = (list: typeof sources) =>
            [...list].sort((a, b) => {
                const qDiff = qualityScore(b.quality) - qualityScore(a.quality)
                if (qDiff !== 0) return qDiff
                return Number(b.type === "hls") - Number(a.type === "hls")
            })

        const origHls4k = sortByBest(originals.filter((s) => s.type === "hls" && qualityScore(s.quality) >= 2160))
        const origFile4k = sortByBest(originals.filter((s) => s.type !== "hls" && qualityScore(s.quality) >= 2160))
        const origHlsHd = sortByBest(originals.filter((s) => s.type === "hls" && qualityScore(s.quality) >= 1080 && qualityScore(s.quality) < 2160))
        const origFileHd = sortByBest(originals.filter((s) => s.type !== "hls" && qualityScore(s.quality) >= 1080 && qualityScore(s.quality) < 2160))
        const origOther = sortByBest(originals.filter((s) => qualityScore(s.quality) < 1080))
        const bestSubIndos = sortByBest(subIndos)
        const bestDubs = sortByBest(dubs)

        const picked: { source: (typeof sources)[number]; role: string; matchAnyDub?: boolean }[] = []
        const usedUrls = new Set<string>()
        const take = (source: (typeof sources)[number] | undefined, role: string, matchAnyDub = false) => {
            if (!source || usedUrls.has(source.url)) return false
            usedUrls.add(source.url)
            picked.push({ source, role, matchAnyDub })
            return true
        }

        const has4kHls = take(origHls4k[0], "HD / 4K")
        if (!has4kHls) {
            take(origHlsHd[0], "HD")
        }

        if (!take(origHls4k[1], "4K (Fast)")) {
            take(origHlsHd.find((s) => !usedUrls.has(s.url)), has4kHls ? "HD" : "HD 2")
        }

        take(origFile4k[0], "High bitrate")

        if (!take(origFile4k[1], "Cloud files")) {
            take(origFileHd[0], "Cloud files")
        }

        take(bestSubIndos[0], "Sub Indo")

        const activeDub = selectedSource && bestDubs.find((d) => isSameSource(d, selectedSource))
        take(activeDub || bestDubs[0], "Dubs", true)

        const remainingOriginals = [...origHlsHd, ...origOther, ...origFileHd, ...origHls4k, ...origFile4k].filter(
            (s) => !usedUrls.has(s.url)
        )
        let backupNum = 1
        for (const s of remainingOriginals) {
            if (backupNum > 2) break
            if (take(s, `Backup ${backupNum}`)) backupNum += 1
        }

        if (selectedSource && !usedUrls.has(selectedSource.url) && !isDubbedSource(selectedSource, originalLanguage)) {
            take(selectedSource, `Backup ${backupNum}`)
        }

        return picked.map(({ source, role, matchAnyDub }, idx) => {
            const q = qualityScore(source.quality)
            const rawQuality = normalizeQuality(source.quality)
            const badgeLabel = matchAnyDub && bestDubs.length > 1 ? `${bestDubs.length} lang` : q >= 2160 ? "4K" : rawQuality
            return {
                source,
                serverName: `Server ${indexToLetter(idx)}`,
                role,
                badgeLabel,
                is4k: !matchAnyDub && q >= 2160,
                isActive: matchAnyDub
                    ? Boolean(selectedSource && isDubbedSource(selectedSource, originalLanguage))
                    : isSameSource(source, selectedSource),
            }
        })
    }, [sources, originalLanguage, selectedSource])

    const localizedLanguageName = useMemo(() => {
        let displayNames: Intl.DisplayNames | null = null
        try {
            displayNames = new Intl.DisplayNames([i18n.language || "en"], { type: "language" })
        } catch {
            displayNames = null
        }
        return (code: string, fallbackLabel: string) => {
            const clean = (code || "").toLowerCase().trim()
            if (displayNames && clean && clean !== "und") {
                try {
                    const name = displayNames.of(clean)
                    if (name) return name.charAt(0).toUpperCase() + name.slice(1)
                } catch {
                    /* fall back to label */
                }
            }
            return fallbackLabel.split(" - ")[0]?.trim() || fallbackLabel || code
        }
    }, [i18n.language])

    const subtitleGroups = useMemo(() => {
        const groups = new Map<string, { key: string; code: string; name: string; tracks: NormalizedSubtitle[] }>()
        for (const sub of subtitles) {
            const key = languageKey(sub) || sub.language?.toLowerCase() || "und"
            const existing = groups.get(key)
            if (existing) {
                existing.tracks.push(sub)
            } else {
                groups.set(key, {
                    key,
                    code: sub.language || key,
                    name: localizedLanguageName(sub.language || key, sub.label),
                    tracks: [sub],
                })
            }
        }
        const preferredOrder = (key: string) => {
            const uiLang = (i18n.language || "en").toLowerCase().split("-")[0]
            if (key === uiLang) return 0
            if (key === "id") return 1
            if (key === "en") return 2
            return 3
        }
        return [...groups.values()].sort((a, b) => {
            const pa = preferredOrder(a.key)
            const pb = preferredOrder(b.key)
            if (pa !== pb) return pa - pb
            return a.name.localeCompare(b.name)
        })
    }, [subtitles, localizedLanguageName, i18n.language])

    const filteredSubtitleGroups = useMemo(() => {
        const q = subSearch.trim().toLowerCase()
        if (!q) return subtitleGroups
        return subtitleGroups.filter(
            (g) =>
                g.name.toLowerCase().includes(q) ||
                g.key.toLowerCase().includes(q) ||
                g.tracks.some((tr) => tr.label.toLowerCase().includes(q))
        )
    }, [subtitleGroups, subSearch])

    const toggleSubLang = (key: string) => {
        setExpandedSubLangs((prev) => ({ ...prev, [key]: !prev[key] }))
    }

    const activeQualitySummary = useMemo(() => {
        if (currentQuality === -1) {
            const autoWord = t("settings.auto", { defaultValue: "Auto" })
            return autoQualityLabel ? `${autoWord} (${autoQualityLabel})` : autoWord
        }
        return qualities.find((q) => q.index === currentQuality)?.label || t("settings.auto", { defaultValue: "Auto" })
    }, [currentQuality, autoQualityLabel, qualities, t])

    const activeSubtitleSummary = useMemo(() => {
        if (!selectedSubtitle) return t("selectors.subtitlesOff", { defaultValue: "Off" })
        if (selectedSubtitle.url.startsWith("uploaded:")) return selectedSubtitle.label
        const key = languageKey(selectedSubtitle)
        return localizedLanguageName(selectedSubtitle.language || key, selectedSubtitle.label)
    }, [selectedSubtitle, t, localizedLanguageName])

    const activeAudioSummary = useMemo(() => {
        if (hlsAudioTracks.length > 0 && currentAudioTrack >= 0) {
            return hlsAudioTracks.find((a) => a.index === currentAudioTrack)?.label || t("settings.original", { defaultValue: "Original" })
        }
        if (selectedSource && isDubbedSource(selectedSource, originalLanguage)) {
            return selectedSource.audioTracks?.[0]?.label || t("settings.dubs", { defaultValue: "Dubbing" })
        }
        if (selectedAudioTrack) {
            return selectedAudioTrack.label || selectedAudioTrack.language
        }
        return t("settings.original", { defaultValue: "Original" })
    }, [hlsAudioTracks, currentAudioTrack, selectedSource, originalLanguage, selectedAudioTrack, t])

    const activeServerSummary = useMemo(() => {
        const active = categorizedServers.find((s) => s.isActive)
        return active ? `${active.serverName} · ${active.role}` : "Server A"
    }, [categorizedServers])

    const viewTitle: Record<SettingsView, string> = {
        main: t("settings.title", { defaultValue: "Settings" }),
        quality: t("settings.tabs.quality", { defaultValue: "Quality" }),
        subtitles: t("settings.tabs.subtitles", { defaultValue: "Subtitles" }),
        "subtitle-lang": t("settings.tabs.subtitles", { defaultValue: "Subtitles" }),
        "subtitle-style": t("settings.subtitleStyleTitle", { defaultValue: "Subtitle Style" }),
        "subtitle-speed": t("settings.subtitleSpeedTitle", { defaultValue: "Subtitle Speed" }),
        audio: t("settings.tabs.audio", { defaultValue: "Audio" }),
        server: t("settings.tabs.source", { defaultValue: "Server" }),
        playback: t("settings.playback", { defaultValue: "Playback" }),
        sleep: t("settings.sleepTimer", { defaultValue: "Sleep timer" }),
        shortcuts: t("settings.keyboardShortcuts", { defaultValue: "Keyboard shortcuts" }),
    }

    const goBack = () => {
        if (view === "subtitle-lang" || view === "subtitle-style" || view === "subtitle-speed") {
            setView("subtitles")
        } else {
            setView("main")
        }
    }

    const handleOpenChange = (nextOpen: boolean) => {
        setOpen(nextOpen)
        if (!nextOpen) {
            setView("main")
            setSubSearch("")
            setExpandedSubLangs({})
            setShowAllSubLangs({})
        }
    }

    const openSubtitles = () => {
        requestLanguages()
        setView("subtitles")
    }

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        e.target.value = ""
        if (!file) return
        await uploadSubtitleFile(file)
    }

    const sleepTimerLabel =
        sleepTimer === null
            ? null
            : sleepTimer === "end"
              ? t("settings.sleepEndOfVideo", { defaultValue: "End of video" })
              : t("settings.sleepMinutes", { count: sleepTimer, defaultValue: `${sleepTimer} min` })

    const isIndonesian = (i18n.language || "").toLowerCase().startsWith("id")

    return (
        <Popover open={open} onOpenChange={handleOpenChange}>
            <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" className="text-white hover:bg-white/20" title={t("controls.settings")}>
                    <Settings className="h-5 w-5" />
                </Button>
            </PopoverTrigger>
            <PopoverContent
                ref={ref}
                side="top"
                align="end"
                sideOffset={48}
                alignOffset={-140}
                collisionPadding={16}
                className="z-50 flex max-h-[min(500px,calc(100dvh-7.5rem))] w-[min(350px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#162136]/95 p-0 text-white shadow-2xl backdrop-blur-xl"
            >
                <input ref={fileInputRef} type="file" accept=".srt,.vtt" className="hidden" onChange={handleFileUpload} />

                {/* Fixed Header */}
                <div className="flex shrink-0 items-center justify-between px-4 pt-3.5 pb-2.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                        {view !== "main" && (
                            <button
                                type="button"
                                onClick={goBack}
                                className="-ml-1.5 flex size-7 shrink-0 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                                aria-label="Back"
                            >
                                <ChevronLeft className="size-5" />
                            </button>
                        )}
                        <h3 className="truncate text-base font-bold tracking-tight text-white">{viewTitle[view]}</h3>
                    </div>
                    <button
                        type="button"
                        onClick={() => handleOpenChange(false)}
                        className="flex size-7 shrink-0 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                        aria-label="Close"
                    >
                        <X className="size-4.5" />
                    </button>
                </div>

                {/* MAIN MENU */}
                {view === "main" && (
                    <div className={`${SCROLL_CLASS} px-3.5 pb-3.5`}>
                        {/* 2x2 Quick Tiles */}
                        <div className="mb-2.5 grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={() => setView("quality")}
                                className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.12]"
                            >
                                <Monitor className="size-4.5 shrink-0 text-white/85" />
                                <div className="min-w-0">
                                    <div className="text-[11px] font-medium text-white/55">{t("settings.tabs.quality", { defaultValue: "Quality" })}</div>
                                    <div className="truncate text-xs font-bold text-white">{activeQualitySummary}</div>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={openSubtitles}
                                className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.12]"
                            >
                                <Captions className="size-4.5 shrink-0 text-white/85" />
                                <div className="min-w-0">
                                    <div className="text-[11px] font-medium text-white/55">{t("settings.tabs.subtitles", { defaultValue: "Subtitles" })}</div>
                                    <div className="truncate text-xs font-bold text-white">{activeSubtitleSummary}</div>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => setView("audio")}
                                className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.12]"
                            >
                                <Volume2 className="size-4.5 shrink-0 text-white/85" />
                                <div className="min-w-0">
                                    <div className="text-[11px] font-medium text-white/55">{t("settings.tabs.audio", { defaultValue: "Audio" })}</div>
                                    <div className="truncate text-xs font-bold text-white">{activeAudioSummary}</div>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => setView("server")}
                                className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.12]"
                            >
                                <SlidersHorizontal className="size-4.5 shrink-0 text-white/85" />
                                <div className="min-w-0">
                                    <div className="text-[11px] font-medium text-white/55">{t("settings.tabs.source", { defaultValue: "Server" })}</div>
                                    <div className="truncate text-xs font-bold text-white">{activeServerSummary}</div>
                                </div>
                            </button>
                        </div>

                        {/* Action Rows */}
                        <div className="space-y-0.5">
                            <button
                                type="button"
                                onClick={() => setView("playback")}
                                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2.5 text-sm font-semibold text-white/90 transition-colors hover:bg-white/10"
                            >
                                <span className="flex items-center gap-3">
                                    <SlidersHorizontal className="size-4.5 text-white/80" />
                                    {t("settings.playbackSettings", { defaultValue: "Playback settings" })}
                                </span>
                                <ChevronRight className="size-4 text-white/45" />
                            </button>

                            <button
                                type="button"
                                onClick={() => setView("sleep")}
                                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2.5 text-sm font-semibold text-white/90 transition-colors hover:bg-white/10"
                            >
                                <span className="flex items-center gap-3">
                                    <Clock className="size-4.5 text-white/80" />
                                    {t("settings.sleepTimer", { defaultValue: "Sleep timer" })}
                                </span>
                                <span className="flex items-center gap-1.5">
                                    {sleepTimerLabel && <span className="text-xs font-medium text-sky-300">{sleepTimerLabel}</span>}
                                    <ChevronRight className="size-4 text-white/45" />
                                </span>
                            </button>

                            {onTogglePiP && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        onTogglePiP()
                                        handleOpenChange(false)
                                    }}
                                    className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-sm font-semibold text-white/90 transition-colors hover:bg-white/10"
                                >
                                    <PictureInPicture2 className="size-4.5 text-white/80" />
                                    {t("settings.pip", { defaultValue: "Picture in Picture" })}
                                </button>
                            )}

                            <button
                                type="button"
                                onClick={() => {
                                    onScreenshot()
                                    handleOpenChange(false)
                                }}
                                className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-sm font-semibold text-white/90 transition-colors hover:bg-white/10"
                            >
                                <Camera className="size-4.5 text-white/80" />
                                {t("settings.screenshot", { defaultValue: "Screenshot" })}
                            </button>

                            <button
                                type="button"
                                onClick={() => setView("shortcuts")}
                                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2.5 text-sm font-semibold text-white/90 transition-colors hover:bg-white/10"
                            >
                                <span className="flex items-center gap-3">
                                    <Keyboard className="size-4.5 text-white/80" />
                                    {t("settings.keyboardShortcuts", { defaultValue: "Keyboard shortcuts" })}
                                </span>
                                <ChevronRight className="size-4 text-white/45" />
                            </button>
                        </div>
                    </div>
                )}

                {/* QUALITY SUB-VIEW */}
                {view === "quality" && (
                    <div className={`${SCROLL_CLASS} space-y-1 px-3 pb-3`}>
                        <button
                            type="button"
                            onClick={() => onQualityChange(-1)}
                            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                currentQuality === -1 ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                            }`}
                        >
                            <span className="flex size-4 shrink-0 items-center justify-center">
                                {currentQuality === -1 && <Check className="size-4 text-sky-400" />}
                            </span>
                            <span>
                                {autoQualityLabel
                                    ? `${t("settings.auto", { defaultValue: "Auto" })} (${autoQualityLabel})`
                                    : t("settings.auto", { defaultValue: "Auto" })}
                            </span>
                        </button>
                        {qualities.map((quality) => (
                            <button
                                key={quality.index}
                                type="button"
                                onClick={() => onQualityChange(quality.index)}
                                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                    currentQuality === quality.index ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                }`}
                            >
                                <span className="flex size-4 shrink-0 items-center justify-center">
                                    {currentQuality === quality.index && <Check className="size-4 text-sky-400" />}
                                </span>
                                <span>{quality.label}</span>
                            </button>
                        ))}
                    </div>
                )}

                {/* SERVER SUB-VIEW */}
                {view === "server" && (
                    <div className={`${SCROLL_CLASS} space-y-1 px-3 pb-3`}>
                        {categorizedServers.map(({ source, serverName, role, badgeLabel, is4k, isActive }, idx) => (
                            <button
                                key={`${source.provider.id}-${idx}`}
                                type="button"
                                onClick={() => selectSource(source)}
                                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition-colors ${
                                    isActive ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                }`}
                            >
                                <div className="flex min-w-0 items-center gap-2.5">
                                    <span className="flex size-4 shrink-0 items-center justify-center">
                                        {isActive && <Check className="size-4 text-sky-400" />}
                                    </span>
                                    <span className="truncate text-sm font-semibold">
                                        {serverName}
                                        <span className="mx-1.5 text-white/40">·</span>
                                        <span className={isActive ? "text-white" : "text-white/85"}>{role}</span>
                                    </span>
                                </div>
                                <Badge
                                    variant="outline"
                                    className={`shrink-0 py-0 text-[10px] ${
                                        is4k
                                            ? "border-sky-400/50 bg-sky-400/20 text-sky-300"
                                            : "border-white/20 bg-white/5 text-white/75"
                                    }`}
                                >
                                    {badgeLabel}
                                </Badge>
                            </button>
                        ))}
                    </div>
                )}

                {/* AUDIO SUB-VIEW */}
                {view === "audio" && (
                    <div className={`${SCROLL_CLASS} space-y-3 px-3 pb-3`}>
                        {hlsAudioTracks.length > 0 && (
                            <div className="space-y-1">
                                {hlsAudioTracks.map((track) => (
                                    <button
                                        key={track.index}
                                        type="button"
                                        onClick={() => onAudioTrackChange(track.index)}
                                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                            currentAudioTrack === track.index ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                        }`}
                                    >
                                        <span className="flex size-4 shrink-0 items-center justify-center">
                                            {currentAudioTrack === track.index && <Check className="size-4 text-sky-400" />}
                                        </span>
                                        <span>{track.label}</span>
                                    </button>
                                ))}
                            </div>
                        )}

                        {dubbedSources.length > 0 && (
                            <div className="space-y-1">
                                <p className="px-2 pb-1 text-xs font-semibold text-white/50">
                                    {t("settings.dubs", { defaultValue: "Dubbing" })}
                                </p>
                                {preferredOriginalSource && (
                                    <button
                                        type="button"
                                        onClick={() => selectSource(preferredOriginalSource)}
                                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                            selectedSource && isOriginalSource(selectedSource, originalLanguage)
                                                ? "bg-white/15 text-white"
                                                : "text-white/80 hover:bg-white/10"
                                        }`}
                                    >
                                        <span className="flex items-center gap-2.5">
                                            <span className="flex size-4 shrink-0 items-center justify-center">
                                                {selectedSource && isOriginalSource(selectedSource, originalLanguage) && <Check className="size-4 text-sky-400" />}
                                            </span>
                                            <span>{t("settings.original", { defaultValue: "Original" })}</span>
                                        </span>
                                        <Badge variant="outline" className="border-white/20 py-0 text-[10px] text-white/70">
                                            {normalizeQuality(preferredOriginalSource.quality)}
                                        </Badge>
                                    </button>
                                )}
                                {dubbedSources.map(({ displayLabel, source }, idx) => {
                                    const isSelected = Boolean(selectedSource && (selectedSource === source || selectedSource.url === source.url))
                                    return (
                                        <button
                                            key={`dub-${displayLabel}-${idx}`}
                                            type="button"
                                            onClick={() => selectSource(source)}
                                            className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                                isSelected ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                            }`}
                                        >
                                            <span className="flex items-center gap-2.5">
                                                <span className="flex size-4 shrink-0 items-center justify-center">
                                                    {isSelected && <Check className="size-4 text-sky-400" />}
                                                </span>
                                                <span>{displayLabel}</span>
                                            </span>
                                            <Badge variant="outline" className="border-white/20 py-0 text-[10px] text-white/70">
                                                {normalizeQuality(source.quality)}
                                            </Badge>
                                        </button>
                                    )
                                })}
                            </div>
                        )}

                        {hlsAudioTracks.length === 0 && dubbedSources.length === 0 && audioTracks.length > 0 && (
                            <div className="space-y-1">
                                {audioTracks.map((track, idx) => (
                                    <button
                                        key={`${track.language}-${idx}`}
                                        type="button"
                                        onClick={() => selectAudioTrack(track)}
                                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                            selectedAudioTrack?.language === track.language ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                        }`}
                                    >
                                        <span className="flex size-4 shrink-0 items-center justify-center">
                                            {selectedAudioTrack?.language === track.language && <Check className="size-4 text-sky-400" />}
                                        </span>
                                        <span>{track.label || track.language}</span>
                                    </button>
                                ))}
                            </div>
                        )}

                        {hlsAudioTracks.length === 0 && dubbedSources.length === 0 && audioTracks.length === 0 && (
                            <div className="p-4 text-center text-sm text-white/50">{t("settings.noAudioTracks")}</div>
                        )}
                    </div>
                )}

                {/* SUBTITLES MAIN SUB-VIEW */}
                {view === "subtitles" && (
                    <div className={`${SCROLL_CLASS} px-3.5 pb-3.5`}>
                        {burnedIn && <p className="mb-2 text-xs text-white/65">{t("selectors.burnedInHint")}</p>}

                        {/* Timing Controls */}
                        <div className="mb-2.5">
                            <div className="mb-1.5 text-xs font-semibold text-white/55">{t("settings.timing", { defaultValue: "Timing" })}</div>
                            <div className="grid grid-cols-5 items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setSubtitleOffset(Number((subtitleOffset - 5).toFixed(1)))}
                                    className="rounded-full border border-white/15 bg-white/[0.07] py-1.5 text-center text-xs font-semibold text-white hover:bg-white/15"
                                >
                                    -5s
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSubtitleOffset(Number((subtitleOffset - 0.5).toFixed(1)))}
                                    className="rounded-full border border-white/15 bg-white/[0.07] py-1.5 text-center text-xs font-semibold text-white hover:bg-white/15"
                                >
                                    -0.5
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSubtitleOffset(0)}
                                    className="rounded-full py-1.5 text-center text-xs font-bold text-white tabular-nums hover:bg-white/10"
                                    title={t("settings.reset", { defaultValue: "Reset" })}
                                >
                                    {subtitleOffset > 0 ? `+${subtitleOffset.toFixed(1)}s` : `${subtitleOffset.toFixed(1)}s`}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSubtitleOffset(Number((subtitleOffset + 0.5).toFixed(1)))}
                                    className="rounded-full border border-white/15 bg-white/[0.07] py-1.5 text-center text-xs font-semibold text-white hover:bg-white/15"
                                >
                                    +0.5
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSubtitleOffset(Number((subtitleOffset + 5).toFixed(1)))}
                                    className="rounded-full border border-white/15 bg-white/[0.07] py-1.5 text-center text-xs font-semibold text-white hover:bg-white/15"
                                >
                                    +5s
                                </button>
                            </div>
                        </div>

                        {/* Style / Speed / Upload Pills */}
                        <div className="mb-3 flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setView("subtitle-style")}
                                className="rounded-full border border-white/15 bg-white/[0.07] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/15"
                            >
                                {t("settings.subtitleStyle", { defaultValue: "Style" })}
                            </button>
                            <button
                                type="button"
                                onClick={() => setView("subtitle-speed")}
                                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                                    subtitleSpeed !== 1
                                        ? "border-sky-400/50 bg-sky-400/20 text-sky-200"
                                        : "border-white/15 bg-white/[0.07] text-white hover:bg-white/15"
                                }`}
                            >
                                {t("settings.subtitleSpeed", { defaultValue: "Speed" })}
                            </button>
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="rounded-full border border-white/15 bg-white/[0.07] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/15"
                            >
                                {t("settings.subtitleUpload", { defaultValue: "Upload" })}
                            </button>
                        </div>

                        {/* Off button */}
                        <button
                            type="button"
                            onClick={() => selectSubtitle(undefined)}
                            className={`mb-2.5 flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                !selectedSubtitle ? "bg-white/15 text-white" : "bg-white/[0.05] text-white/80 hover:bg-white/10"
                            }`}
                        >
                            <span className="flex size-4 shrink-0 items-center justify-center">
                                {!selectedSubtitle && <Check className="size-4 text-sky-400" />}
                            </span>
                            <span>{burnedIn ? t("selectors.burnedInOnly") : t("selectors.subtitlesOff")}</span>
                        </button>

                        {/* Uploaded subtitle active row */}
                        {selectedSubtitle?.url.startsWith("uploaded:") && (
                            <div className="mb-2.5 flex items-center gap-2.5 rounded-xl bg-sky-400/15 px-3 py-2 text-xs font-semibold text-sky-200">
                                <Check className="size-4 shrink-0 text-sky-400" />
                                <span className="truncate">{selectedSubtitle.label}</span>
                            </div>
                        )}

                        {/* Search language */}
                        {subtitleGroups.length > 0 && (
                            <div className="relative mb-2">
                                <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-white/45" />
                                <input
                                    type="text"
                                    value={subSearch}
                                    onChange={(e) => setSubSearch(e.target.value)}
                                    placeholder={t("settings.findLanguage", {
                                        count: subtitleGroups.length,
                                        defaultValue: `Find a language (${subtitleGroups.length})`,
                                    })}
                                    className="w-full rounded-full border border-white/15 bg-white/[0.05] py-1.5 pr-3 pl-8 text-xs text-white placeholder:text-white/45 focus:border-sky-400/60 focus:outline-none"
                                />
                            </div>
                        )}

                        {/* Grouped language inline accordion list with SVG flags */}
                        <div className="space-y-1">
                            {checking && <p className="px-2 py-2 text-xs text-white/55">{t("selectors.checking")}</p>}
                            {!checking && ready && subtitles.length === 0 && (
                                <p className="px-2 py-2 text-xs text-white/55">{t("selectors.noMatch")}</p>
                            )}
                            {filteredSubtitleGroups.map((group) => {
                                const hasActive = group.tracks.some((tr) => tr.url === selectedSubtitle?.url)
                                const isExpanded = Boolean(expandedSubLangs[group.key])
                                const showAll = Boolean(showAllSubLangs[group.key])
                                const visibleTracks = showAll ? group.tracks : group.tracks.slice(0, 5)
                                const hiddenCount = group.tracks.length - visibleTracks.length

                                return (
                                    <div key={group.key}>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (group.tracks.length === 1) {
                                                    selectSubtitle(group.tracks[0])
                                                } else {
                                                    toggleSubLang(group.key)
                                                }
                                            }}
                                            className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2.5 text-left transition-colors ${
                                                hasActive && !isExpanded ? "bg-white/15 text-white" : "text-white/95 hover:bg-white/10"
                                            }`}
                                        >
                                            <span className="flex min-w-0 items-center gap-3">
                                                <CountryFlag code={group.code} name={group.name} />
                                                <span className="truncate text-sm font-bold">{group.name}</span>
                                            </span>
                                            <span className="flex shrink-0 items-center gap-1.5 text-xs text-white/55">
                                                {hasActive && group.tracks.length === 1 && <Check className="size-4 text-sky-400" />}
                                                {group.tracks.length > 1 && (
                                                    <>
                                                        <span className="tabular-nums">{group.tracks.length}</span>
                                                        {isExpanded ? (
                                                            <ChevronDown className="size-4 text-white/60" />
                                                        ) : (
                                                            <ChevronRight className="size-4 text-white/45" />
                                                        )}
                                                    </>
                                                )}
                                            </span>
                                        </button>

                                        {isExpanded && group.tracks.length > 1 && (
                                            <div className="mt-1 mb-2 ml-3 space-y-1 border-l border-white/15 pl-3">
                                                {visibleTracks.map((sub, idx) => {
                                                    const active = selectedSubtitle?.url === sub.url
                                                    const rawLabel = sub.label || `${group.name} #${idx + 1}`
                                                    const detailPart = rawLabel.includes(" - ")
                                                        ? rawLabel.split(" - ").slice(1).join(" - ").trim()
                                                        : rawLabel
                                                    const sourceKind =
                                                        detailPart.match(/\b(WEB-DL|WEBRip|BluRay|BDRip|BRRip|HDTV|DVDRip|REMUX|IMAX|HDRip)\b/i)?.[1] ||
                                                        (sub.url === "generate:transcribe"
                                                            ? "AI"
                                                            : isIndonesian
                                                              ? "Sumber subtitle"
                                                              : "Subtitle source")
                                                    const statusBadge =
                                                        aligned.has(sub.url) && !corrections.has(sub.url)
                                                            ? { text: t("selectors.inSync"), tone: "bg-emerald-500/20 text-emerald-300" }
                                                            : corrections.has(sub.url)
                                                              ? { text: t("selectors.autoSynced"), tone: "bg-emerald-500/20 text-emerald-300" }
                                                              : sub.match === "release_match"
                                                                ? { text: t("selectors.releaseMatch", "Matching release"), tone: "bg-sky-500/20 text-sky-200" }
                                                                : sub.match === "fps_match"
                                                                  ? { text: t("selectors.fpsMatch", "Matching FPS"), tone: "bg-white/10 text-white/75" }
                                                                  : { text: isIndonesian ? "Belum diuji" : "Untested", tone: "bg-white/10 text-white/70" }

                                                    return (
                                                        <button
                                                            key={sub.url}
                                                            type="button"
                                                            onClick={() => selectSubtitle(sub)}
                                                            className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                                                                active ? "bg-white/15 text-white" : "text-white/90 hover:bg-white/10"
                                                            }`}
                                                        >
                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex items-center gap-1.5">
                                                                    {active && <Check className="size-3.5 shrink-0 text-sky-400" />}
                                                                    <span className="truncate text-xs font-bold text-white">
                                                                        {sourceKind}
                                                                    </span>
                                                                </div>
                                                                <div className="truncate text-[11px] text-white/55">
                                                                    {detailPart}
                                                                    {subtitleEndTimes.has(sub.url)
                                                                        ? ` · ${formatTime(subtitleEndTimes.get(sub.url)!)}`
                                                                        : ""}
                                                                </div>
                                                                {sub.url === "generate:transcribe" && (
                                                                    <div className="text-[10px] text-sky-300">
                                                                        {active && generating
                                                                            ? t("states.loading")
                                                                            : active && failed
                                                                              ? t("selectors.transcriptionError")
                                                                              : "AI"}
                                                                    </div>
                                                                )}
                                                            </div>
                                                            <span
                                                                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusBadge.tone}`}
                                                            >
                                                                {statusBadge.text}
                                                            </span>
                                                        </button>
                                                    )
                                                })}

                                                {hiddenCount > 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowAllSubLangs((prev) => ({ ...prev, [group.key]: true }))}
                                                        className="px-2.5 py-1.5 text-xs font-bold text-sky-300 transition-colors hover:text-sky-200"
                                                    >
                                                        {isIndonesian ? `Tampilkan ${hiddenCount} lainnya` : `Show ${hiddenCount} more`}
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                )}

                {/* SUBTITLE STYLE SUB-VIEW */}
                {view === "subtitle-style" && (
                    <div className={`${SCROLL_CLASS} space-y-4 px-4 pb-4`}>
                        <div>
                            <div className="mb-2 text-xs font-semibold text-white/55">{t("settings.fontSize", { defaultValue: "Font size" })}</div>
                            <div className="grid grid-cols-4 gap-1.5">
                                {(
                                    [
                                        { id: "sm", label: t("settings.sizeSmall", { defaultValue: "Small" }) },
                                        { id: "md", label: t("settings.sizeMedium", { defaultValue: "Normal" }) },
                                        { id: "lg", label: t("settings.sizeLarge", { defaultValue: "Large" }) },
                                        { id: "xl", label: t("settings.sizeXLarge", { defaultValue: "XL" }) },
                                    ] as const
                                ).map((opt) => (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => setSubtitleStyle({ ...subtitleStyle, fontSize: opt.id })}
                                        className={`rounded-full py-1.5 text-xs font-bold transition-colors ${
                                            subtitleStyle.fontSize === opt.id
                                                ? "bg-white text-[#162136]"
                                                : "border border-white/15 bg-white/[0.06] text-white/85 hover:bg-white/15"
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div>
                            <div className="mb-2 text-xs font-semibold text-white/55">{t("settings.textColor", { defaultValue: "Text color" })}</div>
                            <div className="flex items-center gap-2.5">
                                {["#ffffff", "#fde047", "#38bdf8", "#4ade80"].map((hex) => (
                                    <button
                                        key={hex}
                                        type="button"
                                        onClick={() => setSubtitleStyle({ ...subtitleStyle, color: hex })}
                                        className={`size-8 rounded-full border-2 transition-transform ${
                                            subtitleStyle.color === hex ? "scale-110 border-sky-400" : "border-white/25"
                                        }`}
                                        style={{ backgroundColor: hex }}
                                        aria-label={hex}
                                    />
                                ))}
                            </div>
                        </div>

                        <div>
                            <div className="mb-2 text-xs font-semibold text-white/55">
                                {t("settings.bgOpacity", { defaultValue: "Background opacity" })}
                            </div>
                            <div className="grid grid-cols-4 gap-1.5">
                                {[0, 40, 75, 100].map((op) => (
                                    <button
                                        key={op}
                                        type="button"
                                        onClick={() => setSubtitleStyle({ ...subtitleStyle, bgOpacity: op })}
                                        className={`rounded-full py-1.5 text-xs font-bold transition-colors ${
                                            subtitleStyle.bgOpacity === op
                                                ? "bg-white text-[#162136]"
                                                : "border border-white/15 bg-white/[0.06] text-white/85 hover:bg-white/15"
                                        }`}
                                    >
                                        {op}%
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                )}

                {/* SUBTITLE SPEED SUB-VIEW */}
                {view === "subtitle-speed" && (
                    <div className={`${SCROLL_CLASS} space-y-1 px-3 pb-3`}>
                        {SUBTITLE_SPEED_PRESETS.map((preset) => {
                            const active = Math.abs(subtitleSpeed - preset.value) < 0.0005
                            return (
                                <button
                                    key={preset.labelEn}
                                    type="button"
                                    onClick={() => setSubtitleSpeed(preset.value)}
                                    className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs leading-snug font-semibold transition-colors ${
                                        active ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                    }`}
                                >
                                    <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">
                                        {active && <Check className="size-4 text-sky-400" />}
                                    </span>
                                    <span>{isIndonesian ? preset.labelId : preset.labelEn}</span>
                                </button>
                            )
                        })}
                    </div>
                )}

                {/* PLAYBACK SETTINGS SUB-VIEW */}
                {view === "playback" && (
                    <div className={`${SCROLL_CLASS} space-y-4 px-3.5 pb-4`}>
                        {/* Playback Speed Pills */}
                        <div>
                            <div className="mb-2 text-xs font-semibold text-white/55">
                                {t("settings.playbackSpeed", { defaultValue: "Playback speed" })}
                            </div>
                            <div className="grid grid-cols-5 gap-1.5">
                                {[0.25, 0.5, 1, 1.5, 2].map((speed) => (
                                    <button
                                        key={speed}
                                        type="button"
                                        onClick={() => onPlaybackRateChange(speed)}
                                        className={`rounded-full py-1.5 text-center text-xs font-bold transition-colors ${
                                            playbackRate === speed
                                                ? "bg-white text-[#162136]"
                                                : "border border-white/15 bg-white/[0.06] text-white/85 hover:bg-white/15"
                                        }`}
                                    >
                                        {speed}x
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Zoom to fill */}
                        {onToggleVideoFit && (
                            <button
                                type="button"
                                onClick={onToggleVideoFit}
                                className="flex w-full items-center justify-between rounded-xl px-1 py-1.5 text-sm font-semibold text-white/90 hover:text-white"
                            >
                                <span className="flex items-center gap-2.5">
                                    <Expand className="size-4 text-white/80" />
                                    {t("settings.zoomToFill", { defaultValue: "Zoom to fill" })}
                                </span>
                                <span className="text-xs font-medium text-white/60">
                                    {isFilled ? t("settings.on", { defaultValue: "On" }) : t("settings.off", { defaultValue: "Off" })}
                                </span>
                            </button>
                        )}

                        {/* Brightness Slider */}
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-sm font-semibold text-white/90">
                                    {t("settings.brightness", { defaultValue: "Brightness" })}
                                </span>
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-semibold text-white/75 tabular-nums">{brightness}%</span>
                                    <button
                                        type="button"
                                        onClick={() => onBrightnessChange(100)}
                                        className="flex size-7 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/80 hover:bg-white/15"
                                        title={t("settings.reset", { defaultValue: "Reset" })}
                                    >
                                        <RotateCcw className="size-3.5" />
                                    </button>
                                </div>
                            </div>
                            <Slider
                                value={[brightness]}
                                min={50}
                                max={150}
                                step={5}
                                onValueChange={(v) => onBrightnessChange(v[0] ?? 100)}
                                className="cursor-pointer [&_[data-slot=slider-range]]:bg-sky-300 [&_[data-slot=slider-thumb]]:border-sky-300 [&_[data-slot=slider-thumb]]:bg-sky-200"
                            />
                        </div>

                        {/* Divider + Switches */}
                        <div className="divide-y divide-white/10 border-t border-white/10 pt-1">
                            <ToggleSwitch
                                checked={dimOnPause}
                                onChange={onDimOnPauseChange}
                                label={t("settings.dimOnPause", { defaultValue: "Dim and show title when paused" })}
                            />
                            <ToggleSwitch
                                checked={autoSkipIntro}
                                onChange={onAutoSkipIntroChange}
                                label={t("settings.autoSkipIntro", { defaultValue: "Auto-skip intro" })}
                            />
                            <ToggleSwitch
                                checked={autoSkipRecap}
                                onChange={onAutoSkipRecapChange}
                                label={t("settings.autoSkipRecap", { defaultValue: "Auto-skip recap" })}
                            />
                            <ToggleSwitch
                                checked={autoSkipCredits}
                                onChange={onAutoSkipCreditsChange}
                                label={t("settings.autoSkipCredits", { defaultValue: "Auto-skip credits" })}
                            />
                        </div>
                    </div>
                )}

                {/* SLEEP TIMER SUB-VIEW */}
                {view === "sleep" && (
                    <div className={`${SCROLL_CLASS} space-y-1 px-3 pb-3`}>
                        {([null, 15, 30, 45, 60, "end"] as const).map((opt) => {
                            const active = sleepTimer === opt
                            const label =
                                opt === null
                                    ? t("settings.sleepOff", { defaultValue: "Off" })
                                    : opt === "end"
                                      ? t("settings.sleepEndOfVideo", { defaultValue: "End of video" })
                                      : t("settings.sleepMinutes", { count: opt, defaultValue: `${opt} min` })
                            return (
                                <button
                                    key={String(opt)}
                                    type="button"
                                    onClick={() => onSleepTimerChange(opt)}
                                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                                        active ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"
                                    }`}
                                >
                                    <span className="flex size-4 shrink-0 items-center justify-center">
                                        {active && <Check className="size-4 text-sky-400" />}
                                    </span>
                                    <span>{label}</span>
                                </button>
                            )
                        })}
                    </div>
                )}

                {/* KEYBOARD SHORTCUTS SUB-VIEW */}
                {view === "shortcuts" && (
                    <div className={`${SCROLL_CLASS} space-y-2 px-4 pb-4 text-sm`}>
                        {[
                            { key: "Space", desc: t("settings.shortcutPlayPause", { defaultValue: "Play / Pause" }) },
                            { key: "← / →", desc: t("settings.shortcutSeek", { defaultValue: "Seek ±10s" }) },
                            { key: "↑ / ↓", desc: t("settings.shortcutVolume", { defaultValue: "Volume ±5%" }) },
                            { key: "M", desc: t("settings.shortcutMute", { defaultValue: "Mute / Unmute" }) },
                            { key: "F", desc: t("settings.shortcutFullscreen", { defaultValue: "Fullscreen" }) },
                        ].map((row) => (
                            <div key={row.key} className="flex items-center justify-between py-1">
                                <span className="text-white/80">{row.desc}</span>
                                <kbd className="rounded-md border border-white/15 bg-white/10 px-2 py-0.5 font-mono text-xs font-semibold text-white">
                                    {row.key}
                                </kbd>
                            </div>
                        ))}
                    </div>
                )}
            </PopoverContent>
        </Popover>
    )
}
