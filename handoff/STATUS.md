# Shared implementation handoff

## Active milestone summary

- **Current implementation**: **Immersive Street Explorer, Evidence-Led UHI Interface & GENKUB Companion** (building cleanly atop `tashkent-preview@1`, OpenFreeMap + raw OSM S3DB Central Tashkent patch, Edge TTS, and obsidian/slate/white/cyan theme).
- **What was built & verified**:
  1. **Isolated Street Explorer + Integrated 3-Mode Workspace (`app/src/components/StreetExplorer.tsx`, `/lab/street`, `server/tools/fetch_tashkent_street_imagery.py`)**:
     - Cached 8 real geotagged, CC-licensed Wikimedia Commons street-level photographs across Central Tashkent (`app/public/street_imagery/`, `app/public/data/tashkent_street_nodes.json`), including a connected 6-node walking graph across Amir Temur Square & Sayilgoh Pedestrian Corridor plus Mustaqillik/Ankhor Park and Tashkent City Park contrast points.
     - Displays real street photos with interactive zoom/pan, compass heading, clickable in-scene linked neighbor navigation across `>= 3` positions, image hotspots scoped honestly to cell resolution, provider/author/license/capture-date attribution (strictly separate from thermal date), synchronized corner thermal mini-map, and explicit **No-Imagery Coverage Gap** state (`Salor Canal East [69.2952, 41.3118]`) alongside live provider constraint table (`Wikimedia Commons: active`, `MapillaryJS: adapter prepared — needs VITE_MAPILLARY_TOKEN`, `Yandex Panoramas: 100 req/day limit & third-party MapLibre overlay restriction`).
  2. **Spatial Point-Context Backend (`server/app/dataset.py`, `GET /api/point-context`, `server/tests/test_visual_reset.py`)**:
     - Validates WGS84 `[lon, lat]` order (rejects swapped `[lat, lon]` with HTTP 400 `invalid_coordinates`), returns containing ~290×220 m cell LST & coverage, within-city anomaly vs. study mean (distinguished from rural-baseline SUHI), nearby facilities with planar distance (`m`) and park-vs-cooling-center disclosure, route exposure context, explicitly unconfigured live weather/air-temp status, and inspectable `provenance.result_id`.
  3. **Coherent UHI Interface Enhancements (`ImmersiveIntro.tsx`, `Explore.tsx`, `AreaCard.tsx`, `Compare.tsx`, `Pages.tsx`, `MapView.tsx`)**:
     - Distinct 3-mode selector (`Analysis 2D` | `City 3D` | `Street Explorer`).
     - Skippable welcome & 3-story entry overlay (`"Explore urban heat. Understand the evidence. Plan cooler places."` via `?intro=1` or first non-automated browser load).
     - Earthrise-inspired `"Show me…"` menu, 3-stop interactive `Heat Walk` story (with speech cancellation on user input), `Observation Timeline` date pill bar, computed `Findings` + *"Got it / Not clear"* concept helper, shareable/printable **Location Dossier** portal modal, `Side-by-Side | Blink A/B | Difference Δ°C` compare views with compatibility caveats, Editable-Sentence Cooling Brief on `/plan`, and Dataset/Imagery Capability Panel on `/sources`.
     - Synchronized Before/After 3D building geometry audit at `/lab/buildings3d` (`tashkent_osm_3d.geojson`).
  4. **GENKUB 3D Companion + Aero Fallback (`app/src/components/Creature.tsx`, `AssistantDock.tsx`, `CreatureLab.tsx`)**:
     - Three.js adaptation inspired by `@kubrakgv`'s CC BY 4.0 *GENKUB - Greeting robot* (`https://community.spline.design/file/8cfb6748-f3dd-44dd-89fb-f46c7ab4186e`), restyled to satin obsidian-black (`#202736`), white LEDs, and cyan (`#76D5FF`) accents with cursor tracking, pointer target arbitration, 8 states (`idle`, `greeting`, `listening`, `thinking`, `speaking`, `ack`, `muted`, `error`), attack/release audio-amplitude mouth/chest-ring modulation (instant close on `Stop`/mute/idle), `Aero` fallback switcher, and SVG static fallback.

## Verified Checks (current run)

- **Backend tests**: `cd server; .venv\Scripts\python -m pytest -q` → **57 passed** (includes 4 point-context tests for valid lookup, provenance retrieval, swapped-coordinate rejection, outside-grid lookup, and missing observation cells).
- **Frontend lint & build**: `cd app; npm run lint` (`0 warnings, 0 errors`), `npm run build` (`tsc -b && vite build` succeeded cleanly).
- **Core E2E regression suite**: `cd app; node scripts/e2e.mjs` → **52/52 passed, 0 console/page errors**.
- **Immersive UHI & GENKUB verification**: `cd app; node scripts/verify_immersive_genkub.mjs` → **10/10 checks passed**, verified screenshots `qa/evidence/imm-01`..`imm-08` and recording `qa/evidence/imm-walkthrough.webm`.

## External Blockers & Credential Dependencies

1. **Official hackathon materials**: Final city, brief, official thermal/vegetation grids, and any validated cooling model have **not arrived**. All Tashkent temperatures remain synthetic preview values (`tashkent-preview@1`).
2. **`GROQ_API_KEY` (and optional `GROQ_API_KEY_BACKUP`)**: Live Groq LLM (`openai/gpt-oss-120b`), live token accounting, and Whisper STT remain unverified live (`MockLLM` active test double).
3. **`ELEVENLABS_API_KEY` + `ELEVENLABS_VOICE_ID`**: ElevenLabs TTS adapter stays prepared and inactive; `Edge TTS` (`en-US-AnaNeural`) remains active.
4. **`VITE_MAPILLARY_TOKEN`**: Needed to enable live MapillaryJS graph sequence playback beyond the 8 verified Wikimedia Commons Tashkent nodes.
5. **Yandex Maps Panoramas JS API**: Requires authorized API key; free terms limit to `100 panorama-display requests/day` and prohibit overlaying panoramas on third-party cartographic maps such as MapLibre.
6. **Google Photorealistic 3D Tiles**: Commercial billing/key required; Tashkent textured 3D mesh coverage is unavailable/unverified, and ToS restricts scraping/export.
7. **`VITE_GENKUB_SPLINECODE_URL`**: Community Spline links are editor/showcase pages rather than runtime `.splinecode` exports (paid Spline plans apply for clean unwatermarked self-hosted/code exports). GENKUB currently runs cleanly via our programmatic Three.js adaptation with audio-amplitude mouth/LED control and `@kubrakgv` CC BY 4.0 attribution.
