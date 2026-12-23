#!/usr/bin/env node
/**
 * Cross-platform asset pruner for build/client/client/assets.
 *
 * Keeps:
 *  - Every file referenced by the current .vite/manifest.json (and its .br/.gz pair)
 *  - Non-entry lazy chunks newer than PRUNE_DAYS (default 14) so open tabs never break
 *
 * Prunes:
 *  - Stale entry chunks (assets/index-*.js / assets/index-*.css) not in the active manifest
 *    so Workbox PWA precache never bloats with old entry bundles.
 *  - Any non-active chunk older than PRUNE_DAYS (or all non-active chunks with --clean).
 */
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync } from "node:fs"
import { join, resolve } from "node:path"

const root = resolve(import.meta.dirname, "..")
const distDir = join(root, "build", "client", "client")
const assetsDir = join(distDir, "assets")
const manifestPath = join(distDir, ".vite", "manifest.json")

if (!existsSync(assetsDir)) process.exit(0)

const cleanAll = process.argv.includes("--clean")
const days = Number(process.env.PRUNE_DAYS ?? 14)
const cutoff = Date.now() - days * 24 * 60 * 60 * 1000

const active = new Set()
if (existsSync(manifestPath)) {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))
    for (const entry of Object.values(manifest)) {
        for (const list of [[entry.file], entry.css ?? [], entry.assets ?? []]) {
            for (const rel of list) {
                if (!rel) continue
                const name = rel.replace(/^assets\//, "")
                active.add(name)
                active.add(`${name}.br`)
                active.add(`${name}.gz`)
            }
        }
    }
}

let removed = 0
for (const name of readdirSync(assetsDir)) {
    if (active.has(name)) continue
    const full = join(assetsDir, name)
    const st = statSync(full)
    if (!st.isFile()) continue
    const isStaleEntry = /^index-[\w-]+\.(js|css)(\.(br|gz))?$/.test(name)
    if (cleanAll || isStaleEntry || st.mtimeMs < cutoff) {
        unlinkSync(full)
        removed++
    }
}

console.log(`Pruned ${removed} stale asset file(s) from ${assetsDir}`)
