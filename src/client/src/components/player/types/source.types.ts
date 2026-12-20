import type { SourceType, SubtitleFormat } from "./streaming.types"

export interface NormalizedSource {
    url: string
    type: SourceType
    quality: string
    provider: {
        id: string
        name: string
    }
    audioTracks: NormalizedAudioTrack[]
}

export interface NormalizedSubtitle {
    url: string
    label: string
    format: SubtitleFormat
}

export interface NormalizedAudioTrack {
    language: string
    label: string
}
