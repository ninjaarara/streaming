export function parseVTT(text: string) {
    const lines = text.split(/\r?\n/)
    const cues: { start: number; end: number; text: string }[] = []
    let currentCue: { start: number; end: number; text: string } | null = null

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim()

        if (line.includes("-->")) {
            const parts = line.split("-->")
            const startStr = parts[0].trim()
            const endStr = parts[1].trim().split(" ")[0]

            const start = parseVTTTime(startStr)
            const end = parseVTTTime(endStr)

            currentCue = { start, end, text: "" }
        } else if (line === "") {
            if (currentCue) {
                cues.push(currentCue)
                currentCue = null
            }
        } else if (currentCue) {
            currentCue.text += (currentCue.text ? "\n" : "") + line
        }
    }

    if (currentCue) {
        cues.push(currentCue)
    }

    return cues
        .filter((cue) => Number.isFinite(cue.start) && Number.isFinite(cue.end) && cue.start >= 0 && cue.end > cue.start && cue.text.trim())
        .sort((a, b) => a.start - b.start || a.end - b.end)
}

function parseVTTTime(timeStr: string) {
    if (!/^(?:\d+:)?[0-5]?\d:[0-5]\d(?:[.,]\d{1,3})?$/.test(timeStr)) return NaN
    const parts = timeStr.replace(",", ".").split(":")
    let hours = 0
    let minutes = 0
    let seconds = 0

    if (parts.length === 3) {
        hours = parseFloat(parts[0])
        minutes = parseFloat(parts[1])
        seconds = parseFloat(parts[2])
    } else {
        minutes = parseFloat(parts[0])
        seconds = parseFloat(parts[1])
    }

    return hours * 3600 + minutes * 60 + seconds
}
