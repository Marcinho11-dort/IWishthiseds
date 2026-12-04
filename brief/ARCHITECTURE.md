# Implementation architecture

Build a maintainable application around shared active data, explicit actions and server-side AI services. Prefer a small number of clear modules and reuse existing compatible code.

## Suggested stack

| Area | Starting choice | Reason |
| --- | --- | --- |
| Frontend | React + Vite + plain CSS | Matches the owner's development workflow. |
| Map | MapLibre GL JS | Interactive vector/raster maps and 3D building extrusion. |
| Drawing | Terra Draw with a compatible map adapter | Polygon selection and editing. |
| Creature | Three.js / React Three Fiber | Runtime control of the chosen glTF rig and animation. |
| Backend | Python FastAPI | Straightforward `edge-tts`, source parsing and analytical integration. |
| LLM | Groq through a backend adapter | Hosted model inference and structured application actions. |
| TTS | Edge active, ElevenLabs prepared | Matches the owner's current test and later voice workflow. |
| Knowledge | Indexed source/project text plus analytical tools | Source-aware answers and precise numerical queries. |

Confirm versions and compatibility during implementation. Additional libraries such as deck.gl, geospatial raster tooling or a vector database are justified by actual input size and capability requirements. Keep map tile/geocoder/provider setup explicit and document current quotas and source attribution.

## Suggested repository organization

Place implementation in `app/` and `server/`, or preserve an existing coherent layout. Keep this package's briefs and handoff available at the root. Use an asset catalog for the selected model and resources. Keep synthetic fixture files together with their provenance declaration.

Define a shared action contract, dataset identifiers and API response structure. Generate or validate matching frontend/backend types when practical. Organize calculations by domain rather than duplicating them inside UI and assistant handlers.

## Backend responsibilities

- Resource catalog and ingestion jobs with status and validation results.
- Active dataset metadata, capabilities and versioned numerical queries.
- Source-aware retrieval from approved project/resource text.
- Groq orchestration with constrained action proposals and usage accounting.
- TTS synthesis and streamed or sentence-based audio delivery.
- Owner configuration, provider health checks and usage summaries.
- Report generation when server rendering or large data requires it.

The backend exposes only the operations needed by the application. UI navigation runs through the frontend action registry. Calculation results carry provenance, units and dataset version. Frontend actions return their actual result to the assistant orchestration flow.

## Session and consistency model

Each session owns its route, selection, date, layers, scenarios and reversible action history. Different visitors must not overwrite each other's state. Owner data activation changes the active dataset consistently, while sessions receive a clear version update.

Use request IDs and cancellation tokens across retrieval, LLM and audio tasks. A superseded request cannot perform a late navigation, restore an old selection or play stale speech. Check action and dataset versions before applying results.

Use idempotency for retries of mutations and versioned keys for derived outputs. Preserve a consistent previous dataset when import activation fails. Make source ingestion progress understandable and retryable.

## Configuration and deployment readiness

Provide `.env.example` with documented non-secret placeholders for the LLM provider/model, active TTS provider, English Edge voice, ElevenLabs key/voice/model, frontend backend URL and any map service configuration. Confirm the actual names in the implementation handoff.

Run AI and TTS on a server. The owner's laptop performs normal web rendering and interaction. A local development process may be used by the coding agent for validation on its environment, while the intended demonstration connects to a reachable backend.

Prepare a reproducible backend deployment configuration compatible with streaming and the selected runtime. Document the existing hosting environment if one is provided. If remote deployment requires an unavailable account or credential, complete the runnable services and deployment instructions, state the precise dependency and distinguish local validation from remote verification.

Keep owner import/configuration/usage functions protected from visitor writes. Store provider secrets in backend environment variables. Restrict link retrieval to appropriate external web resources and validate uploaded content, redirects and file sizes to prevent access to private server resources.

## Operational behavior

Show progress for data loads and clear empty states. Time out recoverable network calls, follow provider retry guidance and avoid repeated automatic generation that consumes quota. Preserve usable map/text functions when a voice or model service is temporarily unavailable.

Record first-text latency, first-audio latency, full action time, cancellation latency and errors. Use measurements to improve the actual demo. Browser quality settings address map/character rendering separately from hosted inference speed.
