import { spawn, spawnSync } from "node:child_process"
import { existsSync, statSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { join } from "node:path"

const root = fileURLToPath(new URL("../", import.meta.url))
const service = join(root, "services", "streaming-api")
const suffix = process.platform === "win32" ? ".exe" : ""
const repaired = join(service, "target", "debug", `lightweight-api-repaired${suffix}`)
const optimized = join(service, "target", "debug", `sura-api-optimized${suffix}`)
const standard = join(service, "target", "debug", `lightweight-api${suffix}`)
const release = join(service, "target", "release", `lightweight-api${suffix}`)
let candidates = [optimized, repaired, standard].filter(existsSync)
if (!candidates.length && (!existsSync(release) || process.env.STREAMING_API_BUILD === "debug")) {
    const build = spawnSync("cargo", ["build", "--bin", "lightweight-api"], { cwd: service, stdio: "inherit", shell: process.platform === "win32" })
    if (build.status !== 0) throw new Error("Streaming API build failed.")
    candidates = [standard].filter(existsSync)
}
const executable = process.env.STREAMING_API_BUILD !== "debug" && existsSync(release)
    ? release
    : candidates.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]

if (!executable) throw new Error("Build the Streaming API first with cargo build --bin lightweight-api.")
if (!process.env.DATABASE_URL || !process.env.ADMIN_API_TOKEN) throw new Error("Streaming API configuration is missing.")

const child = spawn(executable, [], { cwd: service, env: process.env, stdio: "inherit" })
child.on("error", (error) => { console.error(error.message); process.exitCode = 1 })
child.on("exit", (code) => { process.exitCode = code ?? 1 })
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal))
