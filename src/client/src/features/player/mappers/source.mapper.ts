import type { Source, Subtitle, AudioTrack } from "../types/streaming.types"
import type { NormalizedSource, NormalizedSubtitle, NormalizedAudioTrack } from "../types/source.types"

export function mapSource(source: Source): NormalizedSource {
    return {
        url: source.url,
        type: source.type,
        quality: source.quality,
        provider: {
            id: source.provider.id,
            name: source.provider.name,
        },
        audioTracks: source.audioTracks.map(mapAudioTrack),
        subtitles: source.subtitles?.map(mapSubtitle),
    }
}

export function mapSubtitle(subtitle: Subtitle): NormalizedSubtitle {
    return {
        url: subtitle.url,
        label: subtitle.label,
        format: subtitle.format,
        language: subtitle.language,
        match: subtitle.match,
    }
}

export function mapAudioTrack(audioTrack: AudioTrack): NormalizedAudioTrack {
    return {
        language: audioTrack.language,
        label: audioTrack.label,
    }
}
