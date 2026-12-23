export interface TmdbLogoCandidate {
    file_path?: string | null
    iso_639_1?: string | null
    aspect_ratio?: number
    width?: number
    height?: number
    vote_average?: number
    vote_count?: number
}

/**
 * Picks the best full title wordmark from TMDB logos:
 * - Strongly prefers wide horizontal title logos (aspect_ratio >= 1.5) over square/icon-only
 *   emblems (e.g. standalone "A" for Avengers: Endgame).
 * - Prefers titled language logos ("en" / "id") over language-less ("null") icon marks.
 * - Breaks ties by community votes & PNG/SVG clarity.
 */
export function selectBestLogo(logos?: TmdbLogoCandidate[] | null): string | undefined {
    if (!Array.isArray(logos) || logos.length === 0) return undefined
    const valid = logos.filter((l): l is TmdbLogoCandidate & { file_path: string } => Boolean(l?.file_path))
    if (valid.length === 0) return undefined

    const score = (logo: TmdbLogoCandidate & { file_path: string }) => {
        const ratio =
            typeof logo.aspect_ratio === "number" && logo.aspect_ratio > 0
                ? logo.aspect_ratio
                : logo.width && logo.height
                  ? logo.width / logo.height
                  : 0
        const isWideWordmark = ratio >= 1.5 ? 1000 : ratio >= 1.25 ? 400 : 0
        const lang = (logo.iso_639_1 || "").toLowerCase()
        const langScore = lang === "en" ? 300 : lang === "id" ? 250 : lang ? 100 : 0
        const voteScore = Math.min(100, (logo.vote_average ?? 0) * 10 + Math.min(20, logo.vote_count ?? 0))
        return isWideWordmark + langScore + voteScore
    }

    let best = valid[0]!
    let bestScore = score(best)
    for (let i = 1; i < valid.length; i++) {
        const candidate = valid[i]!
        const s = score(candidate)
        if (s > bestScore) {
            best = candidate
            bestScore = s
        }
    }
    return best.file_path
}
