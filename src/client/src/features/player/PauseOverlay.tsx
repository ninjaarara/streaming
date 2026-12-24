import React from "react"
import type { UnifiedMedia } from "./types/media.types"

interface PauseOverlayProps {
    media: UnifiedMedia
    visible: boolean
}

/**
 * Kept mounted while the player is open so the title logo stays decoded in GPU memory
 * and appears instantaneously (0ms, no reload/flicker) on every pause.
 */
export const PauseOverlay = React.memo(function PauseOverlay({ media, visible }: PauseOverlayProps) {
    return (
        <div
            aria-hidden={!visible}
            className={`pointer-events-none absolute bottom-16 left-0 z-20 max-w-[92%] px-4 pb-1 transition-opacity duration-200 sm:bottom-20 sm:max-w-2xl sm:px-6 ${
                visible ? "visible opacity-100" : "invisible opacity-0"
            }`}
        >
            <div className="relative">
                {media.logoUrl ? (
                    <img
                        src={media.logoUrl.startsWith("http") ? media.logoUrl : `https://image.tmdb.org/t/p/w500${media.logoUrl}`}
                        alt={media.title}
                        loading="eager"
                        decoding="sync"
                        fetchPriority="high"
                        className="max-h-24 max-w-[320px] object-contain object-left drop-shadow-lg"
                    />
                ) : (
                    <h2 className="text-2xl font-bold text-white drop-shadow-lg sm:text-3xl">
                        {media.title}
                        {media.type === "tv" && media.seasonNumber != null && (
                            <span className="ml-2 align-middle text-base font-medium text-zinc-300">
                                S{media.seasonNumber}·E{media.episodeNumber}
                            </span>
                        )}
                    </h2>
                )}
                <div className="mt-1.5 flex items-center gap-2 text-sm text-zinc-300 drop-shadow">
                    {media.releaseDate && <span>{new Date(media.releaseDate).getFullYear()}</span>}
                    {media.runtime ? <span>· {Math.floor(media.runtime / 60)}h {media.runtime % 60}m</span> : null}
                    {media.rating ? <span>· ★ {media.rating.toFixed(1)}</span> : null}
                </div>
                {media.overview && (
                    <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-zinc-100 drop-shadow-md">{media.overview}</p>
                )}
            </div>
        </div>
    )
})
