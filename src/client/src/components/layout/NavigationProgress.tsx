import { useEffect, useState } from "react"
import { unstable_useRouterState } from "react-router"

// Indeterminate top progress bar shown while a navigation is in flight
// (lazy route chunk still downloading / transition not committed yet).
// Without it the previous page stays visible with no feedback, which reads
// as "the site froze" on slow connections.
export default function NavigationProgress() {
    const state = unstable_useRouterState()
    const pending = !!state.pending
    const [visible, setVisible] = useState(false)

    // Delay showing slightly so instant navigations (cached chunk) don't flash.
    useEffect(() => {
        if (!pending) {
            setVisible(false)
            return
        }
        const timer = setTimeout(() => setVisible(true), 120)
        return () => clearTimeout(timer)
    }, [pending])

    if (!visible) return null

    return (
        <div className="pointer-events-none fixed top-0 left-0 z-[100] h-0.5 w-full" role="progressbar" aria-label="Loading">
            <div className="nav-progress-bar h-full bg-primary" />
        </div>
    )
}
