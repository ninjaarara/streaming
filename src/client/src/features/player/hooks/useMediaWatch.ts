import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import type { TVEpisodeItem } from "@lorenzopant/tmdb"
import type { MediaType } from "../types/media.types"
import { useMediaDetails } from "./useMediaDetails"
import { useMediaSources } from "./useMediaSources"
import { mapMovieToUnified, mapTvEpisodeToUnified } from "../mappers/media.mapper"
import { mapPlaybackResponse } from "../mappers/playback.mapper"
import { useMediaWatchContext } from "../providers/MediaWatchProvider"
import { useHistory } from "@/hooks/use-history"
import { findSourceWithOriginalAudio } from "../utils/audio-language"
import { isLk21SubIndoSource } from "../utils/playback"
import { chooseSubtitle } from "../utils/subtitle-selection"

export function useMediaWatch(id: string, type: MediaType, season?: number, episode?: number) {
    const { setMedia, mergePlayback, setError, setIsLoading } = useMediaWatchContext()
    const { addMovie, addEpisode } = useHistory()
    const { t } = useTranslation("player")
    const { details, isLoading: detailsLoading, error: detailsError } = useMediaDetails(id, type, season, episode)
    const { sources, isLoading: sourcesLoading, error: sourcesError } = useMediaSources(id, type, season, episode)
    const recordedKeyRef = useRef<string>("")
    const loadedMediaKeyRef = useRef<string>("")

    useEffect(() => {
        if (detailsLoading) return
        const recordKey = `${type}:${id}:${season ?? 0}:${episode ?? 0}`
        if (recordedKeyRef.current === recordKey) return

        if (type === "movie" && details.movie) {
            recordedKeyRef.current = recordKey
            addMovie(details.movie)
        } else if (type === "tv" && details.show && details.episode) {
            recordedKeyRef.current = recordKey
            addEpisode({
                ...(details.episode as unknown as TVEpisodeItem),
                show_id: details.show.id,
                tvshowtitle: details.show.name,
                backdrop_path: details.show.backdrop_path,
                poster_path: details.show.poster_path,
            })
        }
    }, [details, detailsLoading, id, type, season, episode, addMovie, addEpisode])

    useEffect(() => {
        if (detailsError || sourcesError) {
            setError(detailsError || sourcesError)
            return
        }

        if (!detailsLoading && !sourcesLoading && sources && sources.sources.length > 0) {
            let cancelled = false

            const prepare = async () => {
                const originalLanguage = type === "movie" ? details.movie?.original_language : details.show?.original_language
                const playback = mapPlaybackResponse(sources, originalLanguage)

                if (originalLanguage && playback.sources.length > 1) {
                    const preferredOriginalAudioSource = await findSourceWithOriginalAudio(playback.sources, originalLanguage)
                    if (!cancelled && preferredOriginalAudioSource) {
                        playback.selectedSource = preferredOriginalAudioSource
                        if (isLk21SubIndoSource(preferredOriginalAudioSource)) {
                            playback.selectedSubtitle = undefined
                        } else {
                            playback.selectedSubtitle = chooseSubtitle(preferredOriginalAudioSource, playback.subtitles, playback.selectedSubtitle?.language)
                        }
                    }
                }

                if (cancelled) return

                const mediaKey = `${type}:${id}:${season ?? 0}:${episode ?? 0}`
                if (loadedMediaKeyRef.current === mediaKey) {
                    mergePlayback(playback)
                    return
                }

                let unified
                if (type === "movie" && details.movie) {
                    unified = mapMovieToUnified(details.movie, playback)
                } else if (type === "tv" && details.show && details.episode) {
                    unified = mapTvEpisodeToUnified(details.show, details.episode, playback)
                }

                if (unified) {
                    loadedMediaKeyRef.current = mediaKey
                    setMedia(unified)
                    setIsLoading(false)
                } else {
                    setError(t("states.error"))
                }
            }

            void prepare()

            return () => {
                cancelled = true
            }
        }
    }, [details, sources, detailsLoading, sourcesLoading, detailsError, sourcesError, id, type, season, episode, setMedia, mergePlayback, setError, setIsLoading, t])

    return {
        isLoading: detailsLoading || sourcesLoading,
        unavailable: !sourcesLoading && !sourcesError && sources?.sources.length === 0,
        error: detailsError || sourcesError,
    }
}
