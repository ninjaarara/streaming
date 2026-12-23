// Limit decoded bytes even when the upstream uses compression or chunked transfer.
export async function readCatalogJson<T>(response: Response): Promise<T> {
    const reader = response.body?.getReader()
    if (!reader) throw new Error("Invalid upstream body")
    const chunks: Uint8Array[] = []
    let size = 0
    for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > 2 * 1024 * 1024) { await reader.cancel(); throw new Error("Invalid upstream body") }
        chunks.push(value)
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as T
}
