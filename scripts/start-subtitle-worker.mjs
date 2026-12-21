import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { homedir } from "node:os"

const root = process.env.SUBTITLE_HOME || join(process.env.LOCALAPPDATA || homedir(), "SuraWeb", "subtitles")
const python = process.env.SUBTITLE_PYTHON || join(root,"venv",process.platform === "win32" ? "Scripts/python.exe" : "bin/python")
if (!existsSync(python)) throw Error("Install subtitle worker dependencies first")
const env = { ...process.env, SUBTITLE_HOME:root, OMP_NUM_THREADS:"2", OPENBLAS_NUM_THREADS:"1" }
for (const name of ["ADMIN_API_TOKEN","LIGHTWEIGHT_API_TOKEN","MEDIA_SIGN_KEY","SESSION_SECRET","TMDB_API_KEY","VITE_TMDB_API_KEY","SUBDL_API_KEY"]) delete env[name]
const child = spawn(python, ["-B","services/subtitle-worker/worker.py"], {stdio:"inherit", windowsHide:true, env})
child.on("exit", code => process.exitCode=code ?? 1)
for (const signal of ["SIGINT","SIGTERM"]) process.on(signal,()=>child.kill(signal))
