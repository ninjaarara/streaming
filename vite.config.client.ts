import { readFileSync, readdirSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { brotliCompressSync, constants, gzipSync } from "node:zlib"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import viteFastify from "@fastify/vite/plugin"
import { VitePWA } from "vite-plugin-pwa"

const imageCache = {
    urlPattern: /^https:\/\/image\.tmdb\.org\/.*/i,

    handler: "CacheFirst" as const,

    options: {
        cacheName: "tmdb-images-v2",

        cacheableResponse: {
            statuses: [200],
        },

        expiration: {
            maxEntries: 180,
            maxAgeSeconds: 60 * 60 * 24 * 30,
        },

    },
}

function translations(language: string) {
    const dir = resolve(import.meta.dirname, "src/client/public/locales", language)
    return Object.fromEntries(readdirSync(dir).filter(name => name.endsWith(".json")).map(name => [
        name.slice(0, -5), JSON.parse(readFileSync(resolve(dir, name), "utf8")),
    ]))
}

const BUILD_ID = process.env.APP_BUILD_ID || Date.now().toString(36)

export default defineConfig({
    define: {
        __APP_BUILD_ID__: JSON.stringify(BUILD_ID),
        __HOME_TRANSLATIONS__: JSON.stringify({ en: translations("en"), id: translations("id") }),
        // In server mode the TMDB credential stays on the server.
        ...(process.env.VITE_STANDALONE === "true" ? {} : { "import.meta.env.VITE_TMDB_API_KEY": JSON.stringify("") }),
    },
    root: resolve(import.meta.dirname, "src", "client"),

    plugins: [
        viteFastify({
            spa: true,
            useRelativePaths: true,
        }),

        react(),

        {
            name: "precompress-client-assets",
            apply: "build",
            // Vite resolves lazy imports during generateBundle. Compress only the final bytes.
            writeBundle({ dir }, bundle) {
                if (!dir) return
                writeFileSync(resolve(dir, "version.json"), JSON.stringify({ buildId: BUILD_ID }))
                if (process.env.VITE_STANDALONE === "true") return
                for (const file of Object.values(bundle)) {
                    if (!/^assets\/.+\.(js|css)$/.test(file.fileName)) continue
                    const path = resolve(dir, file.fileName)
                    const data = readFileSync(path)
                    if (data.length < 1024) continue
                    const br = brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } })
                    writeFileSync(path + ".br", br)
                    writeFileSync(path + ".gz", gzipSync(data, { level: 9 }))
                }
            },
        },

        tailwindcss(),

        VitePWA({
            registerType: "autoUpdate",

            outDir: process.env.NODE_ENV !== "production" ? resolve(import.meta.dirname, "src", "client") : resolve(import.meta.dirname, "build", "client", "client"),

            injectRegister: "auto",

            includeAssets: ["favicon.svg", "robots.txt"],

            manifest: {
                name: "SuraWeb",

                short_name: "SuraWeb",

                description: "SuraWeb — Stream movies, TV shows, and anime in HD directly in your browser.",

                lang: "en-US",

                dir: "ltr",

                start_url: "/",

                scope: "/",

                display: "standalone",

                display_override: ["window-controls-overlay", "standalone", "minimal-ui", "browser"],

                orientation: "any",

                theme_color: "#212121",

                background_color: "#212121",

                categories: ["entertainment", "video", "streaming"],

                icons: [
                    {
                        src: "/favicon.svg",
                        sizes: "any",
                        type: "image/svg+xml",
                        purpose: "any",
                    },

                    {
                        src: "/favicon.svg",
                        sizes: "any",
                        type: "image/svg+xml",
                        purpose: "maskable",
                    },
                ],

                screenshots: [
                    {
                        src: "/images/home.webp",
                        sizes: "1920x1440",
                        type: "image/webp",
                        form_factor: "wide",
                    },

                    {
                        src: "/images/phone.webp",
                        sizes: "1920x1440",
                        type: "image/webp",
                        form_factor: "wide",
                    },

                    {
                        src: "/images/drawer.webp",
                        sizes: "1920x1440",
                        type: "image/webp",
                        form_factor: "wide",
                    },

                    {
                        src: "/images/player.webp",
                        sizes: "1920x1440",
                        type: "image/webp",
                        form_factor: "wide",
                    },
                ],

                shortcuts: [
                    {
                        name: "Home",
                        short_name: "Home",
                        description: "Welcome to SuraWeb!",
                        url: "/",
                        icons: [
                            {
                                src: "/favicon.svg",
                                sizes: "any",
                                type: "image/svg+xml",
                            },
                        ],
                    },

                    {
                        name: "Browse Movies",
                        short_name: "Movies",
                        description: "Browse the latest movies",
                        url: "/movies",
                        icons: [
                            {
                                src: "/favicon.svg",
                                sizes: "any",
                                type: "image/svg+xml",
                            },
                        ],
                    },

                    {
                        name: "Browse TV Shows",
                        short_name: "TV Shows",
                        description: "Browse TV series and episodes",
                        url: "/shows",
                        icons: [
                            {
                                src: "/favicon.svg",
                                sizes: "any",
                                type: "image/svg+xml",
                            },
                        ],
                    },

                    {
                        name: "Settings",
                        short_name: "Settings",
                        description: "Configure SuraWeb to your liking.",
                        url: "/settings",
                        icons: [
                            {
                                src: "/favicon.svg",
                                sizes: "any",
                                type: "image/svg+xml",
                            },
                        ],
                    },
                ],

                prefer_related_applications: false,
            },

            workbox:
                process.env.VITE_STANDALONE === "true"
                    ? {
                          globPatterns: ["**/*.{js,css,html,svg,ico,json}"],

                          navigateFallback: "/",

                          cleanupOutdatedCaches: true,

                          clientsClaim: true,

                          skipWaiting: true,

                          runtimeCaching: [
                              imageCache,
                              {
                                  urlPattern: /^https:\/\/api\.themoviedb\.org\/.*/i,

                                  handler: "NetworkFirst",

                                  options: {
                                      cacheName: "tmdb-api",

                                      networkTimeoutSeconds: 5,

                                      expiration: {
                                          maxEntries: 100,
                                          maxAgeSeconds: 60 * 60 * 24,
                                      },

                                      cacheableResponse: {
                                          statuses: [0, 200],
                                      },
                                  },
                              },
                          ],
                      }
                    : {
                          // Precache the app shell (index.html) + hashed assets.
                          // Navigations are served instantly from the SW cache
                          // (stale-while-revalidate via autoUpdate below).
                          globPatterns: ["index.html", "**/*.{css,svg,ico,woff2}", "assets/index-*.js"],

                          // "/" instead of "index.html" — the server answers "/" with the
                          // SPA shell but literal /index.html returns 404, which made the
                          // SW's navigateFallback fail and left visitors stuck.
                          navigateFallback: "/",

                          cleanupOutdatedCaches: true,

                          clientsClaim: true,

                          skipWaiting: true,

                          runtimeCaching: [imageCache, {
                              urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/assets\/.*-[\w-]+\.js$/.test(url.pathname),
                              handler: "CacheFirst",
                              options: { cacheName: "sura-route-code-v1", expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 } },
                          }],
                      },

            devOptions: {
                enabled: process.env.NODE_ENV !== "production" ? true : false,
            },
        }),
    ],

    resolve: {
        alias: {
            "@": resolve(import.meta.dirname, "src", "client", "src"),

            "@/app": resolve(import.meta.dirname, "src", "client", "src", "app"),

            "@/features": resolve(import.meta.dirname, "src", "client", "src", "features"),

            "@/shared": resolve(import.meta.dirname, "src", "client", "src", "shared"),
        },
    },

    build: {
        // Keep OLD hashed chunks on disk. A page left open across a deploy (or a
        // stale PWA service worker) still references its original chunk names —
        // if the deploy wiped them, back-navigation crashes with "Failed to fetch
        // dynamically imported module". Old files are pruned by scripts/prune-assets
        // instead (14-day retention), so stale bundles stay resolvable.
        emptyOutDir: false,

        outDir: resolve(import.meta.dirname, "build", "client"),

        rollupOptions: {
            output: {
                // Split stable vendor libraries into their own chunks: their
                // hashes don't change on app deploys, so the browser/SW keeps
                // reusing them and only app code gets re-downloaded.
                manualChunks(id) {
                    if (!id.includes("node_modules")) return undefined

                    if (id.includes("react-dom") || (id.includes("/react/") || id.includes("scheduler"))) return "vendor-react"

                    if (id.includes("@tanstack")) return "vendor-query"

                    if (id.includes("@lorenzopant/tmdb")) return "vendor-tmdb"

                    // Everything else keeps Vite's default (lazy, per-route) splitting.
                    return undefined
                },
            },
        },
    },
})
