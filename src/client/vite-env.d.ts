/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_TMDB_API_KEY: string
    readonly VITE_LIGHTWEIGHT_API_URL?: string
    readonly VITE_STANDALONE: boolean
    readonly NODE_ENV: "development" | "production"
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}

declare const __APP_BUILD_ID__: string
