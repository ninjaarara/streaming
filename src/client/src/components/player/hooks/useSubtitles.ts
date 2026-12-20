import { useMediaWatchContext } from "../providers/MediaWatchProvider"
import { subtitlesForSource } from "../utils/subtitle-selection"

export function useSubtitles() {
    const { state, selectSubtitle } = useMediaWatchContext()

    return {
        subtitles: state.media ? subtitlesForSource(state.media.playback.selectedSource, state.media.playback.subtitles) : [],
        selectedSubtitle: state.media?.playback.selectedSubtitle,
        selectSubtitle,
    }
}
