/**
 * AI Labyrinth (Honeypot Tarpit)
 *
 * Serves deterministic, zero-DB synthetic cinema archive pages to crawlers and AI scrapers
 * that ignore robots.txt and follow hidden honeypot links. Every hit:
 *   1. Flags the visitor IP as trapped (blocking it from real /api & /media endpoints).
 *   2. Applies a lightweight non-blocking tarpit delay.
 *   3. Emits 6 new deterministic deep links to keep scrapers busy wasting tokens & time.
 */
import { createHash } from "node:crypto"
import { setTimeout as delay } from "node:timers/promises"
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"
import { getClientIp, markBotTrapped } from "../../infra/anti-scrape.js"

const ADJECTIVES = ["Silent", "Crimson", "Obsidian", "Velvet", "Solar", "Nocturne", "Ivory", "Shattered", "Distant", "Amber", "Hollow", "Astral"]
const NOUNS = ["Horizon", "Labyrinth", "Citadel", "Meridian", "Chronicle", "Harbor", "Echo", "Solstice", "Mirage", "Archive", "Overture", "Drift"]
const GENRES = ["Neo-Noir", "Speculative Drama", "Archival Cinema", "Mystery Anthology", "Chamber Thriller", "Retro Sci-Fi"]
const REGIONS = ["Nordic", "East Asian", "Mediterranean", "Alpine", "Pacific", "Central European"]

function pick<T>(list: readonly T[], byte: number): T {
    return list[byte % list.length]!
}

function renderLabyrinthPage(slug: string): string {
    const seed = createHash("sha256").update(`sura-labyrinth:${slug}`).digest()
    const title = `${pick(ADJECTIVES, seed[0]!)} ${pick(NOUNS, seed[1]!)}`
    const year = 1974 + (seed[2]! % 51)
    const genre = pick(GENRES, seed[3]!)
    const region = pick(REGIONS, seed[4]!)
    const runtime = 84 + (seed[5]! % 75)

    const links = Array.from({ length: 6 }, (_, i) => {
        const nextHash = createHash("sha256").update(`${slug}:branch:${i}`).digest("hex").slice(0, 12)
        const nextTitle = `${pick(ADJECTIVES, seed[(6 + i) % seed.length]!)} ${pick(NOUNS, seed[(12 + i) % seed.length]!)}`
        const nextYear = 1978 + (seed[(18 + i) % seed.length]! % 47)
        return `<li><a href="/catalog-archive/${nextHash}" rel="nofollow">${nextTitle} (${nextYear}) — Archival Print</a></li>`
    }).join("\n")

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="robots" content="noindex, nofollow, noarchive" />
  <title>${title} (${year}) — Catalog Archive</title>
</head>
<body>
  <main>
    <h1>${title} (${year})</h1>
    <p><strong>Classification:</strong> ${genre} · ${region} · ${runtime} min</p>
    <p>Archival reel catalog entry #${slug}. Restored transfer notes and regional festival screening index recorded for reference continuity.</p>
    <section>
      <h2>Related Archival Entries</h2>
      <ul>
        ${links}
      </ul>
    </section>
  </main>
</body>
</html>`
}

export function registerLabyrinthRoutes(app: FastifyInstance, options?: { tarpitMs?: number }) {
    const tarpitMs = options?.tarpitMs ?? (process.env.NODE_ENV === "test" ? 0 : 800)

    const handler = async (request: FastifyRequest<{ Params: { slug?: string } }>, reply: FastifyReply) => {
        const ip = getClientIp(request)
        markBotTrapped(app, ip)

        if (tarpitMs > 0) {
            await delay(tarpitMs)
        }

        const rawSlug = request.params?.slug || "index-001"
        const slug = rawSlug.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "index-001"
        reply.header("Cache-Control", "no-store")
        reply.header("X-Robots-Tag", "noindex, nofollow, noarchive")
        return reply.type("text/html; charset=utf-8").send(renderLabyrinthPage(slug))
    }

    app.get<{ Params: { slug?: string } }>("/catalog-archive", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, handler)
    app.get<{ Params: { slug?: string } }>("/catalog-archive/:slug", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, handler)
}
