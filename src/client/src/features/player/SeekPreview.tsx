import { useEffect, useRef, useState } from "react"
import type React from "react"
import type Hls from "hls.js"
import { usePlayerState } from "./hooks/usePlayerState"
import { formatTime } from "./utils/time"

// Seek-bar hover preview. Two sources of frames, cheapest first:
// 1. Client-side thumbnail cache — frames grabbed from the main video while
//    watching (zero extra bandwidth) — instant when available.
// 2. A hidden muted <video> on the same source seeks to the hovered timestamp
//    and paints the frame into a small canvas (only when no cached frame).
export function SeekPreview({
    src,
    time,
    duration,
    thumbnails,
    isHovering = true,
}: {
    src: string
    time: number
    duration: number
    thumbnails?: React.RefObject<Map<number, string>>
    isHovering?: boolean
}) {
    const { media } = usePlayerState()
    const videoRef = useRef<HTMLVideoElement | null>(null)
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const hlsRef = useRef<Hls | null>(null)
    const [ready, setReady] = useState(false)
    const pendingTime = useRef<number>(time)
    const paintedRef = useRef(false)
    const isHoveringRef = useRef(isHovering)
    const hlsReadyRef = useRef(false)
    const onWarmCapturedRef = useRef<(() => void) | null>(null)
    isHoveringRef.current = isHovering

    const hasNearbyThumb = (target: number, maxDist = 16): { at: number; url: string } | undefined => {
        const map = thumbnails?.current
        if (!map || map.size === 0) return undefined
        let best: { at: number; url: string } | undefined
        let bestDist = Infinity
        for (const [at, url] of map) {
            const dist = Math.abs(at - target)
            if (dist < bestDist) {
                bestDist = dist
                best = { at, url }
            }
        }
        return bestDist <= maxDist ? best : undefined
    }

    useEffect(() => {
        pendingTime.current = time
        if (!isHovering) return
        const canvas = canvasRef.current

        // 1) Cached frame from main video or background pre-warmer — instant (0ms), no network.
        const paintThumb = (url: string) => {
            if (!canvas) return
            const img = new Image()
            img.onload = () => {
                if (!canvasRef.current) return
                canvas.width = 160
                canvas.height = Math.round((160 * img.height) / img.width)
                const ctx = canvas.getContext("2d")
                if (!ctx) return
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
                paintedRef.current = true
                setReady(true)
            }
            img.src = url
        }
        const clampedNow = Math.max(0.5, Math.min(duration - 1, time))
        const exactThumb = hasNearbyThumb(clampedNow, 15)
        if (exactThumb) {
            paintThumb(exactThumb.url)
            return
        }

        // Show nearest cached frame immediately while fetching the exact frame in the background
        // so sliding along the seek bar never flashes back to the static backdrop poster.
        const fallbackThumb = hasNearbyThumb(clampedNow, Math.max(90, duration * 0.08))
        if (fallbackThumb) {
            paintThumb(fallbackThumb.url)
        } else {
            setReady(false)
        }
        paintedRef.current = false
        const video = videoRef.current
        if (!video) return
        // Debounce seeks — a fast mouse sweep must not download every segment.
        const t = window.setTimeout(() => {
            const clamped = Math.max(0.5, Math.min(duration - 1, pendingTime.current))
            if (Math.abs(video.currentTime - clamped) < 1.2) return
            paintedRef.current = false
            if (hlsRef.current) {
                try { hlsRef.current.stopLoad() } catch { /* ignore */ }
            }
            video.currentTime = clamped
            if (hlsRef.current && hlsReadyRef.current) {
                try { hlsRef.current.startLoad(clamped) } catch { /* already loading */ }
            }
        }, 60)
        return () => window.clearTimeout(t)
    }, [time, duration, isHovering])

    // Background pre-warmer: while the user is watching (not hovering), quietly capture
    // lowest-res thumbnails every 30s for the next 10 minutes (then every 5m across the title)
    // so hovering ahead displays cached frames instantaneously (0ms).
    useEffect(() => {
        if (isHovering || duration < 60) return
        let stopped = false
        let timer: number | undefined
        let frameTimeout: number | undefined

        const buildQueue = (): number[] => {
            const base = Math.max(0, pendingTime.current)
            const points: number[] = []
            // 1. Evenly spread checkpoints across the entire timeline first (every ~5%)
            // so hovering anywhere in the movie has a nearby cached frame quickly.
            for (let p = 5; p <= 95; p += 5) {
                const t = Math.round((duration * p) / 100)
                if (t > 10 && t < duration - 5) points.push(t)
            }
            // 2. Dense 30-second previews for the next 10 minutes ahead of playhead
            const nearEnd = Math.min(duration - 5, base + 600)
            for (let t = Math.max(15, Math.ceil((base + 30) / 30) * 30); t <= nearEnd; t += 30) {
                points.push(t)
            }
            return points
        }

        const queue = buildQueue()
        let idx = 0

        const stepNext = () => {
            if (stopped || isHoveringRef.current) return
            const video = videoRef.current
            const hls = hlsRef.current
            if (!video || (hls && !hlsReadyRef.current)) {
                timer = window.setTimeout(stepNext, 400)
                return
            }
            while (idx < queue.length && hasNearbyThumb(queue[idx], 15)) {
                idx += 1
            }
            if (idx >= queue.length) return
            const target = queue[idx++]
            paintedRef.current = false
            onWarmCapturedRef.current = () => {
                onWarmCapturedRef.current = null
                if (frameTimeout) { window.clearTimeout(frameTimeout); frameTimeout = undefined }
                if (!stopped && !isHoveringRef.current) {
                    timer = window.setTimeout(stepNext, 30)
                }
            }
            if (hls) {
                try { hls.stopLoad() } catch { /* ignore */ }
            }
            video.currentTime = target
            if (hls) {
                try { hls.startLoad(target) } catch { /* ignore */ }
            }
            // Don't get stuck if a single segment is slow; move on after 3s.
            frameTimeout = window.setTimeout(() => {
                onWarmCapturedRef.current = null
                if (!stopped && !isHoveringRef.current) {
                    timer = window.setTimeout(stepNext, 100)
                }
            }, 3000)
        }

        // Wait 1.5s after playback starts so pre-warming never blocks initial frame startup.
        timer = window.setTimeout(stepNext, 1500)
        return () => {
            stopped = true
            onWarmCapturedRef.current = null
            if (timer) window.clearTimeout(timer)
            if (frameTimeout) window.clearTimeout(frameTimeout)
        }
    }, [src, duration, isHovering])

    useEffect(() => {
        const video = videoRef.current
        if (!video) return
        let cancelled = false
        let hls: Hls | null = null
        hlsReadyRef.current = false

        const draw = () => {
            const canvas = canvasRef.current
            if (!canvas || paintedRef.current) return
            // "seeked" can fire before the segment data arrives — only paint once
            // frames are actually decoded (readyState >= HAVE_CURRENT_DATA).
            if (video.readyState < 2 || video.videoWidth === 0) return
            canvas.width = 160
            canvas.height = Math.round((160 * video.videoHeight) / video.videoWidth)
            const ctx = canvas.getContext("2d")
            if (!ctx) return
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
            paintedRef.current = true
            if (isHoveringRef.current) setReady(true)
            // Remember this frame — hovering the same spot again is instant.
            const map = thumbnails?.current
            if (map && Number.isFinite(video.currentTime)) {
                map.set(video.currentTime, canvas.toDataURL("image/jpeg", 0.5))
                if (map.size > 600) {
                    const firstKey = map.keys().next().value
                    if (firstKey !== undefined) map.delete(firstKey)
                }
            }
            if (onWarmCapturedRef.current) onWarmCapturedRef.current()
        }
        video.addEventListener("seeked", draw)
        video.addEventListener("loadeddata", draw)
        video.addEventListener("canplay", draw)

        const setup = async () => {
            // Type flag is the source of truth — the service defaults non-plain
            // URLs (proxied/signed, no ".m3u8" in path) to HLS.
            const isHls = media?.playback.selectedSource?.type === "hls" || src.includes(".m3u8")
            if (isHls) {
                const { default: HlsCtor } = await import("hls.js")
                if (cancelled || !video) return
                if (HlsCtor.isSupported()) {
                    hls = new HlsCtor({
                        autoStartLoad: false,
                        testBandwidth: false,
                        startFragPrefetch: false,
                        maxBufferLength: 1,
                        maxMaxBufferLength: 2,
                        enableWorker: true,
                        lowLatencyMode: false,
                        backBufferLength: 0,
                    })
                    hls.loadSource(src)
                    hls.attachMedia(video)
                    hls.on(HlsCtor.Events.MANIFEST_PARSED, (_e, data) => {
                        if (cancelled || !hls) return
                        // Pick the true lowest resolution/bitrate rendition (not hardcoded index 0,
                        // which is often 4K/2160p in master playlists) so preview segments are tiny.
                        let lowestIdx = 0
                        let lowestScore = Infinity
                        data.levels.forEach((lvl, idx) => {
                            const h = lvl.height || 0
                            const bw = lvl.bitrate || 0
                            const score = (h > 0 ? h : 9999) * 1_000_000_000 + bw
                            if (score < lowestScore) {
                                lowestScore = score
                                lowestIdx = idx
                            }
                        })
                        hls.currentLevel = lowestIdx
                        hls.nextLevel = lowestIdx
                        hls.loadLevel = lowestIdx
                        hlsReadyRef.current = true
                        if (isHoveringRef.current) {
                            const target = Math.max(0.5, Math.min(duration - 1, pendingTime.current))
                            video.currentTime = target
                            try { hls.startLoad(target) } catch { /* ignore */ }
                        }
                    })
                    hlsRef.current = hls
                    return
                }
            }
            hlsReadyRef.current = true
            video.src = src
        }
        void setup()
        return () => {
            cancelled = true
            hlsReadyRef.current = false
            onWarmCapturedRef.current = null
            video.removeEventListener("seeked", draw)
            video.removeEventListener("loadeddata", draw)
            video.removeEventListener("canplay", draw)
            hls?.destroy()
            hlsRef.current = null
        }
    }, [src])

    return (
        <div className="pointer-events-none absolute bottom-full left-0 mb-2 -translate-x-1/2">
            <div className="w-[120px] overflow-hidden rounded-md border border-white/25 bg-black shadow-xl sm:w-[160px] sm:rounded-lg">
                <div className="relative overflow-hidden">
                    <video ref={videoRef} muted playsInline preload="auto" className="hidden" />
                    <img
                        src={media?.backdropUrl?.replace("w300", "w780") || ""}
                        alt=""
                        className={`absolute inset-0 h-full w-full bg-black object-cover ${ready ? "opacity-0" : "opacity-100"}`}
                    />
                    <canvas ref={canvasRef} width={160} height={90} className={`relative block h-auto w-full bg-black transition-opacity ${ready ? "opacity-100" : "opacity-0"}`} />
                </div>
                <div className="flex h-7 items-center justify-center bg-black/90 sm:h-8">
                    <span className="text-[11px] font-semibold tabular-nums text-white sm:text-xs">{formatTime(time)}</span>
                </div>
            </div>
        </div>
    )
}
