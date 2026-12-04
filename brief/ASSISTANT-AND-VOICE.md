# Assistant, project knowledge and voice

The assistant speaks English and helps users understand and operate the whole project. Use Groq through the backend as the primary LLM provider. Verify an available tool-capable model and account limits at implementation time. `openai/gpt-oss-120b` is a starting candidate subject to that verification.

## Knowledge scope

Index approved project documentation, page/feature descriptions, methodology, source catalogs, supplied material text, technical architecture summaries, known limitations and genuine team information when available. Retrieve current statistics and scenario outputs through analytical functions.

Include the active route, selection, date, layer visibility, dataset version and relevant conversation context. Keep answers grounded in the currently active implementation and data. The assistant can explain technical choices from curated engineering documentation. Keep credentials and private environment files outside its knowledge collection.

Use a simple retrieval mechanism appropriate to the corpus. Begin with text indexing and metadata filters if adequate. Add embeddings only when retrieval evaluation shows a material benefit. Read table/raster values through dedicated queries and return exact numerical results with provenance.

Evaluate with questions about project purpose, page navigation, methods, sources, missing data, current area, comparisons, plans and implementation. The assistant should state what information is unavailable and offer the next supported action.

## Application actions

Implement a shared registry of names, argument schemas, supported contexts and handlers. Resolve actual route/region/layer identifiers. Validate arguments and capability requirements before execution.

| Action | Contract |
| --- | --- |
| navigate | Open a registered internal route and preserve useful state. |
| focusArea | Select and frame a real loaded region or valid drawn geometry. |
| toggleLayer | Change visibility of an available layer. |
| setObservationDate | Select an available compatible date. |
| getAreaStats | Retrieve calculated values, coverage, units and sources. |
| getRankedAreas | Retrieve a computed ranking with its criteria. |
| compareAreas | Open a comparison of valid areas and compatible metrics. |
| explainResult | Retrieve inputs, method and provenance for a displayed result. |
| inspectSource | Open a known source or methodology panel. |
| comparePlans | Compare existing scenarios using computed outputs. |
| exportReport | Generate an export for the requested loaded state. |
| startGuidedTour | Begin the supported walkthrough with pause/stop controls. |
| undoLastAction | Reverse the last supported user-visible state mutation. |

Extend this registry for implemented features as useful. Backend calculation and frontend navigation may execute in different places. Return a verified success/failure result to the assistant before it claims completion. Use action/request IDs to avoid repeated execution after retries. Preserve a bounded reversible action history.

Example requests include `Open the About page`, `Show the three hottest areas in this dataset`, `Compare these two districts`, `Turn on the vegetation layer`, `Where did this number come from?`, `Export this analysis` and `Undo that`.

## Request lifecycle

Assign a session ID, request ID and dataset version. Stream text, produce sentence-sized audio chunks when practical and keep ordering stable. On a new question or stop action, cancel the previous request, queued audio and speaking animation. Discard late chunks with an old request ID.

Typing can orient the character toward the chat. Submitting a new request triggers cancellation. Support push-to-talk first for understandable microphone behavior. A new recording or explicit stop can interrupt playback. Add automatic voice interruption only after reliable echo handling is demonstrated.

For voice input, capture audio in the browser and transcribe on the server through a verified hosted service. Groq speech-to-text is a starting candidate. Include transcription usage and error states in the owner panel. Require a secure browser context for microphone permission and keep typed questions available.

## Current TTS provider

**Edge TTS is active for initial testing, on the server.** Verify the current `edge-tts` API and available English voices. Audition a friendly, lively voice with clear numbers and technical terms. Use restrained rate/pitch adjustments, record the selected voice and keep it configurable.

The Edge service is an external dependency. On a failure, preserve the answer text and show a clear voice status with an appropriate retry. Report actual end-to-end verification results.

## Prepared ElevenLabs provider

Implement the same TTS interface for ElevenLabs. Use server environment configuration such as `TTS_PROVIDER`, `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` and a verified model ID. The owner uses a Free account and plans to create a custom Voice Design voice.

Activate ElevenLabs only when the owner requests the switch. Validate the saved voice, model support, remaining allowance, captions, audio delivery, lip movement and interruption. Keep provider-specific request handling behind the common interface.

The character voice target is cheerful, bright, pleasant, energetic, ageless and gender-ambiguous with articulate English. The designed voice is selected by the owner. Keep the configurable voice ID ready now.

LLM and TTS inference run remotely. Kokoro and Qwen3-TTS were explored earlier, but the current commissioned provider path is Edge testing followed by owner-selected ElevenLabs.

## Audio and animation

Animate the mouth from the actual audio being played. A documented amplitude-driven mouth is an acceptable initial solution for a stylized creature. More precise visemes require matching facial controls and timing. Record the implemented quality accurately.

Map blink and gaze to lightweight browser animation. Drive broad behavior from application states. Coordinate speaking gestures with audio activity and preserve head movement limits. Support mute, captions, volume, stop, minimized assistant and reduced motion.

Speech playback starts after a user gesture. Keep visual transcript available. Cached greetings and short repeated help phrases can reduce delay and usage. Cache data-dependent speech by normalized text, voice/provider/model/settings and relevant dataset/method version.

## Budget and latency

Plan for 25–50 total user questions. Measure total billed tokens across all model calls per question, including repeated context, tool round trips, retries and reported reasoning tokens. Verify current provider limits and obtain account-specific values when available.

Aim for compact retrieved context and a short spoken summary, with fuller detail on screen and an `Explain more` action. Around 2,000–3,000 aggregate tokens per question was a planning estimate, not a guaranteed budget. Complex cases may exceed it. Track measured p50/p95 first-text and first-audio timings, action completion, error rate and token usage.

Provide an owner usage view with observed counts, source of quota values, reset information where known and a clearly labeled budget estimate. Display unknown values as unknown. TTS counts synthesized characters and actual returned usage where available. A locally counted character estimate must be identified as an estimate.

Protect the demo from repeated clicks and accidental concurrent work with deduplication and modest per-session concurrency. Handle rate-limit responses with indicated retry timing and useful UI feedback. Keep API keys on the backend.
