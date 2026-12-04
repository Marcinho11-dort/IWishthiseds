# Implementation State & External Onboarding Handoff

> Immersive UHI & GENKUB milestone implemented and verified (`tashkent-preview@1`, OpenFreeMap + Central Tashkent S3DB GeoJSON patch, 8 verified CC-licensed Wikimedia Commons Street Explorer nodes, `GET /api/point-context`, `GENKUB` CC BY 4.0 Three.js companion + `Aero` fallback). See [STATUS.md](STATUS.md) and [FEATURE-MATRIX.md](FEATURE-MATRIX.md).

## 1. Run, Build & Verify

```powershell
# Backend (serves tashkent-preview@1 by default; preserves demo-basin@1)
cd server
.venv\Scripts\python -m uvicorn app.main:app --port 8000

# Frontend dev server (proxies /api -> :8000)
cd app
npm run dev

# Refresh Tashkent S3DB 3D buildings & Wikimedia street imagery cache (optional)
server\.venv\Scripts\python server\tools\make_tashkent_osm_3d.py
server\.venv\Scripts\python server\tools\fetch_tashkent_street_imagery.py

# Backend test suite (57 passed)
cd server
.venv\Scripts\python -m pytest -q

# Frontend lint & build (0 warnings, 0 errors)
cd app
npm run lint
npm run build

# Core end-to-end verification (52/52 passed, 0 errors) & Immersive + GENKUB checks (10/10 passed + WebM)
cd app
node scripts/e2e.mjs http://localhost:5173
node scripts/verify_immersive_genkub.mjs http://localhost:5173
```

## 2. Optional External Adapter Configuration

1. **Official hackathon materials (`/owner`)**: Use `/owner` Material inspection & conversion to stage and activate the official study city dataset (automatically updates geography, timeline, rankings, point-context queries, and capability panels).
2. **Groq LLM & Whisper STT (`server/.env`)**: Set `GROQ_API_KEY` (and optional `GROQ_API_KEY_BACKUP`) to enable live `openai/gpt-oss-120b` tool calling and microphone transcription instead of `MockLLM`.
3. **ElevenLabs TTS (`server/.env`)**: Keep `TTS_PROVIDER=edge` (`en-US-AnaNeural`) active for testing, or set `TTS_PROVIDER=elevenlabs`, `ELEVENLABS_API_KEY`, and `ELEVENLABS_VOICE_ID` when explicitly ready.
4. **Live MapillaryJS street sequences (`app/.env`)**: Set `VITE_MAPILLARY_TOKEN` if extending Street Explorer beyond the 8 offline-cached CC-licensed Wikimedia Commons Tashkent viewpoints.
5. **Custom Spline `.splinecode` runtime (`app/.env`)**: If providing an exported Spline copy of `@kubrakgv`'s *GENKUB - Greeting robot* (`CC BY 4.0`), verify export permissions/mouth object bindings and configure `VITE_GENKUB_SPLINECODE_URL`.
