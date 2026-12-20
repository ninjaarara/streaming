export function firstUpcomingTheatricalDate(dates: string[], today: string): string | undefined {
    const first = dates.reduce<string | undefined>((earliest, date) => !earliest || date < earliest ? date : earliest, undefined)
    return first && first > today ? first : undefined
}

export function isNotYetReleased(releaseDate: string | undefined, today = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())): boolean {
    return !!releaseDate && /^\d{4}-\d{2}-\d{2}$/.test(releaseDate) && releaseDate > today
}
