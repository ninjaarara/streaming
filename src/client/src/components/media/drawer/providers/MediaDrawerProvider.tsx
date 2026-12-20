import React, { createContext } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import type { MediaDrawerContextType, MediaDrawerPayload } from "../types/drawer.types"

// eslint-disable-next-line react-refresh/only-export-components
export const MediaDrawerContext = createContext<MediaDrawerContextType | null>(null)

export function MediaDrawerProvider({ children }: { children: React.ReactNode }) {
    const location = useLocation()
    const navigate = useNavigate()
    const query = new URLSearchParams(location.search)
    const [, type, rawId] = query.get("media")?.match(/^(movie|tv)-(\d+)$/) ?? []
    const id = Number(rawId)
    const isDetailPage = /^\/(movie|tv)\//.test(location.pathname)
    const legacyMedia: MediaDrawerPayload | undefined = !isDetailPage && (type === "movie" || type === "tv") && Number.isSafeInteger(id) && id > 0 ? { type, id } : undefined

    const open = (payload: MediaDrawerPayload) => {
        const path = `/${payload.type}/${payload.id}`
        if (location.pathname !== path) navigate(path)
    }

    const closeAll = () => {
        query.delete("media")
        navigate({ ...location, search: query.toString() }, { replace: true })
    }

    const value = { legacyMedia, open, closeAll, isVisible: Boolean(legacyMedia) }
    return <MediaDrawerContext.Provider value={value}>{children}</MediaDrawerContext.Provider>
}
