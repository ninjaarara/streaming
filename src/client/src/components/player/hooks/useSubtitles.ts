import { useMediaWatchContext } from "../providers/MediaWatchProvider"

export function useSubtitles() {
    const { verified, selectSubtitle } = useMediaWatchContext()
    return { ...verified, selectSubtitle }
}
