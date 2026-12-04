# AgroPulse Uzbekistan

A rangeland digital twin for Uzbekistan: 24 pasture zones with seasonal condition readings,
a rotational-grazing planner, side-by-side pasture comparison, 3D terrain and 360° field
panoramas, satellite/soil telemetry and a speaking field assistant.

> **Live frontend:** <https://stich101.github.io/hacakton/> — the static build is public, but the
> data comes from the FastAPI backend, which must be deployed separately (see [`DEPLOY.md`](DEPLOY.md)).
> Without a connected API the app shows *"Seasonal readings are unavailable."*

> **Data status:** `uz-pasture-v2.0`, flagged `demo`. Readings are modelled preview values, not
> official measurements. The app states this in-product on *Data & Sources*.

## Features

| Route | What it does |
| --- | --- |
| `/` | Overview: national pasture atlas, seasonal readings, herd and climate tiles |
| `/conditions` | Per-pasture condition detail (NDVI, biomass, water, soil) with provenance |
| `/planner` | Rotational grazing plan, livestock and head-count simulation, economics |
| `/compare` | Two pastures side by side for the selected month |
| `/lab` | 3D terrain lab over the DEM |
| `/field` | 360° field panoramas per zone |
| `/vision` | Photo-based pasture diagnosis (Gemini vision, optional) |
| `/hub` | Climate and herd analytics, innovation endpoints |
| `/sources` | Dataset version, coverage and source disclosures |

## Stack

| Part | Technology |
| --- | --- |
| Frontend | React 19 + TypeScript, Vite, MapLibre GL, react-three-fiber / Three.js, `motion` |
| Backend | FastAPI (Python 3.13), pytest, SSE streaming for the assistant |
| AI / voice | Gemini (chat, vision, STT), Edge Neural TTS (default), optional ElevenLabs/Fish adapters |
| Data | OpenStreetMap / satellite tiles, local pasture dataset, optional NASA FIRMS, Copernicus, Pl@ntNet |

## Layout

```
app/        Vite + React frontend (atlas, conditions, planner, 3D lab, field 360, vision)
server/     FastAPI backend (dataset, simulations, assistant, TTS/STT, integrations)
agents/     agent assignments used to build the project
brief/      product brief
research/   source and resource notes
qa/         acceptance criteria + verification evidence
handoff/    status, feature matrix and continuity notes
```

## Run locally

Backend:

```bash
cd server
python -m venv .venv
.venv/Scripts/activate        # Windows;  source .venv/bin/activate on macOS/Linux
pip install -r requirements.txt
cp ../.env.example .env       # every key is optional; without GEMINI_API_KEY the assistant is a test double
uvicorn app.main:app --reload --port 8000
```

Frontend (proxies `/api` to `:8000`):

```bash
cd app
npm install
npm run dev                   # http://localhost:5173
```

## Checks

```bash
cd server && .venv/Scripts/python -m pytest -q      # backend suite
cd app && npm run lint && npm run build             # lint + typecheck + production build
cd app && node scripts/e2e.mjs                      # end-to-end regression suite
```

## Deployment

Frontend and backend are deployed separately — see [`DEPLOY.md`](DEPLOY.md).

## License

No license file yet — add one before distributing. Third-party attributions (OpenStreetMap,
satellite imagery providers, panorama and 3D assets) are recorded on the in-app *Data & Sources*
page and in `handoff/STATUS.md`.
