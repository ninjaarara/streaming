import type { SourceResponse } from "@omss/sdk"
import type { PlaybackBundle } from "../types/player.types"
import { mapSource, mapSubtitle } from "./source.mapper"
import { getPreferredSource, isLk21SubIndoSource } from "../utils/playback"

export function mapPlaybackResponse(response: SourceResponse, originalLanguage?: string): PlaybackBundle {
    const sources = response.sources.map(mapSource)
    const subtitles = response.subtitles.map(mapSubtitle)

    // Audio tracks are typically part of sources in OMSS
    // But we can extract them if needed, or just use them from the selected source
    const audioTracks = sources.length > 0 ? sources[0].audioTracks : []
    const selectedSource = getPreferredSource(sources, originalLanguage)
    const hasHardsub = selectedSource ? isLk21SubIndoSource(selectedSource) : false

    return {
        sources,
        subtitles,
        audioTracks,
        selectedSource,
        selectedSubtitle: hasHardsub ? undefined : subtitles.length > 0 ? subtitles[0] : undefined,
        selectedAudioTrack: audioTracks.length > 0 ? audioTracks[0] : undefined,
    }
}
