export type SourceType = "hls" | "dash" | "http" | "mp4" | "mkv" | "webm"
export type SubtitleFormat = "vtt" | "srt" | "ass" | "ssa"

export interface AudioTrack {
    language: string
    label: string
}

export interface Source {
    url: string
    type: SourceType
    quality: string
    audioTracks: AudioTrack[]
    provider: { id: string; name: string }
}

export interface Subtitle {
    url: string
    label: string
    format: SubtitleFormat
}

export interface SourceResponse {
    sources: Source[]
    subtitles: Subtitle[]
}
