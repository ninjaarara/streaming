import { useEffect, useMemo, useState } from "react"
import type { MovieDetails, TVEpisodeItem } from "@lorenzopant/tmdb"
import { getHistoryKey, mergeHistory } from "@/lib/history.utlis"
import { HistoryContext } from "@/hooks/use-history.ts"

declare type TVShowTitleType = {
    tvshowtitle: string
    backdrop_path?: string | null
    poster_path?: string | null
}

type HistoryMeta = {
    progress?: number
    duration?: number
    watchedAt?: number
}

export type HistoryItem =
    | ({
          kind: "movie"
          item: MovieDetails
      } & HistoryMeta)
    | ({
          kind: "tvShow"
          item: TVEpisodeItem & TVShowTitleType
      } & HistoryMeta)

const MAX_HISTORY = 100

export type HistoryContextType = {
    history: HistoryItem[]
    addMovie: (movie: MovieDetails) => void
    addEpisode: (episode: TVEpisodeItem & TVShowTitleType) => void
    updateProgress: (key: string, progress: number, duration: number) => void
    getProgress: (key: string) => { progress: number; duration: number } | undefined
    remove: (item: HistoryItem) => void
    clear: () => void
}

const HISTORY_KEY = "app.history"

export function HistoryProvider({ children }: { children: React.ReactNode }) {
    const [history, setHistory] = useState<HistoryItem[]>(() => {
        if (typeof window === "undefined") return []

        try {
            const stored = localStorage.getItem(HISTORY_KEY)
            return stored ? (JSON.parse(stored) as HistoryItem[]) : []
        } catch {
            return []
        }
    })

    useEffect(() => {
        if (typeof window === "undefined") return

        try {
            localStorage.setItem(HISTORY_KEY, JSON.stringify(history))
        } catch {
            // ignore quota / private mode errors
        }
    }, [history])

    const value = useMemo<HistoryContextType>(() => {
        const addItems = (items: HistoryItem[]) => {
            setHistory((current) => mergeHistory(current, items).slice(0, MAX_HISTORY))
        }

        const addMovie = (movie: MovieDetails) => {
            addItems([{ kind: "movie", item: movie, watchedAt: Date.now() }])
        }

        const addEpisode = (episode: TVEpisodeItem & TVShowTitleType) => {
            addItems([{ kind: "tvShow", item: episode, watchedAt: Date.now() }])
        }

        const updateProgress = (key: string, progress: number, duration: number) => {
            if (!Number.isFinite(progress) || !Number.isFinite(duration) || duration <= 0) return
            setHistory((current) => {
                const idx = current.findIndex((i) => getHistoryKey(i) === key)
                if (idx === -1) return current
                const target = current[idx]
                const updated: HistoryItem = {
                    ...target,
                    progress,
                    duration,
                    watchedAt: Date.now(),
                }
                const next = [...current]
                next.splice(idx, 1)
                return [updated, ...next]
            })
        }

        const getProgress = (key: string) => {
            const found = history.find((i) => getHistoryKey(i) === key)
            if (!found || !found.progress || !found.duration) return undefined
            return { progress: found.progress, duration: found.duration }
        }

        const remove = (item: HistoryItem) => {
            setHistory((current) => current.filter((i) => getHistoryKey(i) !== getHistoryKey(item)))
        }

        const clear = () => {
            setHistory([])
        }

        return {
            history,
            addMovie,
            addEpisode,
            updateProgress,
            getProgress,
            remove,
            clear,
        }
    }, [history])

    return <HistoryContext.Provider value={value}>{children}</HistoryContext.Provider>
}
