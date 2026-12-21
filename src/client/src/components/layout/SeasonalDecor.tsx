import { useEffect, useState, useId, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import { Accents, Ornaments } from "./Ornaments"
import { getActiveSeasonalPick, type SeasonalPickConfig } from "@/lib/seasonal-picks"
import "./seasonal.css"

export function useSeason() {
    const [season, setSeason] = useState(() => getActiveSeasonalPick())
    useEffect(() => {
        let timer: number
        function refresh() {
            document.documentElement.toggleAttribute("data-effects-paused", document.hidden)
            clearTimeout(timer)
            const now = new Date()
            const next = getActiveSeasonalPick(now)
            setSeason(prev => prev?.id === next?.id && prev?.year === next?.year ? prev : next)
            const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
            timer = window.setTimeout(refresh, midnight.getTime() - now.getTime() + 50)
        }
        refresh()
        document.addEventListener("visibilitychange", refresh)
        return () => { document.documentElement.removeAttribute("data-effects-paused"); clearTimeout(timer); document.removeEventListener("visibilitychange", refresh) }
    }, [])
    return season
}

const palette = ["#ffca42", "#58d5ff", "#ff5148", "#ffefc7", "#37df90"]
const flakes = Array.from({ length: 54 }, (_, i) => ({
    left: ((i * 61.803) % 100) + "%",
    width: 2 + i % 4,
    animationDuration: 13 + (i * 7) % 16 + "s",
    animationDelay: -(i * 5.317 % (13 + (i * 7) % 16)) + "s",
    opacity: .28 + (i % 5) * .105,
}))

// A shared falloff per color keeps the halo without a blur filter per bulb.
const depths = [19, 13, 23, 17]
const bulbs = depths.flatMap((depth, i) =>
    [.12, .31, .5, .69, .88].map((t, j) => ({
        color: (j + i * 3) % palette.length,
        phase: (j + i * 2) % 5,
        compact: j % 2 === 0,
        transform: `translate(${150 * (i + t)} ${4 * depth * t * (1 - t)}) rotate(${(t - .5) * 42})`,
    }))
)

function Garland() {
    const prefix = useId().replace(/:/g, "")
    return <svg className="festive-cord" viewBox="0 0 600 44" preserveAspectRatio="none">
        <defs>
            {palette.map((color, i) => <radialGradient key={color} id={prefix + "glow" + i}>
                <stop stopColor={color} stopOpacity=".8" />
                <stop offset="1" stopColor={color} stopOpacity="0" />
            </radialGradient>)}
        </defs>
        {depths.map((depth, i) => <path key={i} transform={`translate(${i * 150} 0)`}
            d={`M0 0 Q75 ${2 * depth} 150 0`} stroke="#238354" strokeWidth="1.6" fill="none" />)}
        {palette.map((_, phase) => (
            <g key={phase} className="festive-bulb" style={{animationDelay: -phase * 1.52 + "s"}}>
                {bulbs.filter(bulb => bulb.phase === phase).map(({color, transform, compact}) => (
                    <g key={transform} className={compact ? undefined : "wide-bulb"} transform={transform}>
                        <rect x="-2.5" y="-1" width="5" height="5" rx="1" fill="#245341" />
                        <circle cy="8" r="12" fill={`url(#${prefix}glow${color})`} />
                        <ellipse cy="8" rx="3.7" ry="5.4" fill={palette[color]} />
                        <ellipse cx="-1" cy="6.5" rx="1" ry="2" fill="white" opacity=".85" />
                    </g>
                ))}
            </g>
        ))}
    </svg>
}

export function SeasonalDecor({ season }: { season: SeasonalPickConfig }) {
    const { id, year } = season
    return <div className="festive" aria-hidden="true">
        {id === "christmas" ? <>
            <svg className="festive-snowcap" viewBox="0 0 600 18" preserveAspectRatio="none">
                <path fill="#e8f5ff" d="M0 18 Q8 5 27 5 Q64 1 99 5 T183 4 Q209 0 237 4 T319 3 Q355 -2 397 4 T501 4 Q522 1 555 5 Q590 3 600 18 Q590 9 571 9 L486 9 Q473 9 471 13 Q468 17 466 12 Q465 9 459 9 L150 9 Q145 9 143 12 Q141 15 139 11 L134 9 L25 9 Q10 9 0 18Z" />
            </svg>
            <Garland />
        </> : year ? <Celebration year={year} /> : <Ornaments season={season} />}
    </div>
}

const party = ["#ffcf54", "#ff7496", "#68e6ff", "#bb92ff", "#fff5cc"]

const compact = window.matchMedia("(max-width: 639px)")
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")

function subscribeEffects(change: () => void) {
    for (const query of [compact, reducedMotion]) query.addEventListener("change", change)
    return () => {
        for (const query of [compact, reducedMotion]) query.removeEventListener("change", change)
    }
}

function density() {
    return reducedMotion.matches ? 0 : compact.matches ? 1 : 2
}

export function Weather({ season }: { season: SeasonalPickConfig }) {
    const level = useSyncExternalStore(subscribeEffects, density)
    if (!level) return null
    const winter = season.id === "christmas"
    if (!winter && !season.year) return createPortal(<Accents id={season.id} compact={level === 1} />, document.body)
    return createPortal(
        <div aria-hidden="true" className={winter ? "festive-snow" : "festive-snow party-rain"}>
            {flakes.slice(0, level === 1 ? 23 : 54).map((style, i) => <i key={i} style={winter ? style : {
                ...style, background: party[i % party.length], rotate: i * 47 + "deg",
            }} />)}
        </div>, document.body)
}

function Celebration({ year }: { year: number }) {
    return <div className="party">
        {[-1, 1].map(side => (
            <svg key={side} className="party-burst" viewBox="-50 -50 100 100">
                {Array.from({ length: 24 }, (_, i) => (
                    <g key={i} transform={`rotate(${15 * i})`} fill={party[(i + 5 + side) % 5]}>
                        <rect x="-1.3" y={i % 2 ? 14 : 20} width="2.6" height={i % 2 ? 10 : 15} rx="1.3" />
                        <circle cy={i % 2 ? 31 : 42} r="1.8" />
                    </g>
                ))}
                <path fill="#fff8bf" d="M0-14Q1-1 12 0Q1 1 0 14Q-1 1-12 0Q-1-1 0-14" />
            </svg>
        ))}
        <div className="party-streamers">
            {/* Group the 40 ribbons into four independently drifting layers. */}
            {[0,1,2,3].map(layer => (
                <span key={layer} style={{animationDelay: -layer * .83 + "s"}}>
                    {Array.from({length: 10}, (_, j) => {
                        const i = j * 4 + layer
                        return <i key={j} style={{
                            left: (i * 37 % 100) + "%", top: (i * 17 % 34 + (i % 3)*3) + "px",
                            background: party[i % 5], rotate: i * 71 + "deg",
                        }} />
                    })}
                </span>
            ))}
        </div>
        <div className="party-cake">
            {String(year).split("").map((digit, i) => (
                <b key={i} style={{color: party[[0,1,2,0][i]]}}>{digit}</b>
            ))}
        </div>
    </div>
}
