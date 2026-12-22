// Preload route chunks when a nav link is touched/hovered so the lazy import
// has already finished by the time navigation commits.
const PRELOADERS: Record<string, () => Promise<unknown>> = {}

export function registerPreloader(path: string, loader: () => Promise<unknown>) {
    PRELOADERS[path] = loader
}

export function preloadRoute(to: string) {
    PRELOADERS[to]?.()
}
