import { useEffect } from "react"
import { useRouteError } from "react-router-dom"
import { isChunkLoadError, recoverFromChunkError } from "@/lib/chunk-recovery"

export function RouteErrorBoundary() {
    const error = useRouteError()
    const chunkError = isChunkLoadError(error)

    useEffect(() => {
        if (chunkError) {
            recoverFromChunkError()
        }
    }, [chunkError])

    if (chunkError) {
        return (
            <div className="flex min-h-screen flex-col items-center justify-center bg-[#060608] px-6 text-center text-white">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white" />
                <p className="mt-4 text-sm text-white/70">Memperbarui halaman...</p>
            </div>
        )
    }

    return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#060608] px-6 text-center text-white">
            <h1 className="text-xl font-semibold">Halaman gagal dimuat</h1>
            <p className="mt-2 max-w-md text-sm text-white/60">
                Terjadi gangguan jaringan atau aplikasi baru saja diperbarui. Muat ulang halaman untuk melanjutkan.
            </p>
            <div className="mt-6 flex items-center gap-3">
                <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="rounded-full bg-white px-5 py-2 text-sm font-medium text-black transition-opacity hover:opacity-90"
                >
                    Muat Ulang
                </button>
                <a
                    href="/"
                    className="rounded-full border border-white/20 px-5 py-2 text-sm font-medium text-white/85 transition-colors hover:bg-white/10"
                >
                    Ke Beranda
                </a>
            </div>
        </div>
    )
}
