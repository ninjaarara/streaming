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
    subtitles?: NormalizedSubtitle[]
}

export interface NormalizedSubtitle {
    url: string
    label: string
    format: SubtitleFormat
    language?: string
    match?: "release_match" | "fps_match" | "fps_mismatch" | "unknown"
}

export interface NormalizedAudioTrack {
    language: string
    label: string
}
