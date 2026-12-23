import { useEffect, useState } from "react"
import { lightweightStreamingService } from "../services/lightweight-streaming.service"
import type { MediaType } from "../types/media.types"
import type { SourceResponse } from "../types/streaming.types"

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

                if (active) setSources(res)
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
            } finally {
                if (active) setIsLoading(false)
            }
        }

        fetchSources()

        return () => {
            active = false
            controller.abort()
        }
    }, [id, type, season, episode])

    return { sources, isLoading, error }
}
