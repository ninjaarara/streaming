import type { SourceResponse } from "../types/streaming.types"
import type { PlaybackBundle } from "../types/player.types"
import { mapSource, mapSubtitle } from "./source.mapper"
import { getPreferredSource, isLk21SubIndoSource } from "../utils/playback"
import { chooseSubtitle } from "../utils/subtitle-selection"

export function mapPlaybackResponse(response: SourceResponse, originalLanguage?: string): PlaybackBundle {
    const sources = response.sources.map(mapSource)
    const subtitles = response.subtitles.map(mapSubtitle)

    const audioTracks = sources.length > 0 ? sources[0].audioTracks : []
    const selectedSource = getPreferredSource(sources, originalLanguage)
    const hasHardsub = selectedSource ? isLk21SubIndoSource(selectedSource) : false

    return {
        sources,
        subtitles,
        audioTracks,
        selectedSource,
        selectedSubtitle: hasHardsub ? undefined : chooseSubtitle(selectedSource, subtitles),
        selectedAudioTrack: audioTracks.length > 0 ? audioTracks[0] : undefined,
    }
}
