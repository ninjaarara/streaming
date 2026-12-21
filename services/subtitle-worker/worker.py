"""Single-consumer local subtitle worker. Input is always a signed /media path."""
import json
import os
from pathlib import Path
import re
import statistics
import subprocess
import threading
import time
from urllib.request import build_opener, ProxyHandler, HTTPRedirectHandler
from urllib.parse import urlsplit

import psycopg
import redis

ROOT = Path(os.environ.get("SUBTITLE_HOME", Path(os.environ.get("LOCALAPPDATA", Path.home())) / "SuraWeb" / "subtitles"))
MODELS = ROOT / "models"
PREFIX = "sura:subs:v2:"
BASE = os.environ.get("LIGHTWEIGHT_API_URL", "http://127.0.0.1:8081").rstrip("/")
if urlsplit(BASE).hostname not in ("localhost", "127.0.0.1", "::1"):
    raise ValueError("The worker must share loopback with the Rust media service")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def read(path, limit):
    if not re.fullmatch(r"/media\?token=v1\.[\w-]{20,12000}", path):
        raise ValueError("Not a media capability")
    with build_opener(ProxyHandler({}), NoRedirect).open(BASE + path, timeout=18) as response:
        data = response.read(limit + 1)
        if len(data) > limit:
            raise ValueError("Limit exceeded")
        return data


def timestamp(value):
    h, m, s = value.replace(",", ".").split(":")
    return int(h)*3600 + int(m)*60 + float(s)


def subtitles(path):
    text = read(path, 2097152).decode("utf8").replace("\r", "")
    cues = []
    for block in re.split(r"\n\s*\n", text):
        timing = re.search(r"(\d+:\d+:\d+[.,]\d+)\s+-->\s+(\d+:\d+:\d+[.,]\d+).*\n", block)
        if timing:
            start, end = map(timestamp, timing.groups())
            line = re.sub(r"<[^>]*>", "", block[timing.end():]).strip()
            if end > start and line:
                cues.append([start, end, line])
    if not 1 <= len(cues) <= 6000:
        raise ValueError("Invalid track")
    return sorted(cues)


def playlist(path, depth=0):
    raw = read(path, 4194304).decode("utf-8-sig")
    if not raw.startswith("#EXTM3U") or "#EXT-X-KEY:" in raw or "#EXT-X-MAP:" in raw or "#EXT-X-BYTERANGE:" in raw:
        raise ValueError("Unsupported playlist")
    if "#EXT-X-STREAM-INF:" in raw and depth < 2:
        options = re.findall(r"#EXT-X-STREAM-INF:.*?\bBANDWIDTH=(\d+).*?\n([^\n]+)", raw)
        return playlist(min(options, key=lambda entry: int(entry[0]))[1].strip(), depth+1)
    segments = []
    position = 0
    for length, link in re.findall(r"#EXTINF:([\d.]+).*?\n([^\n]+)", raw):
        segments.append((position, link.strip()))
        position += float(length)
    if not segments or "#EXT-X-ENDLIST" not in raw or not 15 < position <= 14400:
        raise ValueError("Expected finite VOD")
    return segments, position


def pcm(paths):
    import imageio_ffmpeg
    buf = bytearray()
    for path in paths:
        buf.extend(read(path, 12*1024*1024))
        if len(buf) > 48*1024*1024:
            raise ValueError("Oversized sample")
    # No network or file protocol for untrusted input. Decode transport streams only.
    args = [imageio_ffmpeg.get_ffmpeg_exe(), "-v","error","-nostdin","-protocol_whitelist","pipe",
            "-threads","1","-f","mpegts","-i","pipe:0","-vn","-t","90","-ac","1","-ar","16000","-f","s16le","pipe:1"]
    return subprocess.run(args, input=buf, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          check=True, timeout=30).stdout


def speech_mask(audio):
    import webrtcvad
    vad = webrtcvad.Vad(2)
    return "".join("1" if vad.is_speech(audio[i:i+640], 16000) else "0"
                   for i in range(0, len(audio)-639, 640))


def align_sample(bits, cues, start):
    # Include cues just outside the window, otherwise a shift clips their
    # speech and biases the match towards zero. Normalize each candidate lag.
    import numpy as np
    n=len(bits)
    voice=np.frombuffer(bits.encode(),dtype=np.uint8).astype(float)-48
    if n<500 or voice.std()<.18:return
    pad=400
    mask=np.zeros(n+2*pad)
    for a,b,_ in cues:
        if b<start-pad/50:continue
        if a>start+(n+pad)/50:break
        mask[max(0,round((a-start)*50)+pad):max(0,round((b-start)*50)+pad)] = 1
    if not mask.any():return
    voice-=voice.mean()
    size=1<<(len(mask)-1).bit_length()
    corr=np.fft.irfft(np.fft.rfft(mask,size)*np.fft.rfft(voice,size).conj(),size)[:2*pad+1]
    sums=np.r_[0,mask.cumsum()]
    frac=(sums[n:]-sums[:-n])/n
    std=np.sqrt(frac*(1-frac))
    scores=corr/(n*voice.std()*np.maximum(std,.18))
    i=int(scores.argmax())
    if scores[i]<.35 or std[i]<.18:return
    return (pad-i)/50


def legacy_sample(bits, cues, start):
    import numpy as np
    from ffsubsync.aligners import FFTAligner
    voice = np.frombuffer(bits.encode("ascii"), dtype=np.uint8).astype(int) - 48
    mask = np.zeros(len(voice), dtype=int)
    for a,b,_ in cues:
        mask[max(0,round((a-start)*50)):max(0,round((b-start)*50))] = 1
    if len(voice)<500 or min(mask.std(), voice.std()) < 0.18:
        return None
    offset = int(FFTAligner(max_offset_samples=400).fit(voice, mask).best_offset_)
    corrected = np.roll(mask, offset)
    if offset > 0:
        corrected[:offset] = 0
    elif offset < 0:
        corrected[offset:] = 0
    if not corrected.any() or corrected.all():
        return None
    score = np.corrcoef(voice,corrected)[0,1]
    return offset/50 if score >= 0.35 else None


SAMPLE_POSITIONS = (.17, .46, .76, .055, .315, .62, .90)


def source_profile(video, cache, source):
    # Only voice activity at 20 ms resolution is shared across languages.
    key = PREFIX + "voice-v1:" + source
    cached = cache.get(key)
    if cached:
        return json.loads(cached)
    segments, duration = playlist(video)
    samples = []
    seen = set()
    deadline = time.monotonic() + 90
    for part in SAMPLE_POSITIONS:
        if time.monotonic() >= deadline:
            break
        target = duration * part
        i = max(0, next((j for j, (t, _) in enumerate(segments) if t >= target - 5), 0) - 1)
        start = segments[i][0]
        if start in seen:
            continue
        seen.add(start)
        paths = [path for t, path in segments[i:i+12] if t < start + 30]
        try:
            bits = speech_mask(pcm(paths))
        except (OSError, ValueError, subprocess.SubprocessError):
            continue
        if len(bits) >= 500:
            samples.append([part, start, bits])
    profile = [duration, samples]
    cache.set(key, json.dumps(profile), ex=21600 if len(samples) == len(SAMPLE_POSITIONS) else 120)
    return profile


def segment_offsets(points, duration):
    # Accept a local shift only with an independent nearby observation.
    # Two flat regions can represent an edit; three consistent slopes a gradual drift.
    points = sorted(points)
    good = set()
    for i, (t, offset) in enumerate(points):
        for u, other in points[i+1:]:
            if u-t >= max(30, duration*.09) and abs(offset-other) <= .45:
                good.update(((t, offset), (u, other)))
        if i >= 2:
            (a, x), (b, y) = points[i-2:i]
            if t-a >= duration*.22 and abs(offset-x) <= .005*(t-a):
                expected = x + (offset-x)*(b-a)/(t-a)
                if abs(y-expected) <= .20:
                    good.update(points[i-2:i+1])
    if len(good) < 2:
        return {"verified": False, "offset": 0}
    ordered = sorted(good)
    shifts = [o for _, o in ordered]
    median = round(statistics.median(shifts), 3)
    if max(shifts)-min(shifts) <= .45:
        return {"verified": True, "offset": median}
    # For abrupt cuts, change at the midpoint instead of stretching each dialogue.
    anchors = []
    for i, (t, offset) in enumerate(ordered):
        if i:
            prev, old = ordered[i-1]
            if abs(offset-old) > .45 and (len(ordered) < 3 or
                    abs(offset-old) > .005*(t-prev) or
                    (i >= 2 and abs(ordered[i-2][1]-old) <= .45 and
                     i+1 < len(ordered) and abs(ordered[i+1][1]-offset) <= .45)):
                mid = (prev+t)/2
                # Limit the rate of change so corrected cues remain monotone.
                radius = min((t-prev)/2, max(10, abs(offset-old)*2))
                if mid-radius > prev and mid+radius < t:
                    anchors.extend([[mid-radius, old], [mid+radius, offset]])
        anchors.append([t, offset])
    return {"verified": True, "offset": median, "segments": anchors}


def audio_offset(profile, cues):
    duration, samples = profile
    points = []
    for _, start, bits in samples:
        offset = align_sample(bits, cues, start)
        if offset is not None:
            points.append((start + len(bits)/100, offset))
    result = segment_offsets(points, duration)
    if result["verified"]:
        return result
    # Preserve the original conservative three-window estimate when the
    # padded search gives conflicting peaks.
    previous = [legacy_sample(bits, cues, start) for part, start, bits in samples
                if part in SAMPLE_POSITIONS[:3]]
    previous = [x for x in previous if x is not None]
    if len(previous) >= 2 and max(previous)-min(previous) <= .45:
        return {"verified": True, "offset": round(statistics.median(previous), 3)}
    return result


def transcribe(video):
    import numpy as np
    from faster_whisper import WhisperModel
    segments, duration = playlist(video)
    model = WhisperModel(str(MODELS/"whisper"), device="cpu", compute_type="int8", cpu_threads=2, local_files_only=True)
    cues = []
    cursor = 0
    while cursor < len(segments):
        start = segments[cursor][0]
        paths = []
        while cursor < len(segments) and segments[cursor][0]<start+30 and len(paths)<10:
            paths.append(segments[cursor][1])
            cursor += 1
        data = np.frombuffer(pcm(paths),dtype="<i2").astype("float32")/32768
        result,_ = model.transcribe(data, task="transcribe", beam_size=1, vad_filter=True, condition_on_previous_text=False)
        for line in result:
            if line.text.strip() and line.no_speech_prob<0.6 and line.end>line.start:
                cues.append([start+line.start,min(duration,start+line.end),line.text.strip()])
    if not cues:
        raise ValueError("No speech")
    return {"cues":cues}


def process(job, cache=None):
    if job["target"] == "transcribe":
        return transcribe(job["video"])
    if job["target"] == "audio":
        cues = subtitles(job["track"])
        profile = source_profile(job["video"], cache, job["source"])
        if len(profile[1]) < 2:
            raise ValueError("Audio unavailable")
        result = audio_offset(profile, cues)
        if not result["verified"] and len(profile[1]) < len(SAMPLE_POSITIONS):
            raise ValueError("Incomplete audio")
        return result
    raise ValueError("Unsupported job")


def main():
    r = redis.Redis.from_url(os.environ["REDIS_URL"],decode_responses=True,socket_timeout=10)
    db = os.environ["DATABASE_URL"]
    with psycopg.connect(db) as conn:
        conn.execute("CREATE TABLE IF NOT EXISTS sura_subtitle_results (id text PRIMARY KEY, result text NOT NULL, expires timestamptz NOT NULL)")
        conn.execute("DELETE FROM sura_subtitle_results WHERE expires <= now()")
    def heartbeat():
        while True:
            try:
                capability = "whisper" if (MODELS/"whisper/model.bin").is_file() else "audio"
                r.set(PREFIX+"online",capability,ex=30)
            except redis.RedisError:
                pass
            time.sleep(10)
    threading.Thread(target=heartbeat,daemon=True).start()
    print("Subtitle worker ready",flush=True)
    while True:
        try:
            entry = r.blpop(PREFIX+"queue",timeout=4)
            if not entry:
                continue
            task = entry[1]
            if not re.fullmatch(PREFIX+"[a-f0-9]{64}:job",task):
                continue
            raw = r.get(task)
            if not raw:
                continue
            job = json.loads(raw)
            key = task[:-4]
            with psycopg.connect(db) as conn:
                row = conn.execute("SELECT result FROM sura_subtitle_results WHERE id=%s AND expires>now()", (key,)).fetchone()
            try:
                if row:
                    value = row[0]
                else:
                    value = json.dumps(process(job, r),ensure_ascii=False)
                    if len(value.encode())>2097152:
                        raise ValueError("Oversized result")
                    with psycopg.connect(db) as conn:
                        conn.execute("INSERT INTO sura_subtitle_results VALUES (%s,%s,now()+interval '7 days') ON CONFLICT(id) DO UPDATE SET result=excluded.result, expires=excluded.expires",(key,value))
                        conn.execute("DELETE FROM sura_subtitle_results WHERE expires <= now()")
                r.set(key,value,ex=3600)
                print(job["target"],"cached" if row else "complete",flush=True)
            except Exception as error:
                print(job["target"],type(error).__name__,flush=True)
                r.set(key,'{"unavailable":true}',ex=120)
            r.delete(task)
        except (redis.RedisError,psycopg.Error,ValueError):
            time.sleep(3)


if __name__=="__main__":
    main()
