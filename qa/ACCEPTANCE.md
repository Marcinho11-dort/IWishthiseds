# Verification and acceptance

Completion requires a running application, exercised interactions and a truthful record of external dependencies. Use targeted unit/integration checks for calculations, action validation, data activation and cancellation, plus browser checks through the normal entry points.

## Core journeys

1. Open the app, identify the active data status, select a district and inspect source-aware statistics.
2. Ask `Open the About page`, verify actual navigation, then return to Explore and preserve expected state.
3. Ask for the hottest three areas, verify the computed order and map highlighting, and inspect the source of a value.
4. Compare two places. Check units, dates, rounding and source detail across map, panel, assistant and report.
5. Draw an area, edit it and verify geographic area and intersected observations.
6. Place/edit/remove interventions, apply a budget and compare two scenarios with declared assumptions.
7. Show a route profile and supported facilities using coherent demo data. Exercise missing-network/facility capability states.
8. Save an area, reload and reopen a shared view. Test browser Back/Forward and invalid/outdated view state.
9. Start, pause and stop the guided demonstration. Generate an area story and export a readable report.
10. Import a new fixture/resource set, inspect its issues, activate it and verify all dependent views and knowledge update.

## Assistant and audio

- Ground answers about purpose, methods, technical structure and current data in approved knowledge.
- Return an honest missing-evidence answer for a deliberately unsupported question.
- Validate invalid routes, unknown region IDs and unavailable layers.
- Confirm completion only after the relevant action succeeds.
- Test a duplicate/retried action and verify a single intended state transition.
- Verify live server-side Edge TTS, chosen English voice, audio/captions and creature speech when service access is available.
- Test the prepared ElevenLabs adapter with contract tests. Live activation awaits the owner's instruction and credential/voice configuration.
- Interrupt while generating, while speaking and between queued sentences. Verify late chunks and actions are discarded.
- Change dataset while a question is pending. Ensure an old result cannot masquerade as current.
- Check mute, stop, microphone permission refusal, voice service failure and recovery.
- Record actual live provider results separately from test doubles, recordings or caches.

## Creature and visual checks

- Inspect the chosen model and its materials, face, pivot, texture loading and animation clips.
- Verify idle, greeting, cursor gaze, typing attention, listening, thinking, speaking, map direction, acknowledgement, playful interaction, mute and interruption.
- Inspect simultaneous gaze/body/mouth animation for conflicts or clipping.
- Check representative desktop 1440×900 and mobile 390×844 and 360×740 layouts.
- Verify readable contrast, units/legend, overlay order, touch targets, drawers, scroll behavior and safe-area placement.
- Exercise keyboard navigation, Escape, focus restoration and reduced motion.
- Inspect WebGL failure, slow loading and missing asset behavior.
- Measure combined map/creature rendering and verify adaptive quality on the available device or a documented approximation.

## Numerical and source checks

- Cross-check known fixture statistics, rankings, comparisons and polygon areas against independently calculated expected values.
- Verify missing values and partial coverage.
- Verify source dates, temperature type, unit conversion and rounding.
- Check that demo/scenario labels appear in UI, relevant speech and exports.
- Verify coherent scenario costs and explicit assumptions.
- Check links from results to the correct source and method.
- Verify transactional import failure, retry handling and dataset cache invalidation.

## Usage and latency evidence

Prepare a representative 50-question test inventory covering the accepted feature set. Use deterministic or mocked runs to validate navigation, source selection and cancellation without consuming the entire demonstration allowance. Choose a smaller representative live subset to measure actual token/character use and latency.

Record aggregate provider calls and billed tokens per user question, retries, TTS character count, first-text/first-audio timings and rate-limit behavior. Forecast 25 and 50 questions with an explicit reserve for setup, voice design and verification. Record the account limit source and date. Complex queries may exceed an average forecast.

## Evidence and handoff

Store commands, results and representative screenshots where the next agent can find them. Inspect the produced screenshots rather than relying solely on a passing browser script. After meaningful fixes, rerun affected checks and the production build. Broaden testing only when a change or unresolved concern justifies it.

Update every feature row with implementation status, verification evidence and its material dependency. A missing key, unavailable remote service or unknown organizer dataset must remain visible in the handoff. Finish independent work and request only the remaining concrete dependency.

End the verified pre-material phase by requesting the organizer brief and resources as described in the master prompt.
