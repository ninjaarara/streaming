import type { CountryISO3166_1, DiscoverMovieParams } from "@lorenzopant/tmdb"

export interface SeasonalPickConfig {
    id: "christmas" | "new-year" | "ramadan" | "eid" | "valentines" | "lunar-new-year" | "independence-day" | "halloween"
    year?: number
    anniversary?: number
    zodiacYear?: number
    title: string
    subtitle: string
    params: DiscoverMovieParams
}

function getHijriMonthDay(date: Date): { month: number; day: number } | null {
    try {
        const parts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
            month: "numeric",
            day: "numeric",
        }).formatToParts(date)
        const month = Number(parts.find((p) => p.type === "month")?.value)
        const day = Number(parts.find((p) => p.type === "day")?.value)
        if (Number.isFinite(month) && Number.isFinite(day)) {
            return { month, day }
        }
    } catch {
        // fallback if ICU islamic calendar unavailable
    }
    return null
}

/**
 * Automatically detects upcoming/active major holidays and returns
 * the matching curated movie rail configuration for the Home page.
 * Returns null outside holiday windows so the Home page stays clean.
 */
export function getActiveSeasonalPick(now = new Date()): SeasonalPickConfig | null {
    const month = now.getMonth() + 1 // 1..12
    const day = now.getDate() // 1..31

    // 1. Christmas (Dec 1 – Dec 26)
    if (month === 12 && day >= 1 && day <= 26) {
        return {
            id: "christmas",
            title: "Christmas Picks",
            subtitle: "Christmas movies to explore",
            params: {
                with_keywords: "207317",
                sort_by: "popularity.desc",
            },
        }
    }

    // 2. New Year (Dec 27 – Jan 5)
    if ((month === 12 && day >= 27) || (month === 1 && day <= 5)) {
        return {
            id: "new-year",
            year: now.getFullYear() + (month === 12 ? 1 : 0),
            title: "New Year Picks",
            subtitle: "Celebrate the new year with feel-good movies",
            params: {
                with_genres: "35|10751",
                "vote_average.gte": 7,
                "vote_count.gte": 300,
                sort_by: "popularity.desc",
            },
        }
    }

    // Give Lunar New Year's Day priority over overlapping seasonal windows.
    const lunarDay = month <= 2 && isLunarNewYear(now)
    if (lunarDay || ((month === 1 && day >= 20) || (month === 2 && day <= 6)) &&
        !isRamadanOrEid(getHijriMonthDay(now))) return lunarPick(now)

    // 3. Ramadan & Eid al-Fitr (Islamic calendar: Ramadan month 9, or Shawwal days 1–10)
    const hijri = getHijriMonthDay(now)
    if (hijri && isRamadanOrEid(hijri)) {
        const isEid = hijri.month === 10 || hijri.day >= 25
        return {
            id: isEid ? "eid" : "ramadan",
            title: isEid ? "Eid Mubarak Picks" : "Ramadan Picks",
            subtitle: isEid ? "Heartwarming family movies to celebrate Eid" : "Inspiring & family-friendly movies for Ramadan",
            params: {
                with_genres: "10751",
                "vote_average.gte": 7,
                "vote_count.gte": 200,
                sort_by: "popularity.desc",
            },
        }
    }

    // 4. Valentine's Day (Feb 7 – Feb 16)
    if (month === 2 && day >= 7 && day <= 16) {
        return {
            id: "valentines",
            title: "Valentine's Day Picks",
            subtitle: "Romantic favorites for Valentine's Day",
            params: {
                with_genres: "10749",
                "vote_average.gte": 6.8,
                "vote_count.gte": 250,
                sort_by: "popularity.desc",
            },
        }
    }

    // 6. Indonesian Independence Day (Aug 10 – Aug 20)
    if (month === 8 && day >= 10 && day <= 20) {
        return {
            id: "independence-day",
            anniversary: now.getFullYear() - 1945,
            title: "Indonesian Cinema Picks",
            subtitle: "Celebrating Indonesian stories for Independence Day",
            params: {
                with_origin_country: "ID" as CountryISO3166_1,
                sort_by: "popularity.desc",
            },
        }
    }

    // 7. Halloween (Oct 15 – Nov 2)
    if ((month === 10 && day >= 15) || (month === 11 && day <= 2)) {
        return {
            id: "halloween",
            title: "Halloween Picks",
            subtitle: "Spooky horror & thriller movies to explore",
            params: {
                with_genres: "27",
                "vote_count.gte": 200,
                sort_by: "popularity.desc",
            },
        }
    }

    return null
}

function isRamadanOrEid(hijri: { month: number; day: number } | null) {
    return hijri && (hijri.month === 9 || (hijri.month === 10 && hijri.day <= 10))
}

function isLunarNewYear(now: Date) {
    try {
        const format = new Intl.DateTimeFormat("en-u-ca-chinese", {month:"numeric", day:"numeric"})
        return format.resolvedOptions().calendar === "chinese" &&
            ["month","day"].every(key => format.formatToParts(now).find(part => part.type === key)?.value === "1")
    } catch {
        return false
    }
}

function lunarPick(now: Date): SeasonalPickConfig {
    return {
        id: "lunar-new-year",
        zodiacYear: now.getFullYear(),
        title: "Lunar New Year Picks",
        subtitle: "Festive Asian cinema & action favorites",
        params: {
            with_genres: "28|14",
            with_origin_country: "CN" as CountryISO3166_1,
            sort_by: "popularity.desc",
        },
    }
}
