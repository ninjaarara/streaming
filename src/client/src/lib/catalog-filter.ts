// Junk TV genres that pollute trending/popular rails: News (10763), Reality (10764),
// Soap / sinetron (10766), Talk (10767), Politics (10768).
export const EXCLUDED_TV_GENRE_IDS = [10763, 10764, 10766, 10767, 10768]

export function isJunkTvItem(item: { genre_ids?: number[] } | undefined): boolean {
    const ids = item?.genre_ids ?? []
    return EXCLUDED_TV_GENRE_IDS.some((id) => ids.includes(id))
}
