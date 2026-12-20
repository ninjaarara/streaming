import type { HistoryItem } from "@/app/providers/history-provider"

export function getHistoryKey(entry: HistoryItem) {
    switch (entry.kind) {
        case "movie":
            return `movie:${entry.item.id}`
        case "tvShow":
            return `episode:${entry.item.show_id}:${entry.item.season_number}:${entry.item.episode_number}`
    }
}

export function mergeHistory(current: HistoryItem[], incoming: HistoryItem[]) {
    const map = new Map<string, HistoryItem>()

    for (const entry of incoming) {
        const key = getHistoryKey(entry)
        const existing = current.find((item) => getHistoryKey(item) === key)
        map.set(key, {
            ...existing,
            ...entry,
            progress: entry.progress ?? existing?.progress,
            duration: entry.duration ?? existing?.duration,
            watchedAt: entry.watchedAt ?? Date.now(),
        })
    }

    for (const entry of current) {
        const key = getHistoryKey(entry)
        if (!map.has(key)) {
            map.set(key, entry)
        }
    }

    return [...map.values()]
}
