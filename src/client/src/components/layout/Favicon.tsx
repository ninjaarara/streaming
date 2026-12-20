import { cn } from "@/lib/utils"
import * as React from "react"

const Favicon: React.FC<React.SVGProps<SVGSVGElement>> = ({ className, ...props }) => {
    const gradId = React.useId().replace(/:/g, "")

    return (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" className={cn("h-10 w-10", className)} {...props}>
            <defs>
                <linearGradient id={`sw-bg-${gradId}`} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#18181B" />
                    <stop offset="100%" stopColor="#09090B" />
                </linearGradient>
                <linearGradient id={`sw-s-${gradId}`} x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#FF3B4E" />
                    <stop offset="55%" stopColor="#EF4444" />
                    <stop offset="100%" stopColor="#F97316" />
                </linearGradient>
            </defs>

            {/* Dark rounded square container */}
            <rect x="2" y="2" width="60" height="60" rx="16" fill={`url(#sw-bg-${gradId})`} stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" />

            {/* Upper S ribbon */}
            <path
                d="M46 18.5C46 14.9 42.9 12 38.8 12H24.5C18.7 12 14 16.4 14 21.8C14 26.8 18 30.8 23.4 31.4L29.5 32.1L23 25.5C21.6 24.4 21.4 22.8 21.4 21.8C21.4 19.9 23.1 18.5 25.2 18.5H46Z"
                fill={`url(#sw-s-${gradId})`}
            />

            {/* Lower S ribbon */}
            <path
                d="M18 45.5C18 49.1 21.1 52 25.2 52H39.5C45.3 52 50 47.6 50 42.2C50 37.2 46 33.2 40.6 32.6L34.5 31.9L41 38.5C42.4 39.6 42.6 41.2 42.6 42.2C42.6 44.1 40.9 45.5 38.8 45.5H18Z"
                fill={`url(#sw-s-${gradId})`}
            />

            {/* Center kinetic Play triangle */}
            <path d="M27.5 23.6C27.5 22.3 28.9 21.5 30 22.2L41.8 29.6C42.8 30.2 42.8 31.8 41.8 32.4L30 39.8C28.9 40.5 27.5 39.7 27.5 38.4V23.6Z" fill="#FFFFFF" />
        </svg>
    )
}

export default Favicon
