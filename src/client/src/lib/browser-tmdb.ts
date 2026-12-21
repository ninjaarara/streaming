import { TMDB } from "@lorenzopant/tmdb"

// The SDK currently keeps its transport URL on the shared client. Check its
// shape before changing it so an SDK upgrade cannot silently expose a key.
export function createBrowserTmdb(key: string, options: ConstructorParameters<typeof TMDB>[1], proxyOrigin?: string) {
    const tmdb = new TMDB(proxyOrigin ? "server-proxy" : key, options)
    if (proxyOrigin) {
        const client: unknown = Reflect.get(tmdb, "client")
        if (!client || typeof client !== "object" || Reflect.get(client, "baseUrl") !== "https://api.themoviedb.org/3") {
            throw new Error("Unsupported TMDB transport")
        }
        Reflect.set(client, "baseUrl", `${proxyOrigin}/api/v1/tmdb`)
    }
    return tmdb
}
