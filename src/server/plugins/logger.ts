import type { FastifyReply, FastifyRequest, HookHandlerDoneFunction } from "fastify"

// Color codes for console output
const colors = {
    reset: "\x1b[0m",
    green: "\x1b[32m",
    yellow: "\x1b[33m",
    red: "\x1b[31m",
    blue: "\x1b[34m",
    gray: "\x1b[90m",
}

function getStatusColor(statusCode: number): string {
    if (statusCode >= 500) return colors.red
    if (statusCode >= 400) return colors.yellow
    if (statusCode >= 300) return colors.blue
    if (statusCode >= 200) return colors.green
    return colors.reset
}

export function requestLogger(request: FastifyRequest, reply: FastifyReply, done: HookHandlerDoneFunction) {
    const route = request.routeOptions.url ?? "unknown"
    if (route.startsWith("/assets/") || request.url.startsWith("/@") || request.url.startsWith("/src")) {
        return done()
    }

    const startTime = Date.now()

    reply.raw.on("finish", () => {
        const duration = Date.now() - startTime
        if (process.env.NODE_ENV === "production" && reply.statusCode < 400 && duration < 1000) return
        const timestamp = new Date().toISOString()
        const statusColor = getStatusColor(reply.statusCode)

        console.log(
            `${colors.gray}[${timestamp}]${colors.reset} ` +
                `${request.method} ${route} ` +
                `${statusColor}${reply.statusCode}${colors.reset} ` +
                `${colors.gray}- ${duration}ms${colors.reset}`
        )
    })

    done()
}
