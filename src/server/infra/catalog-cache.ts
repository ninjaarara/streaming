import type { Redis } from "ioredis"
import { sharedLoad } from "./shared-cache.js"

// A single refresh per key, even when many visitors arrive on an expired entry.
export class CatalogCache<T> {
    private entries = new Map<string, { value: T; updated: number; retryAfter?: number }>()
    private pending = new Map<string, Promise<T>>()

    constructor(private capacity: number, private ttl: number, private maxPending: number, private redis?: Redis) {}

    async get(key: string, load: () => Promise<T>): Promise<T> {
        const entry = this.entries.get(key)
        const age = entry ? Date.now() - entry.updated : Infinity
        if (entry && age < this.ttl) return entry.value
        const stale = entry && age < this.ttl * 4
        if (stale && entry.retryAfter && Date.now() < entry.retryAfter) return entry.value
        let job = this.pending.get(key)
        if (!job) {
            if (this.pending.size >= this.maxPending) {
                if (stale) return entry.value
                throw new Error("Catalog busy")
            }
            job = Promise.resolve().then(async () => {
                if (this.redis?.status === "ready") return sharedLoad(this.redis, "sura:home:v1:" + key, this.ttl, load)
                return { value: await load(), updated: Date.now() }
            }).then(result => {
                this.entries.delete(key)
                if (this.entries.size >= this.capacity) this.entries.delete(this.entries.keys().next().value!)
                this.entries.set(key, result)
                return result.value
            }).catch(error => {
                if (stale) entry.retryAfter = Date.now() + Math.min(15000, this.ttl)
                throw error
            }).finally(() => this.pending.delete(key))
            this.pending.set(key, job)
            if (stale) void job.catch(() => undefined)
        }
        if (stale) return entry.value
        return job
    }
}
