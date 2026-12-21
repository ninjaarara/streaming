import type { IncomingMessage, IncomingHttpHeaders } from "node:http"

type Segment = { body: Buffer; headers: IncomingHttpHeaders; expires: number }

export function segmentKey(method: string, path: string, headers: IncomingHttpHeaders) {
    if (method !== "GET" || path.length > 12032 || !/^\/media\?token=v1\.[\w-]+$/.test(path)) return
    if (["range", "if-range", "if-none-match", "if-modified-since", "if-match", "if-unmodified-since",
        "content-length", "transfer-encoding", "cache-control", "pragma"].some(name => name in headers)) return
    return path
}

// The web proxy never parses capabilities. Only Rust can authorize a cache fill.
// Both complete segments and unfinished writes count against the byte budget.
export class VodCache {
    private entries = new Map<string, Segment>()
    private writing = new Set<string>()
    private pending = new Map<string, Promise<void>>()
    private used = 0

    constructor(private limit = 32 * 1024 * 1024) {}

    // A short wait avoids duplicate transfers during a cold burst. Slow origins
    // or interrupted downloads must not block independently authorized viewers.
    join(key: string) {
        const existing = this.pending.get(key)
        if (existing) return { wait: existing }
        if (this.pending.size >= 128) return
        let done!: () => void
        const promise = new Promise<void>(resolve => { done = resolve })
        const release = () => {
            if (this.pending.get(key) !== promise) return
            this.pending.delete(key)
            clearTimeout(timer)
            done()
        }
        const timer = setTimeout(release, 300)
        timer.unref()
        this.pending.set(key, promise)
        return { release }
    }

    private remove(key: string) {
        const entry = this.entries.get(key)
        if (entry && this.entries.delete(key)) this.used -= entry.body.length
    }

    get(key: string) {
        const entry = this.entries.get(key)
        if (!entry) return
        if (performance.now() < entry.expires) return entry
        this.remove(key)
    }

    capture(key: string, source: IncomingMessage, started: number) {
        const headers = source.headers
        const size = Number(headers["content-length"])
        if (source.statusCode !== 200 || headers["x-sura-vod"] !== "1" || headers["content-range"] ||
            headers["set-cookie"] || headers["content-encoding"] || headers.vary ||
            !/^(video\/(mp2t|mp4|iso\.segment)|audio\/(mp4|aac)|application\/octet-stream)(;|$)/i.test(headers["content-type"] ?? "") ||
            !Number.isSafeInteger(size) || size < 1 || size > Math.min(this.limit, 4 * 1024 * 1024) ||
            this.writing.size >= 8 || this.writing.has(key) || this.get(key)) return

        const expires = started + 15000
        if (expires <= performance.now()) return
        while (this.entries.size && (this.entries.size >= 256 || this.used + size > this.limit)) {
            this.remove(this.entries.keys().next().value!)
        }
        if (this.used + size > this.limit) return
        this.writing.add(key)
        this.used += size
        const body = Buffer.allocUnsafe(size)
        let offset = 0
        source.on("data", (chunk: Buffer) => {
            if (offset + chunk.length <= size) chunk.copy(body, offset)
            offset += chunk.length
        })
        source.once("close", () => {
            this.writing.delete(key)
            if (!source.complete || offset !== size || performance.now() >= expires) {
                this.used -= size
                return
            }
            const saved: IncomingHttpHeaders = {}
            for (const name of ["content-type", "content-length", "accept-ranges", "etag", "last-modified",
                "access-control-allow-origin", "access-control-expose-headers"]) {
                if (headers[name] !== undefined) saved[name] = headers[name]
            }
            saved["cache-control"] = "private, max-age=45"
            this.entries.set(key, { body, headers: saved, expires })
        })
        return true
    }
}
