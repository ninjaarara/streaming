import { createRoot } from "react-dom/client"
import "@/index.css"
import App from "@/app/App"
import AppProviders from "@/app/AppProviders"
import { AppSettingsProvider } from "@/app/providers/settings-provider.tsx"
import { markVersionSkewed, recoverFromChunkError } from "@/lib/chunk-recovery"

declare const __APP_BUILD_ID__: string

// Handle Vite's built-in preload error event (fired when a stale tab requests a renamed chunk after deploy)
window.addEventListener("vite:preloadError", (event) => {
    event.preventDefault()
    recoverFromChunkError()
})

// Route TMDB API calls through our own same-origin server-side proxy (/api/v1/tmdb/*)
// with Redis caching, so the shared TMDB key is never exposed to the browser and many
// visitors never blow through TMDB's rate limit.
const TMDB_HOST = "api.themoviedb.org"
const TMDB_PROXY = import.meta.env.VITE_TMDB_PROXY_URL ?? `${window.location.origin}/api/v1/tmdb`

const originalFetch = window.fetch.bind(window)
window.fetch = async (input, init) => {
    let targetUrl: URL | undefined
    try {
        const url = typeof input === "string" ? new URL(input, window.location.href) : input instanceof URL ? new URL(input.href) : new URL(input.url)
        targetUrl = url
        if (url.hostname === TMDB_HOST && url.pathname.startsWith("/3/")) {
            const proxyBase = new URL(TMDB_PROXY, window.location.origin)
            url.protocol = proxyBase.protocol
            url.host = proxyBase.host
            url.pathname = `${proxyBase.pathname.replace(/\/$/, "")}/${url.pathname.slice(3)}`
            url.searchParams.delete("api_key")
            input = url.toString()
            targetUrl = url
        }
    } catch {
        // fall through to normal fetch
    }
    const response = await originalFetch(input, init)
    if (import.meta.env.PROD && targetUrl?.origin === window.location.origin) {
        const serverVersion = response.headers.get("X-App-Version")
        if (serverVersion && typeof __APP_BUILD_ID__ === "string" && __APP_BUILD_ID__ && serverVersion !== __APP_BUILD_ID__) {
            markVersionSkewed()
        }
    }
    return response
}

createRoot(document.getElementById("root")!).render(
    <AppSettingsProvider>
        <AppProviders>
            <App />
        </AppProviders>
    </AppSettingsProvider>
)
