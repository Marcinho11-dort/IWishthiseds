# Sonnet 5.5 — foundation owner

Read the complete package before implementation. Your quota is valuable. Concentrate it on the decisions and integration work that Hydrogen can build on reliably.

## Foundation milestone

1. Inspect the workspace and establish a runnable React/Vite frontend and server backend, preserving existing useful code.
2. Establish design tokens, layout, routing and a coherent demo data fixture. Implement the active dataset/version model and provenance fields.
3. Implement a working map with region selection, one temperature layer, a source-aware region summary and a minimal two-area comparison.
4. Build the typed action registry and validation. Prove `navigate`, `focusArea`, `toggleLayer`, `compareAreas`, `getAreaStats` and `undoLastAction` through normal entry points. Explain unsupported actions from current capabilities.
5. Build project knowledge retrieval and the Groq orchestration boundary. Demonstrate a grounded answer and a validated UI action, including what happens when the requested data is missing.
6. Implement server-side Edge TTS behind a provider interface. Add the ElevenLabs adapter/configuration path, preserving Edge as the active provider. Coordinate playback, interruption, captions and speech state.
7. Inspect the Quaternius pack and choose a fitting model. Confirm provenance, optimize it and document available animation controls. Prove idle motion, pointer gaze and audio-driven mouth movement together. Add minimal rig/face adjustments if needed and record their scope. If a particular asset fails, inspect another suitable pack model before abandoning the requested 3D approach.
8. Connect one full flow through the real application: ask about the project, open About, return to the map, select a region, retrieve its demo statistics, speak the response and animate the creature.
9. Implement request cancellation and dataset/version guards before layering on additional features.
10. Run the build and relevant tests, inspect actual rendering and record evidence in the handoff.

Use brief checkpoints after architecture, data/map, assistant/actions and creature/audio milestones. Save work immediately after each meaningful integration so a sudden quota interruption leaves recoverable state.

## What Hydrogen needs from you

- Exact run/build/test commands and tested runtime versions.
- Current frontend/backend paths and data/action/provider interfaces.
- Actual model ID and configured voice if verified.
- Asset source, downloaded model path, supported clips, eye/mouth controls and any modifications.
- A working `.env.example` containing variable names and non-secret placeholders.
- Real integration results and precise missing credentials or inaccessible resources.
- A feature matrix showing complete, partial, pending and material-dependent items.
- The next concrete task, including file paths and relevant acceptance criteria.

A missing credential blocks that live test only. Implement the adapter and local contract tests, label test doubles explicitly and complete independent work. Ask for the missing credential through server configuration when needed for verification.

When the foundation milestone is complete, update `handoff/STATUS.md` and ask the owner to switch to Hydrogen. Hydrogen owns the remaining product completion. Keep ordinary styling expansion and noncritical extras within Hydrogen's phase.
