import { useEffect, useState } from "react"
import type { SeasonalPickConfig } from "@/lib/seasonal-picks"
import "./crown.css"

type EventId = SeasonalPickConfig["id"]
const gold = "#ffda76"
const red = "#ee283e"
const star = "M0-5Q1-1 5 0Q1 1 0 5Q-1 1-5 0Q-1-1 0-5"

function NightFlight() {
    return <g className="night-flight">
        <path d="M-62 9Q-24 32 25 12Q66 23 119 7" fill="none" stroke="#ffc562" strokeWidth="1.1"/>
        <image href="/seasonal/santa.webp" x="-146" y="-26" width="134" height="66"/>
        <path className="lantern-flare" fill="#fff9c5" d={star} transform="translate(-37 18)"/>
        <image className="deer" href="/seasonal/reindeer.webp" x="-25" y="-13" width="100" height="51"/>
        <image className="deer lead" href="/seasonal/reindeer.webp" x="68" y="-18" width="100" height="51"/>
    </g>
}

function Side({ id }: {id: EventId}) {
    switch (id) {
        case "lunar-new-year": return <image className="imperial-dragon" href="/seasonal/dragon.webp" x="23" y="-23" width="71" height="65"/>
        case "ramadan": return <g stroke={gold} fill="#116258" strokeWidth="1.3">
            <path d="M9 39L19 29 29 39 39 29 49 39 59 29 69 39 79 29 89 39 99 29 109 39Z"/>
            <path className="crescent" fill={gold} d="M61 5A15 15 0 1 0 75 23Q54 27 61 5Z"/>
            <path fill={gold} d={star} transform="translate(70 13)" />
        </g>
        case "eid": return <g transform="rotate(-15 60 23)" stroke={gold} strokeWidth="1.5">
            <path fill="#117050" d="M36 13H75V36H36Q27 24 36 13Z"/>
            <path fill="none" d="M36 13L44 36 53 13 62 36 70 13M35 18H67M35 31H67"/>
            <ellipse cx="75" cy="24" rx="9" ry="12" fill="#fff0ba" stroke="#db9131" strokeWidth="3"/>
            <g className="mallet"><path d="M69 4L95 28" strokeWidth="3"/><circle cx="70" cy="5" r="4" fill="#c95430"/></g>
        </g>
        case "valentines": return <g>
            <path stroke="#61ba84" strokeWidth="2" fill="none" d="M4 38Q35 18 65 31T116 31"/>
            {[20,46,83].map(x=><g key={x} transform={`translate(${x} ${x===83?30:24})`}>
                <path fill="#52ac73" d="M0 6Q-14 8-16-5Q-6-5 0 6Q9-6 15-4Q12 6 0 6"/>
                <path fill="#f43768" stroke="#ff98b7" d="M0 8Q-12 1-7-6Q-3-11 0-8Q7-11 9-4Q10 4 0 8Z"/>
                <path fill="none" stroke="#ffd0d9" d="M-6-4Q3 0 2 6M0 0L7-5"/>
            </g>)}
        </g>
        case "independence-day": return <g>
            <path fill="#fff" d="M16 39L38 25Q65 38 116 33L80 40H16"/>
            <path fill={red} d="M14 34L39 21Q56 34 104 33L85 37Q45 37 39 29L20 39Z"/>
            <g className="flag-wave">
                <path className="flag-white" fill="white" d="M40 7C58 0 67 16 90 7V29C67 38 58 22 40 29Z"/>
                <path className="flag-red" fill={red} d="M40 7C58 0 67 16 90 7V18C67 27 58 11 40 18Z"/>
            </g>
            <path stroke={gold} strokeWidth="2" d="M40 39V6"/><circle cx="40" cy="5" r="2.5" fill={gold}/>
        </g>
        case "halloween": return <g fill="#130e20" stroke="#b27bde" strokeWidth=".9">
            <circle cx="69" cy="21" r="16" fill="#ffda94" stroke="#ffb351"/>
            <path d="M12 39L40 34 44 22 32 15 25 16 31 13 27 5 36 13 45 16 41 7 46 3 46 9 51 17 61 12 64 5 64 14 52 23 56 36 95 39Z"/>
            <g className="spider"><path d="M92 39V-1M85 14L92 19 99 14M84 22L92 19 100 22"/><circle cx="92" cy="19" r="5"/></g>
        </g>
        case "christmas": return <g>
            <image href="/seasonal/fir.webp" x="25" y="-20" width="62" height="62"/>
            <path className="lantern-flare" fill="#fff4a5" d={star} transform="translate(54 -14)" />
        </g>
        case "new-year": return <g>
            <path fill="none" stroke={gold} strokeWidth="2" d="M6 35Q24 12 49 32T115 25M30 34Q24 17 36 23T26 27"/>
            <path fill="#ffbb38" stroke="#fff6aa" d="M43 39L76 11 88 32Z"/>
            <path stroke="#e6437d" strokeWidth="4" d="M55 29L60 35M63 22L70 33M71 16L80 32"/>
            <path className="horn-light" fill="#ff7eb3" d={star} transform="translate(92 10)"/><path fill={gold} d={star} transform="translate(106 19)"/>
        </g>
    }
}

function Clock({year}: {year:number}) {
    const [time, setTime] = useState(Date.now)
    const delta = new Date(year,0,1).getTime() - time
    useEffect(() => {
        let timer: number
        function update() {
            clearTimeout(timer)
            if (document.hidden) return
            const now = Date.now()
            setTime(now)
            const start = new Date(year-1,11,31).getTime()
            if (now < start) timer = window.setTimeout(update, start-now)
            else if (now < new Date(year,0,1).getTime()+15000)
                timer = window.setTimeout(update, 1000-now%1000)
        }
        update()
        document.addEventListener("visibilitychange",update)
        return () => { clearTimeout(timer); document.removeEventListener("visibilitychange",update) }
    },[year])
    const today = new Date(time)
    const counting = today.getMonth()===11 && today.getDate()===31
    const label = counting ? [3600,60,1].map((unit,i)=>String(Math.floor(Math.ceil(delta/1000)/unit)%(i?60:100)).padStart(2,"0")).join(":")
        : delta>0 ? "NEW YEAR" : "HAPPY NEW YEAR"
    return <g className={delta<=0 && delta> -15000 ? "midnight" : ""}>
        <path fill="#261540" stroke={gold} d="M-63 39Q-57 8-40 10H40Q57 8 63 39Z"/>
        <text y="31" textAnchor="middle" fontSize={counting?18:11} fontWeight="900" fill={gold} style={{fontVariantNumeric:"tabular-nums"}}>{label}</text>
        {[-1,1].map(dir=><g key={dir} transform={`translate(${dir*85} 20)`}>
            <g className="fire-flash">{Array.from({length:12},(_,i)=><path key={i} stroke={i%2?gold:"#ff8cd3"} strokeWidth="2" transform={`rotate(${30*i})`} d="M0-5V-12M0-15V-17"/>)}</g>
        </g>)}
    </g>
}

const zodiac = ["Tikus","Kerbau","Macan","Kelinci","Naga","Ular","Kuda","Kambing","Monyet","Ayam","Anjing","Babi"]

function Centre({season}: {season:SeasonalPickConfig}) {
    switch(season.id) {
        case "lunar-new-year": return <>
            {[-1,1].map(dir=><path key={dir} transform={`scale(${dir} 1)`} stroke={gold} fill="#ab2822" d="M45 36H95Q110 29 91 29Q85 17 76 26Q65 12 57 28Q38 26 45 36Z"/>)}
            <path fill="#991625" stroke={gold} strokeWidth="2" d="M-57 39L-51 16Q-38 17-35 9H35Q38 17 51 16L57 39Z"/>
            <text y="30" fontWeight="900" fontSize="12" fill={gold} textAnchor="middle">SHIO {zodiac[((season.zodiacYear ?? new Date().getFullYear())-4)%12].toUpperCase()}</text>
        </>
        case "ramadan":
        case "eid": return <g fill="#09563f" stroke={gold} strokeWidth="1.2">
            {[-1,1].map(dir=><path key={dir} transform={`scale(${dir} 1)`} d="M19 39V29Q15 25 32 16Q49 25 45 29V39M53 39V19L51 16 57 6 63 16 61 19V39M52 21H62M20 30H45"/>)}
            <path d="M-21 39V28Q-30 18 0 6Q30 18 21 28V39ZM0 6V1M-22 28H22"/>
            {season.id==="eid" ? <>
                <path fill="#166348" d="M-64 39L-57 22H57L64 39Z"/>
                <text stroke="none" fill="#ffe699" y="35" fontSize="11" fontWeight="900" textAnchor="middle">EID MUBARAK</text>
            </> : <path fill={gold} d="M-5 39V35Q0 27 5 35V39Z"/>}
        </g>
        case "valentines": return <g>
            <image href="/seasonal/birds.webp" x="-36" y="-22" width="72" height="66"/>
            <path className="rising-heart" fill="#ff729f" d="M0 0C-16-13-3-14 0-9C3-14 16-13 0 0"/>
        </g>
        case "independence-day": return <g fill={gold} stroke="#b66d1e" strokeWidth=".7">
            {[-1,1].map(dir=><path key={dir} transform={`scale(${dir} 1)`} d="M0 21L43 3 36 14 42 12 31 22 35 22 21 29 24 31 8 33 3 39 0 31Z"/>)}
            <path d="M-4 20L-6 9-13 11-9 5 4 5 7 19Z"/>
            <path fill="#bd122a" stroke="white" d="M-9 17H9V26L0 33-9 26Z"/>
            <path d={star} transform="translate(0 24)"/>
            <path stroke="white" strokeWidth="3" fill="none" d="M-23 31Q0 42 23 31"/>
        </g>
        case "halloween": return <g>
            <image href="/seasonal/cat.webp" x="-48" y="-23" width="96" height="65"/>
            <g className="cat-glint" fill="#fffac0">
                <circle cx="-28" cy="5" r=".95"/><circle cx="-13" cy="5" r=".95"/>
            </g>
        </g>
        case "new-year": return <Clock year={season.year!}/>
        case "christmas": return <NightFlight />
    }
}

export function Crown({season}: {season: SeasonalPickConfig}) {
    return <div className="nav-crown" aria-hidden="true">
        {[-1,1].map(dir=><svg key={dir} viewBox="0 0 120 40" className="crown-side"><Side id={season.id}/></svg>)}
        <svg className="crown-center" viewBox="-110 0 220 40"><Centre season={season}/></svg>
        {season.id==="christmas" && <svg className="santa-cap" viewBox="0 0 40 30">
            <path fill={red} d="M2 24Q14-9 35 12L23 11 30 24Z"/><path stroke="white" strokeWidth="6" strokeLinecap="round" d="M4 24H29"/><circle cx="35" cy="12" r="4" fill="white"/>
        </svg>}
        {["ramadan","valentines","independence-day"].includes(season.id) && <svg className="crown-flight" viewBox="0 0 60 22">
            {season.id==="independence-day" ? Array.from({length:12},(_,i)=><path key={i} transform={`translate(30 11) rotate(${i*30})`} stroke={i%2?red:"white"} strokeWidth="2" d="M0 4V11"/>)
            : <><path stroke={gold} strokeWidth="2" d="M2 11H50"/><path fill={season.id==="ramadan"?gold:"#ff628d"} d={season.id==="ramadan"?star:"M0 0Q-12-16-15-7L-11 0-15 7Q-12 16 0 0"} transform="translate(51 11)"/></>}
        </svg>}
    </div>
}
