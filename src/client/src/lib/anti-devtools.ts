/**
 * Production-only Anti-DevTools deterrent.
 * Note: Browser-side anti-devtools is deterrent-only; core security lives server-side
 * (signed /media tokens, HttpOnly UA-bound sessions, rate limiting, and AI Labyrinth).
 */
export function setupAntiDevTools(onDetect?: (open: boolean) => void): () => void {
    if (!import.meta.env.PROD) return () => undefined

    const onContextMenu = (e: MouseEvent) => e.preventDefault()

    const onKeyDown = (e: KeyboardEvent) => {
        const key = e.key.toLowerCase()
        const target = e.target as HTMLElement | null
        const typing = !!target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
        const mod = e.ctrlKey || e.metaKey
        const inspectCombo = mod && (e.shiftKey || e.altKey) && ["i", "j", "c"].includes(key)
        const viewSource = mod && key === "u"

        if (key === "f12" || (!typing && (inspectCombo || viewSource))) {
            e.preventDefault()
            e.stopPropagation()
        }
    }

    document.addEventListener("contextmenu", onContextMenu)
    document.addEventListener("keydown", onKeyDown, true)

    // Lightweight docked-DevTools heuristic (desktop non-touch only, polled gently every 2.5s)
    const isDesktopPointer = window.matchMedia("(pointer: fine)").matches
    let lastOpen = false
    const timer = isDesktopPointer
        ? window.setInterval(() => {
              const widthGap = window.outerWidth - window.innerWidth
              const heightGap = window.outerHeight - window.innerHeight
              const open = widthGap > 180 || heightGap > 180
              if (open) {
                  document.querySelectorAll("video").forEach((v) => {
                      if (!v.paused) v.pause()
                  })
              }
              if (open !== lastOpen) {
                  lastOpen = open
                  onDetect?.(open)
              }
          }, 2500)
        : undefined

    return () => {
        document.removeEventListener("contextmenu", onContextMenu)
        document.removeEventListener("keydown", onKeyDown, true)
        if (timer !== undefined) window.clearInterval(timer)
    }
}
