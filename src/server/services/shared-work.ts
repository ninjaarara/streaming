// Bound concurrent requests for distinct titles. Identical requests share the result.
export class WorkBusy extends Error {}

export function sharedWork<T>(limit: number) {
    const pending = new Map<string, Promise<T>>()
    return (key: string, load: () => Promise<T>): Promise<T> => {
        const running = pending.get(key)
        if (running) return running
        if (pending.size >= limit) return Promise.reject(new WorkBusy())
        const job = Promise.resolve().then(load).finally(() => pending.delete(key))
        pending.set(key, job)
        return job
    }
}
