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
export function SeekPreview({ src, time, duration, thumbnails }: { src: string; time: number; duration: number; thumbnails?: React.RefObject<Map<number, string>> }) {
    const { media } = usePlayerState()
    const videoRef = useRef<HTMLVideoElement | null>(null)
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const hlsRef = useRef<Hls | null>(null)
    const [ready, setReady] = useState(false)
    const pendingTime = useRef<number>(time)
    const paintedRef = useRef(false)

    useEffect(() => {
        pendingTime.current = time
        const canvas = canvasRef.current

        // 1) Cached frame from the main video — instant, no network.
        const findThumb = (target: number): { at: number; url: string } | undefined => {
            const map = thumbnails?.current
            if (!map || map.size === 0) return undefined
            let best: { at: number; url: string } | undefined
            let bestDist = Infinity
            for (const [at, url] of map) {
                const dist = Math.abs(at - target)
                if (dist < bestDist) { bestDist = dist; best = { at, url } }
            }
            return bestDist <= 12 ? best : undefined
        }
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
                setFailed(false)
            }
            img.src = url
        }
        const clampedNow = Math.max(0.5, Math.min(duration - 1, time))
        const thumb = findThumb(clampedNow)
        if (thumb) {
            paintThumb(thumb.url)
            return
        }

        // 2) Live seek on the hidden video — needs a segment download.
        setReady(false)
        paintedRef.current = false
        const video = videoRef.current
        if (!video) return
        // Debounce seeks — a fast mouse sweep must not download every segment.
        const t = window.setTimeout(() => {
            const clamped = Math.max(0.5, Math.min(duration - 1, pendingTime.current))
            if (Math.abs(video.currentTime - clamped) < 1.2) return
            paintedRef.current = false
            video.currentTime = clamped
            if (hlsRef.current) {
                try { hlsRef.current.startLoad(clamped) } catch { /* already loading */ }
            }
        }, 120)
        return () => window.clearTimeout(t)
    }, [time, duration])

    useEffect(() => {
        const video = videoRef.current
        if (!video) return
        let cancelled = false
        let hls: Hls | null = null
        let repaint: number | undefined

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
            setReady(true)
            setFailed(false)
            // Remember this frame — hovering the same spot again is instant.
            const map = thumbnails?.current
            if (map && Number.isFinite(video.currentTime)) {
                map.set(video.currentTime, canvas.toDataURL("image/jpeg", 0.5))
                if (map.size > 600) {
                    const firstKey = map.keys().next().value
                    if (firstKey !== undefined) map.delete(firstKey)
                }
            }
            if (repaint) window.clearInterval(repaint)
        }
        // Poll until the first frame is painted — data may take a moment to stream in.
        repaint = window.setInterval(draw, 200)
        // Show the backdrop image behind the canvas while loading; if no frame
        // arrives within 10s, keep the backdrop as the permanent visual.
        const giveUp = window.setTimeout(() => {
            if (!paintedRef.current) setFailed(true)
        }, 10000)
        video.addEventListener("seeked", draw)
        video.addEventListener("loadeddata", draw)

        const setup = async () => {
            // Type flag is the source of truth — the service defaults non-plain
            // URLs (proxied/signed, no ".m3u8" in path) to HLS.
            const isHls = media?.playback.selectedSource?.type === "hls" || src.includes(".m3u8")
            if (isHls) {
                const { default: HlsCtor } = await import("hls.js")
                if (cancelled || !video) return
                if (HlsCtor.isSupported()) {
                    hls = new HlsCtor({
                        maxBufferLength: 4,
                        maxMaxBufferLength: 8,
                        enableWorker: true,
                        lowLatencyMode: false,
                        backBufferLength: 0,
                    })
                    hls.loadSource(src)
                    hls.attachMedia(video)
                    // Preview canvas is tiny — always stream the LOWEST rendition so
                    // segments are ~10x smaller and decode fast on slow connections.
                    hls.autoLevelCapping = 0
                    hls.on(HlsCtor.Events.MANIFEST_PARSED, (_e, data) => {
                        if (hls) {
                            hls.currentLevel = 0
                            hls.nextLevel = 0
                        }
                        if (!cancelled && video) video.currentTime = Math.max(0.5, Math.min(duration - 1, pendingTime.current))
                        try { hls?.startLoad(video?.currentTime ?? 0) } catch { /* ignore */ }
                    })
                    hlsRef.current = hls
                    return
                }
            }
            video.src = src
        }
        void setup()
        return () => {
            cancelled = true
            if (repaint) window.clearInterval(repaint)
            window.clearTimeout(giveUp)
            video.removeEventListener("seeked", draw)
            video.removeEventListener("loadeddata", draw)
            hls?.destroy()
            hlsRef.current = null
        }
    }, [src])

    const [failed, setFailed] = useState(false)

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
