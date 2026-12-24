export type SourceType = "hls" | "dash" | "http" | "mp4" | "mkv" | "webm"
export type SubtitleFormat = "vtt" | "srt" | "ass" | "ssa"

export interface AudioTrack {
    language: string
    label: string
}

export interface StreamMeta {
    releaseType?: string
    hdr?: string[]
    bitDepth?: string
    codec?: string
    audio?: string
    sizeLabel?: string
}

export interface Source {
    url: string
    type: SourceType
    quality: string
    audioTracks: AudioTrack[]
    provider: { id: string; name: string }
    subtitles?: Subtitle[]
    sizeBytes?: number
    meta?: StreamMeta
}

export interface Subtitle {
    url: string
    label: string
    format: SubtitleFormat
    language?: string
    match?: "release_match" | "fps_match" | "fps_mismatch" | "unknown"
}

export interface SourceResponse {
    sources: Source[]
    downloads?: Source[]
    subtitles: Subtitle[]
    sourcesStatus?: "collecting" | "complete"
}
