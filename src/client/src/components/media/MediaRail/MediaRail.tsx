import * as React from "react"
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel.tsx"
import { Skeleton } from "@/components/ui/skeleton.tsx"
import { cn } from "@/lib/utils.ts"
import { getCachedData, isCacheFresh, setCachedData } from "@/lib/swr-cache"

export interface MediaRailProps<T> {
    title?: React.ReactNode | string
    fetcher: () => Promise<{ results: T[] } | T[]>
    cacheKey?: string
    getKey: (item: T) => string | number
    renderItem: (item: T, index: number) => React.ReactNode
    limit?: number
    onSelect?: (item: T) => void
    className?: string
    itemClassName?: string
    skeletonCount?: number
    renderSkeleton?: (index: number) => React.ReactNode
    emptyMessage?: string
}

// eslint-disable-next-line react-refresh/only-export-components
export function useMediaRail<T>(fetcher: () => Promise<{ results: T[] } | T[]>, cacheKey?: string) {
    const [items, setItems] = React.useState<T[]>(() => getCachedData<T[]>(cacheKey) ?? [])
    const [isLoading, setIsLoading] = React.useState(() => (getCachedData<T[]>(cacheKey)?.length ?? 0) === 0)
    const [error, setError] = React.useState<Error | null>(null)
    const sequence = React.useRef(0)

    const fetchData = React.useCallback(async () => {
        const current = ++sequence.current
        setError(null)
        const cached = getCachedData<T[]>(cacheKey)
        const hasCached = (cached?.length ?? 0) > 0
        if (hasCached) {
            setItems(cached!)
            setIsLoading(false)
            if (isCacheFresh(cacheKey)) return
        } else {
            setIsLoading(true)
        }

        try {
            const data = await fetcher()
            if (current !== sequence.current) return
            const results = (Array.isArray(data) ? data : data.results) || []
            setItems(results)
            if (results.length > 0) setCachedData(cacheKey, results)
            setError(null)
        } catch (err) {
            if (!hasCached && current === sequence.current) {
                setError(err instanceof Error ? err : new Error(String(err)))
            }
        } finally {
            if (current === sequence.current) setIsLoading(false)
        }
    }, [fetcher, cacheKey])

    React.useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        fetchData()
        return () => { sequence.current++ }
    }, [fetchData])

    return { items, isLoading, error, refetch: fetchData }
}

export function MediaRail<T>({ title, fetcher, cacheKey, getKey, renderItem, limit, className, itemClassName, skeletonCount = 6, renderSkeleton, emptyMessage }: MediaRailProps<T>) {
    const { items, isLoading, error, refetch } = useMediaRail(fetcher, cacheKey)
    const visibleItems = limit ? items.slice(0, limit) : items

    if (error) {
        if (cacheKey?.startsWith("rail:home:cinema-")) {
            return <div className="space-y-4">{title}<button type="button" onClick={refetch} className="text-sm underline">↻ Retry</button></div>
        }
        return null
    }

    const defaultRenderSkeleton = (index: number) => (
        <div key={`skeleton-${index}`} className="space-y-3">
            <Skeleton className="aspect-2/3 w-full" />
        </div>
    )

    return (
        <div className={cn("space-y-4", className)}>
            {typeof title === "string" ? <h2 className="text-2xl font-semibold">{title}</h2> : title}
            {!isLoading && visibleItems.length === 0 && emptyMessage && <p className="text-sm text-muted-foreground">{emptyMessage}</p>}
            <Carousel
                opts={{
                    align: "start",
                    loop: false,
                    dragFree: true,
                }}
                className="w-full"
            >
                <CarouselContent className="-ml-2 md:-ml-4">
                    {isLoading
                        ? Array.from({ length: skeletonCount }).map((_, i) => (
                              <CarouselItem key={`skeleton-${i}`} className={cn("basis-[31%] pl-2 sm:basis-1/4 md:basis-1/4 md:pl-4 lg:basis-1/5 xl:basis-1/7", itemClassName)}>
                                  {renderSkeleton ? renderSkeleton(i) : defaultRenderSkeleton(i)}
                              </CarouselItem>
                          ))
                        : visibleItems.map((item, index) => (
                              <CarouselItem key={getKey(item)} className={cn("basis-[31%] pl-2 sm:basis-1/4 md:basis-1/4 md:pl-4 lg:basis-1/5 xl:basis-1/7", itemClassName)}>
                                  <div>{renderItem(item, index)}</div>
                              </CarouselItem>
                          ))}
                </CarouselContent>
                {!isLoading && items.length > 0 && (
                    <>
                        <CarouselPrevious className="hidden md:flex" />
                        <CarouselNext className="hidden md:flex" />
                    </>
                )}
            </Carousel>
        </div>
    )
}
