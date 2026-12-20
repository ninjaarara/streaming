import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import viteFastify from "@fastify/vite/plugin"
import { VitePWA } from "vite-plugin-pwa"

export default defineConfig({
    root: resolve(import.meta.dirname, "src", "client"),

    plugins: [
        viteFastify({
            spa: true,
            useRelativePaths: true,
        }),

        react(),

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

                prefer_related_applications: false,
            },

            workbox:
                process.env.VITE_STANDALONE === "true"
                    ? undefined
                    : {
                          // Precache the app shell (index.html) + hashed assets.
                          // Navigations are served instantly from the SW cache
                          // (stale-while-revalidate: autoUpdate fetches the new
                          // version in the background; at most one reload stale).
                          globPatterns: ["index.html", "**/*.{js,css,svg,ico,woff2}"],

                          navigateFallback: "index.html",

                          cleanupOutdatedCaches: true,

                          clientsClaim: true,

                          skipWaiting: true,

                          runtimeCaching: [
                              {
                                  urlPattern: /^https:\/\/image\.tmdb\.org\/.*/i,
                                  handler: "StaleWhileRevalidate",

                                  options: {
                                      cacheName: "tmdb-images",

                                      cacheableResponse: {
                                          statuses: [0, 200],
                                      },

                                      expiration: {
                                          maxEntries: 500,
                                          maxAgeSeconds: 60 * 60 * 24 * 30,
                                      },

                                      fetchOptions: {
                                          mode: "no-cors",
                                      },
                                  },
                              },
                          ],
                      },

            devOptions: {
                enabled: process.env.NODE_ENV !== "production" ? true : false,
            },
        }),

        tailwindcss(),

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
        emptyOutDir: true,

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
