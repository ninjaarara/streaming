export interface MediaDrawerPayload {
    type: "movie" | "tv"
    id: number
}

export interface MediaDrawerContextType {
    legacyMedia?: MediaDrawerPayload
    open: (payload: MediaDrawerPayload) => void
    closeAll: () => void
    isVisible: boolean
}
