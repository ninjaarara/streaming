import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { Download, ExternalLink, FolderOpen, Loader2, X } from "lucide-react"
import { lightweightStreamingService } from "@/features/player/services/lightweight-streaming.service"
import type { Source, Subtitle } from "@/features/player/types/streaming.types"
import type { MediaSeason } from "./types/media.types"
import { qualityScore } from "@/features/player/utils/playback"

interface DownloadsModalProps {
    open: boolean
    onClose: () => void
    id: number
    type: "movie" | "tv"
    title: string
    seasons?: MediaSeason[]
}

type QualityFilter = "all" | "4k" | "1080p" | "720p"

function slugFilename(title: string, extra: string, ext: string) {
    const clean = title
        .replace(/[<>:"/\\|?*]+/g, "")
        .replace(/\s+/g, ".")
        .replace(/\.+/g, ".")
        .replace(/^\.|\.$/g, "")
    return `${clean || "video"}.${extra}.${ext}`
}

function qualityBucket(quality: string): "4k" | "1080p" | "720p" | "other" {
    const q = qualityScore(quality)
    if (q >= 2160) return "4k"
    if (q >= 1080) return "1080p"
    if (q >= 720) return "720p"
    return "other"
}

function formatFileSize(bytes?: number, fallbackLabel?: string): string | null {
    if (typeof bytes === "number" && Number.isFinite(bytes) && bytes > 0) {
        if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`
        return `${Math.round(bytes / 1024 ** 2)} MB`
    }
    return fallbackLabel || null
}

export function DownloadsModal({ open, onClose, id, type, title, seasons }: DownloadsModalProps) {
    const validSeasons = useMemo(
        () => (seasons ?? []).filter((s) => s.episodeCount > 0),
        [seasons]
    )
    const [selectedSeason, setSelectedSeason] = useState<number>(validSeasons[0]?.seasonNumber ?? 1)
    const [selectedEpisode, setSelectedEpisode] = useState<number>(1)
    const [filter, setFilter] = useState<QualityFilter>("all")
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [sources, setSources] = useState<Source[]>([])
    const [folderUrl, setFolderUrl] = useState<string | null>(null)
    const [subtitles, setSubtitles] = useState<Subtitle[]>([])
    const [selectedSubUrl, setSelectedSubUrl] = useState<string>("")

    const currentSeasonObj = useMemo(
        () => validSeasons.find((s) => s.seasonNumber === selectedSeason) ?? validSeasons[0],
        [validSeasons, selectedSeason]
    )
    const episodeCount = currentSeasonObj?.episodeCount ?? 1

    useEffect(() => {
        if (!open) return
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose()
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
    }, [open, onClose])

    useEffect(() => {
        if (!open) return
        const controller = new AbortController()
        let active = true
        setLoading(true)
        setError(null)
        setFolderUrl(null)

        const mergeDownloads = (primary: Source[], secondary: Source[]): Source[] => {
            const seen = new Set<string>()
            const out: Source[] = []
            for (const item of [...primary, ...secondary]) {
                if (!item?.url || (item.type !== "mp4" && item.type !== "mkv")) continue
                if (seen.has(item.url)) continue
                seen.add(item.url)
                out.push(item)
            }
            return out
        }

        let dahmerFiles: Source[] = []
        let streamDownloads: Source[] = []

        const fetchAll = async () => {
            // 1. Fetch dedicated a.111477.xyz (DahmerMovies) BluRay/REMUX/WEB-DL files immediately in parallel
            const dahmerPromise = (
                type === "movie"
                    ? lightweightStreamingService.getMovieDownloads(String(id), controller.signal)
                    : lightweightStreamingService.getTvDownloads(String(id), selectedSeason, selectedEpisode, controller.signal)
            )
                .then((dedicated) => {
                    if (!active) return
                    if (dedicated.folder) setFolderUrl(dedicated.folder)
                    if (dedicated.files.length > 0) {
                        dahmerFiles = dedicated.files
                        setSources(mergeDownloads(dahmerFiles, streamDownloads))
                        setLoading(false)
                    }
                })
                .catch(() => {
                    /* Dedicated download source is optional; streaming downloads still load */
                })

            try {
                const res =
                    type === "movie"
                        ? await lightweightStreamingService.getMovieSources(String(id), controller.signal)
                        : await lightweightStreamingService.getTvSources(String(id), selectedSeason, selectedEpisode, controller.signal)

                if (!active) return
                streamDownloads = (res.downloads ?? res.sources ?? []).filter((s) => s.type === "mp4" || s.type === "mkv")
                let currentSubs = res.subtitles ?? []
                const applySubtitles = (subs: Subtitle[]) => {
                    setSubtitles(subs)
                    if (subs.length) {
                        const preferred =
                            subs.find((s) => /indones/i.test(s.label)) ??
                            subs.find((s) => /english/i.test(s.label)) ??
                            subs[0]
                        setSelectedSubUrl((prev) => prev || preferred?.url || "")
                    }
                }

                const combined = mergeDownloads(dahmerFiles, streamDownloads)
                setSources(combined)
                applySubtitles(currentSubs)

                // If we already have downloadable files or backend is done, stop spinner now.
                if (combined.length > 0 || res.sourcesStatus !== "collecting") {
                    await dahmerPromise
                    if (active) setLoading(false)
                }

                // Keep polling while backend is collecting Tier 2 MKV/MP4 download providers
                // so we never prematurely show "0 links" before 4K/HD files arrive.
                if (res.sourcesStatus === "collecting") {
                    for (let attempt = 0; attempt < 8; attempt++) {
                        await new Promise<void>((resolve, reject) => {
                            if (controller.signal.aborted) { reject(controller.signal.reason); return }
                            const onAbort = () => { clearTimeout(t); reject(controller.signal.reason) }
                            const t = setTimeout(() => { controller.signal.removeEventListener("abort", onAbort); resolve() }, 2500)
                            controller.signal.addEventListener("abort", onAbort, { once: true })
                        })
                        if (!active || controller.signal.aborted) return
                        try {
                            const next =
                                type === "movie"
                                    ? await lightweightStreamingService.refreshMovieSources(String(id), controller.signal)
                                    : await lightweightStreamingService.refreshTvSources(
                                          String(id),
                                          selectedSeason,
                                          selectedEpisode,
                                          controller.signal
                                      )
                            if (!active) return
                            const nextDownloads = (next.downloads ?? next.sources ?? []).filter((s) => s.type === "mp4" || s.type === "mkv")
                            if (nextDownloads.length >= streamDownloads.length) {
                                streamDownloads = nextDownloads
                                setSources(mergeDownloads(dahmerFiles, streamDownloads))
                            }
                            if (next.subtitles.length > currentSubs.length) {
                                currentSubs = next.subtitles
                                applySubtitles(currentSubs)
                            }
                            if (dahmerFiles.length + streamDownloads.length > 0) setLoading(false)
                            if (next.sourcesStatus === "complete") break
                        } catch {
                            /* keep trying remaining polls */
                        }
                    }
                }
            } catch (err) {
                await dahmerPromise
                if (!active || controller.signal.aborted) return
                if (dahmerFiles.length === 0) {
                    setError(err instanceof Error ? err.message : "Failed to load downloads")
                }
            } finally {
                await dahmerPromise
                if (active) setLoading(false)
            }
        }

        void fetchAll()
        return () => {
            active = false
            controller.abort()
        }
    }, [open, id, type, selectedSeason, selectedEpisode])

    const sortedSources = useMemo(() => {
        return [...sources]
            .filter((s) => s.type === "mp4" || s.type === "mkv")
            .sort((a, b) => {
                const qDiff = qualityScore(b.quality) - qualityScore(a.quality)
                if (qDiff !== 0) return qDiff
                return (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0)
            })
    }, [sources])

    const counts = useMemo(() => {
        let c4k = 0
        let c1080 = 0
        let c720 = 0
        for (const s of sortedSources) {
            const b = qualityBucket(s.quality)
            if (b === "4k") c4k += 1
            else if (b === "1080p") c1080 += 1
            else if (b === "720p") c720 += 1
        }
        return { all: sortedSources.length, "4k": c4k, "1080p": c1080, "720p": c720 }
    }, [sortedSources])

    const filteredSources = useMemo(() => {
        if (filter === "all") return sortedSources
        return sortedSources.filter((s) => qualityBucket(s.quality) === filter)
    }, [sortedSources, filter])

    const triggerDownload = (url: string, filename: string) => {
        const a = document.createElement("a")
        a.href = url
        a.download = filename
        a.target = "_blank"
        a.rel = "noopener noreferrer"
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
    }

    const handleDownloadSubtitle = () => {
        const sub = subtitles.find((s) => s.url === selectedSubUrl)
        if (!sub) return
        const tag = type === "tv" ? `S${String(selectedSeason).padStart(2, "0")}E${String(selectedEpisode).padStart(2, "0")}` : "sub"
        const lang = (sub.language || sub.label || "en").replace(/\s+/g, "_")
        triggerDownload(sub.url, slugFilename(title, `${tag}.${lang}`, sub.format || "vtt"))
    }

    if (!open) return null

    return createPortal(
        <div
            className="fixed inset-0 z-100 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6"
            onClick={onClose}
            data-lenis-prevent="true"
            role="dialog"
            aria-modal="true"
            aria-label="Downloads"
        >
            <div
                className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#0d172a]/95 text-white shadow-2xl backdrop-blur-xl"
                onClick={(e) => e.stopPropagation()}
                data-lenis-prevent="true"
            >
                {/* Header */}
                <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-3 sm:px-6">
                    <div className="min-w-0">
                        <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">Unduhan</h2>
                        <p className="truncate text-sm text-white/60">{title}</p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close downloads"
                        className="flex size-9 shrink-0 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white"
                    >
                        <X className="size-5" />
                    </button>
                </div>

                {/* TV Season / Episode selectors */}
                {type === "tv" && validSeasons.length > 0 && (
                    <div className="grid grid-cols-2 gap-3 px-5 pb-3 sm:px-6">
                        <select
                            value={selectedSeason}
                            onChange={(e) => {
                                setSelectedSeason(Number(e.target.value))
                                setSelectedEpisode(1)
                                setFilter("all")
                            }}
                            className="h-11 rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm font-medium text-white outline-none focus:border-white/35"
                        >
                            {validSeasons.map((s) => (
                                <option key={s.seasonNumber} value={s.seasonNumber} className="bg-[#0d172a] text-white">
                                    Season {s.seasonNumber}
                                </option>
                            ))}
                        </select>
                        <select
                            value={selectedEpisode}
                            onChange={(e) => {
                                setSelectedEpisode(Number(e.target.value))
                                setFilter("all")
                            }}
                            className="h-11 rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm font-medium text-white outline-none focus:border-white/35"
                        >
                            {Array.from({ length: episodeCount }, (_, i) => i + 1).map((ep) => (
                                <option key={ep} value={ep} className="bg-[#0d172a] text-white">
                                    Episode {ep}
                                </option>
                            ))}
                        </select>
                    </div>
                )}

                {/* Link count + Folder link + Quality filter pills */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-3 sm:px-6">
                    <div className="flex items-center gap-2.5">
                        <span className="text-xs font-medium text-white/55">
                            {loading ? "Mencari link..." : `${filteredSources.length} links`}
                        </span>
                        {folderUrl && (
                            <a
                                href={folderUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/8 px-2.5 py-0.5 text-[11px] font-semibold text-white/85 transition-colors hover:bg-white/15 hover:text-white"
                            >
                                <FolderOpen className="size-3" />
                                Buka Folder
                                <ExternalLink className="size-2.5 opacity-75" />
                            </a>
                        )}
                    </div>

                    {counts.all > 0 && (
                        <div className="flex flex-wrap items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] p-1">
                            <button
                                type="button"
                                onClick={() => setFilter("all")}
                                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                                    filter === "all" ? "bg-white text-black" : "text-white/75 hover:text-white"
                                }`}
                            >
                                Semua
                            </button>
                            {counts["4k"] > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setFilter("4k")}
                                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                                        filter === "4k" ? "bg-white text-black" : "text-white/80 hover:text-white"
                                    }`}
                                >
                                    <span className="size-2 rounded-full bg-amber-400" />
                                    4K <span className="opacity-65">{counts["4k"]}</span>
                                </button>
                            )}
                            {counts["1080p"] > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setFilter("1080p")}
                                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                                        filter === "1080p" ? "bg-white text-black" : "text-white/80 hover:text-white"
                                    }`}
                                >
                                    <span className="size-2 rounded-full bg-blue-400" />
                                    1080p <span className="opacity-65">{counts["1080p"]}</span>
                                </button>
                            )}
                            {counts["720p"] > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setFilter("720p")}
                                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                                        filter === "720p" ? "bg-white text-black" : "text-white/80 hover:text-white"
                                    }`}
                                >
                                    <span className="size-2 rounded-full bg-emerald-400" />
                                    720p <span className="opacity-65">{counts["720p"]}</span>
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {/* Body: list of download cards */}
                <div
                    data-lenis-prevent="true"
                    className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain px-5 pb-4 sm:px-6"
                >
                    {loading ? (
                        <div className="flex h-44 flex-col items-center justify-center gap-3 text-sm text-white/60">
                            <Loader2 className="size-7 animate-spin text-primary" />
                            <span>Mengambil daftar unduhan...</span>
                        </div>
                    ) : error ? (
                        <div className="flex h-44 items-center justify-center text-center text-sm text-red-300/90">
                            {error}
                        </div>
                    ) : filteredSources.length === 0 ? (
                        <div className="flex h-44 items-center justify-center text-center text-sm text-white/55">
                            {type === "tv" ? "Tidak ada link unduhan untuk episode ini." : "Tidak ada link unduhan yang tersedia."}
                        </div>
                    ) : (
                        filteredSources.map((source, idx) => {
                            const bucket = qualityBucket(source.quality)
                            const isDirect = source.type !== "hls"
                            const formatLabel = source.type === "hls" ? "M3U8" : source.type === "mkv" ? "MKV" : "MP4"
                            const langLabel = source.audioTracks?.[0]?.label?.trim() || "Original"
                            const meta = source.meta
                            const sizeText = formatFileSize(source.sizeBytes, meta?.sizeLabel)
                            const epTag =
                                type === "tv"
                                    ? `S${String(selectedSeason).padStart(2, "0")}E${String(selectedEpisode).padStart(2, "0")}`
                                    : bucket === "4k"
                                      ? "2160p"
                                      : source.quality || "HD"
                            const ext = source.type === "hls" ? "m3u8" : source.type === "mkv" ? "mkv" : "mp4"

                            return (
                                <div
                                    key={`${source.url}-${idx}`}
                                    className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 transition-colors hover:border-white/20 hover:bg-white/[0.06] sm:flex-row sm:items-center sm:p-4"
                                >
                                    <div className="flex min-w-0 items-center gap-3.5">
                                        {/* Quality square badge */}
                                        <div
                                            className={`flex size-14 shrink-0 flex-col items-center justify-center rounded-xl text-center leading-tight sm:size-15 ${
                                                bucket === "4k"
                                                    ? "bg-amber-400 text-black shadow-md shadow-amber-500/20"
                                                    : bucket === "1080p"
                                                      ? "border border-blue-400/35 bg-blue-500/20 text-blue-100"
                                                      : "border border-white/15 bg-white/10 text-white/90"
                                            }`}
                                        >
                                            <span className="text-sm font-black tracking-tight sm:text-base">
                                                {bucket === "4k" ? "4K" : bucket === "1080p" ? "1080p" : bucket === "720p" ? "720p" : "HD"}
                                            </span>
                                            <span className="text-[9px] font-bold tracking-wider uppercase opacity-80">
                                                {bucket === "4k" ? "UHD" : bucket === "1080p" ? "FULL HD" : bucket === "720p" ? "HD" : "AUTO"}
                                            </span>
                                        </div>

                                        {/* Info & technical badges */}
                                        <div className="min-w-0 space-y-1.5">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                {meta?.releaseType && (
                                                    <span className="rounded-md bg-white/12 px-1.5 py-0.5 text-[11px] font-bold text-white">
                                                        {meta.releaseType}
                                                    </span>
                                                )}
                                                <span className="text-sm font-bold text-white">
                                                    {sizeText || (isDirect ? "Direct File" : "HLS Stream")}
                                                </span>
                                                <span className="rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-white/85 uppercase">
                                                    {formatLabel}
                                                </span>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-1.5">
                                                {meta?.hdr?.map((tag) => (
                                                    <span
                                                        key={tag}
                                                        className={
                                                            tag === "Dolby Vision"
                                                                ? "rounded-full border border-purple-400/40 bg-purple-950/90 px-2 py-0.5 text-[11px] font-bold text-purple-100"
                                                                : "rounded-full bg-orange-400 px-2 py-0.5 text-[11px] font-bold text-black"
                                                        }
                                                    >
                                                        {tag}
                                                    </span>
                                                ))}
                                                {meta?.bitDepth && (
                                                    <span className="rounded-full border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                                                        {meta.bitDepth}
                                                    </span>
                                                )}
                                                {meta?.codec && (
                                                    <span className="rounded-full border border-cyan-400/40 bg-cyan-500/20 px-2 py-0.5 text-[11px] font-semibold text-cyan-200">
                                                        {meta.codec}
                                                    </span>
                                                )}
                                                {meta?.audio && (
                                                    <span className="rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                                                        {meta.audio}
                                                    </span>
                                                )}
                                                <span className="rounded-full border border-purple-400/30 bg-purple-500/20 px-2 py-0.5 text-[11px] font-medium text-purple-200">
                                                    {langLabel}
                                                </span>
                                            </div>

                                            <p className="text-xs text-amber-300/90">
                                                {isDirect ? (
                                                    <>
                                                        Disarankan putar di VLC ·{" "}
                                                        <a
                                                            href="https://www.videolan.org/vlc/"
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-0.5 underline hover:text-amber-200"
                                                        >
                                                            Dapatkan VLC
                                                            <ExternalLink className="size-3" />
                                                        </a>
                                                    </>
                                                ) : (
                                                    <span className="text-white/55">Playlist HLS (.m3u8) — buka di VLC / downloader</span>
                                                )}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Download button */}
                                    <button
                                        type="button"
                                        onClick={() => triggerDownload(source.url, slugFilename(title, epTag, ext))}
                                        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white hover:text-black sm:text-sm"
                                    >
                                        <Download className="size-4" />
                                        Unduh
                                    </button>
                                </div>
                            )
                        })
                    )}
                </div>

                {/* Subtitles footer */}
                <div className="flex flex-wrap items-center gap-3 border-t border-white/10 bg-black/20 px-5 py-3.5 sm:px-6">
                    <span className="text-xs font-semibold text-white/80 sm:text-sm">Subjudul</span>
                    {subtitles.length > 0 ? (
                        <>
                            <select
                                value={selectedSubUrl}
                                onChange={(e) => setSelectedSubUrl(e.target.value)}
                                className="h-9 min-w-[160px] flex-1 rounded-full border border-white/15 bg-white/5 px-3.5 text-xs font-medium text-white outline-none focus:border-white/35 sm:max-w-[240px] sm:text-sm"
                            >
                                {subtitles.map((sub, i) => (
                                    <option key={`${sub.url}-${i}`} value={sub.url} className="bg-[#0d172a] text-white">
                                        {sub.label}
                                    </option>
                                ))}
                            </select>
                            <button
                                type="button"
                                onClick={handleDownloadSubtitle}
                                disabled={!selectedSubUrl}
                                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-4 text-xs font-semibold text-white transition-colors hover:bg-white hover:text-black disabled:opacity-40 sm:text-sm"
                            >
                                <Download className="size-3.5" />
                                Download .vtt
                            </button>
                        </>
                    ) : (
                        <span className="text-xs text-white/45">
                            {loading ? "Memuat subtitle..." : "Tidak ada subtitle tersedia"}
                        </span>
                    )}
                </div>
            </div>
        </div>,
        document.body
    )
}
