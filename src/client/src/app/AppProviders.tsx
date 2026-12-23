import { TooltipProvider } from "@/components/ui/tooltip"
import { type ReactNode } from "react"
import { TMDBProvider } from "@/app/providers/tmdb-provider"
import { ThemeProvider } from "@/app/providers/theme-provider"
import { ColorThemeProvider } from "@/app/providers/color-theme-provider"
import { HistoryProvider } from "@/app/providers/history-provider"
import { MediaDrawerProvider } from "@/features/media-drawer"
import { RouteErrorBoundary } from "@/components/layout/RouteErrorBoundary"
import "@/app/i18n/i18n"
import "lenis/dist/lenis.css"
import { createBrowserRouter, RouterProvider } from "react-router-dom"
import { useMemo } from "react"

// A data router (instead of plain BrowserRouter) exposes navigation state
// (useNavigation / useRouterState) that the top progress bar relies on.
export default function AppProviders({ children }: { children: ReactNode }) {
    const router = useMemo(
        () =>
            createBrowserRouter([
                {
                    path: "*",
                    element: <MediaDrawerProvider>{children}</MediaDrawerProvider>,
                    errorElement: <RouteErrorBoundary />,
                },
            ]),
        [children],
    )
    return (
        <ThemeProvider defaultTheme="dark" storageKey="app-theme">
            <ColorThemeProvider>
                <TooltipProvider delayDuration={150}>
                    <TMDBProvider>
                            <HistoryProvider>
                                <RouterProvider router={router} />
                            </HistoryProvider>
                    </TMDBProvider>
                </TooltipProvider>
            </ColorThemeProvider>
        </ThemeProvider>
    )
}
