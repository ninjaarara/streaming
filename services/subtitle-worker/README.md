# Local subtitles

The player can use external subtitle tracks without a worker. The optional local
worker needs Redis, PostgreSQL, the Rust media proxy on loopback and the same
configuration as the web server. Run from the repository root on Windows.

```powershell
$d = "$env:LOCALAPPDATA\SuraWeb\subtitles"
python -m venv "$d\venv"
$py = "$d\venv\Scripts\python.exe"
& $py -m pip install -r services/subtitle-worker/requirements.txt
& $py -c "from faster_whisper.utils import download_model; import sys; download_model('tiny',output_dir=sys.argv[1])" "$d\models\whisper"
node --env-file=.env scripts/start-subtitle-worker.mjs
```

Use either the standalone command or scripts/start-all.ps1, which detects the
default venv. Restart after worker changes.

Audio alignment and Whisper require finite, unencrypted HLS with MPEG-TS
segments. Alignment checks up to seven 30-second windows per source. Redis shares the
speech masks for six hours across languages (two minutes for partial results).
The player interpolates supported shifts between anchors. It keeps the global
offset when shifts agree and ignores uncorroborated changes.
Transcription runs only on selection and can occupy the worker for a full film.
Results are shared in Redis for an hour and PostgreSQL for seven days.
Keep Redis private because queued jobs hold temporary
media capabilities. Run tests with the worker venv from this directory using
python -B -m unittest.
