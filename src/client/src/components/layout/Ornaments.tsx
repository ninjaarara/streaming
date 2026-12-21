import { Ghost, Heart } from "lucide-react"
import type { SeasonalPickConfig } from "@/lib/seasonal-picks"

const gold = "#ffd677"
const spark = "M0-6Q1-1 5 0Q1 1 0 6Q-1 1-5 0Q-1-1 0-6"
const bat = "M0 0Q-5-7-17-6Q-10-3-13 3Q-6 0 0 8Q5 0 13 3Q11-4 17-6Q6-7 0 0"

function Pendant({ id }: { id: SeasonalPickConfig["id"] }) {
    switch (id) {
        case "ramadan":
            return <>
                <path fill="#15352e" stroke={gold} d="M-9 0L0-9 9 0 6 16 0 21-6 16Z" />
                <path fill="#ffb734" d="M-6 2H6L4 14H-4Z" />
                <path fill="#fff8af" d="M-2 2H2L1 14H-1Z" />
                <path stroke={gold} d="M-10 0H10M-7 16H7M0 21V24" />
            </>
        case "eid":
            return <>
                <path stroke="#cbed68" strokeWidth="3" fill="none" d="M-2 9Q-7 18-2 23M2 9Q7 14 4 19" />
                <g transform="rotate(45)">
                    <rect x="-9" y="-9" width="18" height="18" fill="#159455" stroke={gold} />
                    <path fill="#e8f680" d="M-9-9h6v6h-6zM3-9h6v6h-6zM-3-3h6v6h-6zM-9 3h6v6h-6zM3 3h6v6h-6z" />
                </g>
            </>
        case "lunar-new-year":
            return <>
                <ellipse rx="15" ry="12" fill="#e52429" stroke={gold} />
                <ellipse rx="9" ry="12" fill="#ff5230" stroke="#ffbc4d" />
                <ellipse rx="3" ry="12" fill="#ffac3d" />
                <path stroke={gold} strokeWidth="3" d="M-7-11H7M-7 11H7M0 13V21" />
                <path fill="#ff4933" d="M0 16L4 25H-4Z" />
            </>
        case "valentines":
            return <Heart x="-12" y="-12" fill="#ff497e" stroke="#ffbacc" strokeWidth="1.3" />
        case "halloween":
            return <>
                <path stroke="#87bd4c" strokeWidth="3" d="M0-7L3-14" />
                <ellipse rx="15" ry="11" fill="#ff7519" />
                <ellipse rx="9" ry="11" fill="#ffae29" />
                <path fill="#311333" d="M-10-5L-3-2-9 0ZM10-5L3-2 9 0ZM-9 2L-4 4V2L1 4 4 2V4L9 2Q0 13-9 2" />
            </>
        default: return null
    }
}

function Centre({ season }: { season: SeasonalPickConfig }) {
    switch (season.id) {
        case "ramadan":
            return <g fill={gold}>
                <path d="M7-17A18 18 0 1 0 18 7A15 15 0 0 1 7-17" />
                <path d={spark} transform="translate(9 -6) scale(1.4)" />
            </g>
        case "eid":
            return <g stroke={gold} fill="#0a533f" strokeWidth="1.4">
                <path d="M-26 13H26M-22 12V-7L-19-12-16-7V12M16 12V-7L19-12 22-7V12M-11 12V2Q-18-6 0-14Q18-6 11 2V12Z" />
                <path d="M-12 2H12M0-14V-19M-4 13V8Q0 2 4 8V13" />
            </g>
        case "independence-day":
            return <g>
                <path fill="#c91430" stroke="white" d="M-46-21H46L39 6Q0 20-39 6Z" />
                <text textAnchor="middle" y="1" fill="white" fontSize="16" fontWeight="900">HUT RI {season.anniversary}</text>
            </g>
        case "halloween":
            return <Ghost className="charm-float" x="-16" y="-16" size={32} fill="#fcf3ff" color="#512366" strokeWidth="1.6" />
        default: return <g transform={season.id === "valentines" ? "scale(1.5)" : "scale(1.16)"}><Pendant id={season.id} /></g>
    }
}

export function Ornaments({ season }: { season: SeasonalPickConfig }) {
    const { id } = season
    const flags = id === "independence-day"
    const spooky = id === "halloween"
    return <svg className="holiday-charms" viewBox="-250 0 500 54" fill="none">
        {[-1, 1].map(side => <g key={side} transform={`scale(${side} 1)`}>
            {spooky ? <>
                <path stroke="#dacbf1" strokeOpacity=".8" d="M177 0Q200 16 219 14Q230 33 248 41M199 0Q212 8 228 10Q236 20 248 24M248 0L190 32M248 0L221 43M248 0V41" />
                <path className="charm-float" fill="#30184a" stroke="#d58cff" d={bat} transform="translate(69 17)" />
            </> : <path stroke="currentColor" strokeWidth="1.3" d="M0 0Q60 29 120 0Q180 29 240 0" />}
            {flags ? Array.from({ length: 10 }, (_, i) => {
                const t = (i % 5 + .5) / 5
                return <g key={i} transform={`translate(${12 + i*24} ${58*t*(1-t)}) rotate(${26-52*t})`}>
                    <path fill="white" d="M-9 0H9V19L0 15-9 19Z" />
                    <path fill="#fa2338" d="M-9 0H9V9H-9Z" />
                </g>
            }) : <>
                {(spooky ? [130] : [60,120,180]).map((x,i) => (
                    <g key={x} transform={`translate(${x} ${i===1 ? 17 : 26}) scale(${i===1 || spooky ? 1 : .8})`}>
                        <g className="charm-swing" style={{animationDelay: -(i+side)*.8+"s", animationDuration: (3.1 + i * .31 + side * .14) + "s"}}>
                            <path stroke="currentColor" d={i===1 || spooky ? "M0-17V0" : "M0-15V0"} />
                            <Pendant id={id} />
                        </g>
                    </g>
                ))}
                {[34,89,151,212].map((x,i) => <path key={x} className="charm-star" fill="currentColor" d={spark}
                    transform={`translate(${x} ${i%2 ? 28 : 16})`} style={{animationDelay:-i*.76+"s"}} />)}
            </>}
        </g>)}
        <g transform="translate(0 21)" className="charm-centre"><Centre season={season} /></g>
    </svg>
}

export function Accents({ id, compact }: { id: SeasonalPickConfig["id"]; compact: boolean }) {
    const fixed = id === "ramadan" || id === "eid"
    const count = id === "halloween" ? 6 : compact ? 9 : 18
    return <div aria-hidden="true" className="event-accents" data-accent={id}>
        {Array.from({length: count}, (_, i) => (
            <svg key={i} viewBox="-18 -18 36 36" style={{
                left: (i*61.8+3)%98+"%", top: fixed ? (i*37+5)%96+"%" : "-32px",
                width: 12 + i%4*3, animationDuration: (fixed ? 3+i%3 : 15+i%8)+"s",
                animationDelay: -i*5.7+"s",
            }}>
                {fixed ? <path d={spark} fill={gold} transform="scale(2)" /> :
                id === "halloween" ? <path d={bat} fill="#240c37" stroke="#bf87ed" /> :
                id === "valentines" ? i%3 ? <path fill="#ff7ba1" d="M-8 9Q-14-10 9-10Q14 10-8 9" /> :
                    <Heart fill="#f74779" stroke="#ffc0d3" x="-12" y="-12" /> :
                id === "lunar-new-year" ? <path fill={gold} stroke="#eb9a29" strokeWidth="3" fillRule="evenodd" d="M-13 0a13 13 0 1 0 26 0a13 13 0 1 0-26 0M-4-4h8v8h-8Z" /> :
                    <rect x="-5" y="-10" width="10" height="20" fill={i%2 ? "white" : "#ff3348"} />}
            </svg>
        ))}
    </div>
}
