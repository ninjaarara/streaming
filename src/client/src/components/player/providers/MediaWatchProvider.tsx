import { useSubtitleDurations } from "../hooks/useSubtitleDurations"
import { useSubtitleTools } from "../hooks/useSubtitleTools"
import React, { createContext, useContext, useState, useCallback, useMemo, useRef } from "react"
import type { PlayerState } from "../types/player.types"
import type { UnifiedMedia } from "../types/media.types"
import type { NormalizedSource, NormalizedSubtitle, NormalizedAudioTrack } from "../types/source.types"
import { isLk21SubIndoSource } from "../utils/playback"
import { chooseSubtitle } from "../utils/subtitle-selection"

interface MediaWatchContextType {
    state: PlayerState
    setMedia: (media: UnifiedMedia | null) => void
    setIsPlaying: (isPlaying: boolean) => void
    setIsLoading: (isLoading: boolean) => void
    setError: (error?: string) => void
    setCurrentTime: (time: number) => void
    setDuration: (duration: number) => void
    setVolume: (volume: number) => void
    setIsMuted: (isMuted: boolean) => void
    setAutoplayEnabled: (enabled: boolean) => void

    selectSource: (source: NormalizedSource) => void
    selectSubtitle: (subtitle?: NormalizedSubtitle) => void
    verified: ReturnType<typeof useSubtitleTools>
    selectAudioTrack: (track: NormalizedAudioTrack) => void
    subtitleOffset: number
    setSubtitleOffset: (offset: number) => void
}

const MediaWatchContext = createContext<MediaWatchContextType | null>(null)

export function MediaWatchProvider({ children }: { children: React.ReactNode }) {
    const [state, setState] = useState<PlayerState>({
        media: null,
        isPlaying: false,
        isLoading: true,
        currentTime: 0,
        duration: 0,
        volume: 1,
        isMuted: false,
        autoplayEnabled: true,
    })

    const [subtitleOffset, setSubtitleOffsetState] = useState(0)
    const subtitleOffsets = useRef(new Map<string, number>())
    const [manual, setManual] = useState(false)
    const explicitlyOff = useRef(false)
    const activeSourceUrl = state.media?.playback.selectedSource?.url
    const tracks = useSubtitleDurations(state.media, state.duration, manual)
    const verified = useSubtitleTools(activeSourceUrl, state.duration, state.media?.playback.selectedSubtitle, tracks)
    const setSubtitleOffset = useCallback((offset: number) => {
        if (activeSourceUrl) subtitleOffsets.current.set(activeSourceUrl, offset)
        setSubtitleOffsetState(offset)
    }, [activeSourceUrl])

    const setMedia = useCallback((media: UnifiedMedia | null) => {
        subtitleOffsets.current.clear()
        explicitlyOff.current = false
        setManual(false)
        setSubtitleOffsetState(0)
        setState((prev) => ({ ...prev, media, duration: 0, isLoading: !!media }))
    }, [])

    const setIsPlaying = useCallback((isPlaying: boolean) => {
        setState((prev) => ({ ...prev, isPlaying }))
    }, [])

    const setIsLoading = useCallback((isLoading: boolean) => {
        setState((prev) => ({ ...prev, isLoading }))
    }, [])

    const setError = useCallback((error?: string) => {
        setState((prev) => ({ ...prev, error, isLoading: false }))
    }, [])

    const setCurrentTime = useCallback((currentTime: number) => {
        setState((prev) => ({ ...prev, currentTime }))
    }, [])

    const setDuration = useCallback((duration: number) => {
        setState((prev) => ({ ...prev, duration }))
    }, [])

    const setVolume = useCallback((volume: number) => {
        setState((prev) => ({ ...prev, volume }))
    }, [])

    const setIsMuted = useCallback((isMuted: boolean) => {
        setState((prev) => ({ ...prev, isMuted }))
    }, [])

    const setAutoplayEnabled = useCallback((autoplayEnabled: boolean) => {
        setState((prev) => ({ ...prev, autoplayEnabled }))
    }, [])

    const selectSource = useCallback((source: NormalizedSource) => {
        if (source === state.media?.playback.selectedSource) return
        const disabled = explicitlyOff.current
        setManual(false)
        setSubtitleOffsetState(subtitleOffsets.current.get(source.url) ?? 0)
        setState((prev) => {
            if (!prev.media) return prev
            if (prev.media.playback.selectedSource === source) return prev
            const isHardsub = isLk21SubIndoSource(source)
            let nextSubtitle = prev.media.playback.selectedSubtitle
            if (isHardsub || disabled) {
                // LK21 already has burned-in Indonesian subtitles; turn off external overlay to avoid double subtitles
                nextSubtitle = undefined
            } else {
                nextSubtitle = chooseSubtitle(source, prev.media.playback.subtitles, nextSubtitle?.language)
            }
            return {
                ...prev,
                duration: 0,
                media: {
                    ...prev.media,
                    playback: {
                        ...prev.media.playback,
                        selectedSource: source,
                        selectedSubtitle: nextSubtitle,
                    },
                },
            }
        })
    }, [state.media?.playback.selectedSource])

    const selectSubtitle = useCallback((subtitle?: NormalizedSubtitle) => {
        explicitlyOff.current = !subtitle
        setManual(true)
        setState((prev) => {
            if (!prev.media) return prev
            return {
                ...prev,
                media: {
                    ...prev.media,
                    playback: {
                        ...prev.media.playback,
                        selectedSubtitle: subtitle,
                    },
                },
            }
        })
    }, [])

    const selectAudioTrack = useCallback((track: NormalizedAudioTrack) => {
        setState((prev) => {
            if (!prev.media) return prev
            return {
                ...prev,
                media: {
                    ...prev.media,
                    playback: {
                        ...prev.media.playback,
                        selectedAudioTrack: track,
                    },
                },
            }
        })
    }, [])

    const value = useMemo(
        () => ({
            state,
            setMedia,
            setIsPlaying,
            setIsLoading,
            setError,
            setCurrentTime,
            setDuration,
            setVolume,
            setIsMuted,
            setAutoplayEnabled,
            selectSource,
            selectSubtitle,
            verified,
            selectAudioTrack,
            subtitleOffset,
            setSubtitleOffset,
        }),
        [state, setMedia, setIsPlaying, setIsLoading, setError, setCurrentTime, setDuration, setVolume, setIsMuted, setAutoplayEnabled, selectSource, selectSubtitle, verified, selectAudioTrack, subtitleOffset, setSubtitleOffset]
    )

    return <MediaWatchContext.Provider value={value}>{children}</MediaWatchContext.Provider>
}

export function useMediaWatchContext() {
    const context = useContext(MediaWatchContext)
    if (!context) {
        throw new Error("useMediaWatchContext must be used within MediaWatchProvider")
    }
    return context
}
