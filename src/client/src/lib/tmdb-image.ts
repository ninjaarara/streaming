const TMDB_IMAGE_SIZE = /^(https:\/\/image\.tmdb\.org\/t\/p\/)(?:original|[wh]\d+)\//

export function resizeTmdbImage(url: string, size: `w${number}`) {
    return url.replace(TMDB_IMAGE_SIZE, `$1${size}/`)
}

export function tmdbImageSrcSet(url: string, widths: readonly number[]) {
    if (!TMDB_IMAGE_SIZE.test(url)) return undefined
    return widths.map((width) => `${resizeTmdbImage(url, `w${width}`)} ${width}w`).join(", ")
}
