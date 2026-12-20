import { createRoot } from "react-dom/client"
import "@/index.css"
import App from "@/app/App"
import AppProviders from "@/app/AppProviders"
import { AppSettingsProvider } from "@/app/providers/settings-provider.tsx"

// Route TMDB API calls through our server-side proxy (api.suraweb.tech) with
// caching, so the shared TMDB key is never exposed to the browser and many
// visitors don't blow through TMDB's rate limit. The original api_key param
// (if any) is dropped — the proxy injects the real key server-side.
const TMDB_HOST = "api.themoviedb.org"
const TMDB_PROXY = import.meta.env.VITE_TMDB_PROXY_URL ?? "https://api.suraweb.tech/api/v1/tmdb/3"

const originalFetch = window.fetch.bind(window)
window.fetch = async (input, init) => {
    try {
        const url = typeof input === "string" ? new URL(input, window.location.href) : input instanceof URL ? new URL(input.href) : new URL(input.url)
        if (url.hostname === TMDB_HOST && url.pathname.startsWith("/3/")) {
            url.hostname = new URL(TMDB_PROXY).hostname
            url.pathname = `${new URL(TMDB_PROXY).pathname}${url.pathname.slice(3)}`
            url.protocol = new URL(TMDB_PROXY).protocol
            url.searchParams.delete("api_key")
            return originalFetch(url.toString(), init)
        }
    } catch {
        // fall through to normal fetch
    }
    return originalFetch(input, init)
}

createRoot(document.getElementById("root")!).render(
    <AppSettingsProvider>
        <AppProviders>
            <App />
        </AppProviders>
    </AppSettingsProvider>
)
