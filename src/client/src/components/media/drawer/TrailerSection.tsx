import { useRef, useState } from "react"
import { ChevronLeft, ChevronRight, Play } from "lucide-react"
import "./trailer-section.css"

interface TrailerSectionProps {
    trailers: { key: string; name: string; type: string }[]
    title: string
    backdropUrl?: string | null
}

export function TrailerSection({ trailers, title, backdropUrl }: TrailerSectionProps) {
    const [activeTrailerId, setActiveTrailerId] = useState<string | null>(null)
    const restoreFocus = useRef<string | null>(null)
    const listRef = useRef<HTMLDivElement | null>(null)
    if (!trailers.length) return null

    return (
        <section className="trailer-section" aria-label={`Trailers for ${title}`}>
            <div className="trailer-header">
                <h2>Trailers</h2>
                {trailers.length > 1 && <div className="trailer-controls">
                    <button type="button" aria-label="Previous trailers" onClick={() => listRef.current?.scrollBy({ left: -360, behavior: "smooth" })}><ChevronLeft /></button>
                    <button type="button" aria-label="Next trailers" onClick={() => listRef.current?.scrollBy({ left: 360, behavior: "smooth" })}><ChevronRight /></button>
                </div>}
            </div>
            <div className="trailer-list" ref={listRef} tabIndex={0} aria-label="Trailer list" data-lenis-prevent="true">
                {trailers.map((trailer) => {
                    const playing = activeTrailerId === trailer.key
                    return (
                        <article className="trailer-card" key={trailer.key}>
                            {playing ? (
                                <div className="trailer-player-wrap">
                                    <iframe className="trailer-player" src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(trailer.key)}?autoplay=1&playsinline=1`} title={trailer.name} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
                                    <button type="button" className="trailer-close" onClick={() => { restoreFocus.current = trailer.key; setActiveTrailerId(null) }} aria-label={`Close ${trailer.name}`}>×</button>
                                </div>
                            ) : (
                                <button type="button" className="trailer-preview" aria-label={`Play ${trailer.name}`} onClick={() => setActiveTrailerId(trailer.key)} ref={(element) => { if (element && restoreFocus.current === trailer.key) { restoreFocus.current = null; element.focus({ preventScroll: true }) } }}>
                                    <img src={`https://i.ytimg.com/vi/${encodeURIComponent(trailer.key)}/hqdefault.jpg`} alt="" loading="lazy" onError={({ currentTarget: image }) => { if (backdropUrl && image.getAttribute("src") !== backdropUrl) image.src = backdropUrl; else image.hidden = true }} />
                                    <span className="trailer-preview-play" aria-hidden="true"><Play /></span>
                                </button>
                            )}
                            <h3>{trailer.name}</h3>
                            <p>{trailer.type}</p>
                        </article>
                    )
                })}
            </div>
        </section>
    )
}
