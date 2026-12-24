import { useEffect, useState } from "react"
import { lightweightStreamingService } from "../services/lightweight-streaming.service"
import type { MediaType } from "../types/media.types"
import type { SourceResponse } from "../types/streaming.types"

const COLLECTING_POLL_INTERVAL_MS = 3000
const COLLECTING_MAX_POLLS = 12

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) {
            reject(signal.reason)
            return
        }
        const onAbort = () => {
            clearTimeout(timer)
            reject(signal.reason)
        }
        const timer = setTimeout(() => {
            signal.removeEventListener("abort", onAbort)
            resolve()
        }, ms)
        signal.addEventListener("abort", onAbort, { once: true })
    })
}

export function useMediaSources(id: string, type: MediaType, season?: number, episode?: number) {
    const [sources, setSources] = useState<SourceResponse | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [error, setError] = useState<string>()

    useEffect(() => {
        if (!id) {
            setIsLoading(false)
            return
        }

        const controller = new AbortController()
        let active = true

        async function pollRemainingSources(initialCount: number) {
            let lastCount = initialCount
            for (let poll = 0; poll < COLLECTING_MAX_POLLS; poll++) {
                try {
                    await sleepWithAbort(COLLECTING_POLL_INTERVAL_MS, controller.signal)
                    if (!active || controller.signal.aborted) return

                    let nextRes: SourceResponse | null = null
                    if (type === "movie") {
                        nextRes = await lightweightStreamingService.refreshMovieSources(id, controller.signal)
                    } else if (season !== undefined && episode !== undefined) {
                        nextRes = await lightweightStreamingService.refreshTvSources(id, season, episode, controller.signal)
                    }

                    if (!active || controller.signal.aborted || !nextRes) return

                    const hasMoreSources = nextRes.sources.length > lastCount
                    const isComplete = nextRes.sourcesStatus === "complete"
                    if (hasMoreSources || isComplete) {
                        lastCount = Math.max(lastCount, nextRes.sources.length)
                        setSources(nextRes)
                    }
                    if (isComplete) return
                } catch {
                    if (!active || controller.signal.aborted) return
                    // Background refresh errors are non-fatal; keep playing initial sources.
                }
            }
        }

        async function fetchSources() {
            const attempt = (fetchSources as typeof fetchSources & { __retried?: boolean })
            setIsLoading(true)
            setError(undefined)
            try {
                let res: SourceResponse | null = null
                if (type === "movie") {
                    res = await lightweightStreamingService.getMovieSources(id, controller.signal)
                } else if (season !== undefined && episode !== undefined) {
                    res = await lightweightStreamingService.getTvSources(id, season, episode, controller.signal)
                }

                if (active) {
                    setSources(res)
                    setIsLoading(false)
                    if (res?.sourcesStatus === "collecting") {
                        void pollRemainingSources(res.sources.length)
                    }
                }
            } catch (e) {
                // Long cold resolves can be dropped mid-flight (tunnel/proxy
                // timeout) — the browser shows this as TypeError "Failed to
                // fetch". Retry once instead of surfacing a dead end; the
                // backend caches partial results, so the retry is usually fast.
                if (!active || controller.signal.aborted) return
                const message = e instanceof Error ? e.message : String(e)
                if (message === "Failed to fetch" && !attempt.__retried) {
                    attempt.__retried = true
                    await new Promise((resolve) => setTimeout(resolve, 2000))
                    if (!active || controller.signal.aborted) return
                    return fetchSources()
                }
                setError(message)
                if (active) setIsLoading(false)
            }
        }

        void fetchSources()

        return () => {
            active = false
            controller.abort()
        }
    }, [id, type, season, episode])

    return { sources, isLoading, error }
}
