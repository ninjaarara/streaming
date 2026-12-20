import { useEffect, useState } from "react"
import { useOmss } from "@/hooks/use-omss"
import { omssService } from "../services/omss.service"
import { lightweightStreamingService } from "../services/lightweight-streaming.service"
import type { MediaType } from "../types/media.types"
import type { SourceResponse } from "@omss/sdk"

export function useMediaSources(id: string, type: MediaType, season?: number, episode?: number) {
    const { client, valid: omssValid } = useOmss()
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
            setIsLoading(true)
            setError(undefined)
            try {
                let res: SourceResponse | null = null
                if (omssValid) {
                    if (type === "movie") {
                        res = await omssService.getMovieSources(client, id)
                    } else if (season !== undefined && episode !== undefined) {
                        res = await omssService.getTvSources(client, id, season, episode)
                    }
                } else {
                    if (type === "movie") {
                        res = await lightweightStreamingService.getMovieSources(id, controller.signal)
                    } else if (season !== undefined && episode !== undefined) {
                        res = await lightweightStreamingService.getTvSources(id, season, episode, controller.signal)
                    }
                }

                if (active) setSources(res)
            } catch (e) {
                if (!active || controller.signal.aborted) return
                setError(e instanceof Error ? e.message : String(e))
            } finally {
                if (active) setIsLoading(false)
            }
        }

        fetchSources()

        return () => {
            active = false
            controller.abort()
        }
    }, [id, type, season, episode, client, omssValid])

    return { sources, isLoading, error }
}
