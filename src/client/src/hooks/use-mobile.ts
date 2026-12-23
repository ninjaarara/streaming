import * as React from "react"

const MOBILE_BREAKPOINT = 768
const DESKTOP_BREAKPOINT = 1024

export type ViewportTier = "mobile" | "tablet" | "desktop"

function getViewportTier(width: number): ViewportTier {
    if (width < MOBILE_BREAKPOINT) return "mobile"
    if (width < DESKTOP_BREAKPOINT) return "tablet"
    return "desktop"
}

export function useViewport(): ViewportTier {
    const [tier, setTier] = React.useState<ViewportTier>(() =>
        typeof window === "undefined" ? "desktop" : getViewportTier(window.innerWidth)
    )

    React.useEffect(() => {
        const mobileMql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
        const desktopMql = window.matchMedia(`(min-width: ${DESKTOP_BREAKPOINT}px)`)
        const onChange = () => setTier(getViewportTier(window.innerWidth))
        mobileMql.addEventListener("change", onChange)
        desktopMql.addEventListener("change", onChange)
        onChange()
        return () => {
            mobileMql.removeEventListener("change", onChange)
            desktopMql.removeEventListener("change", onChange)
        }
    }, [])

    return tier
}

export function useIsTouch(): boolean {
    const [isTouch, setIsTouch] = React.useState<boolean>(() =>
        typeof window === "undefined" ? false : window.matchMedia("(pointer: coarse)").matches
    )

    React.useEffect(() => {
        const mql = window.matchMedia("(pointer: coarse)")
        const onChange = () => setIsTouch(mql.matches)
        mql.addEventListener("change", onChange)
        onChange()
        return () => mql.removeEventListener("change", onChange)
    }, [])

    return isTouch
}

export function useIsMobile() {
    return useViewport() === "mobile"
}
