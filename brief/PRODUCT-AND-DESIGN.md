# Product and design specification

Use Urban Heat Lab as a provisional English title. Center the experience on an explorable map with contextual analysis and an expressive creature assistant. Give the application a clear purpose through its working interactions and evidence.

## Visual direction

Use a graphite background, lighter charcoal surfaces, readable off-white text, muted gray secondary text and warm coral-orange highlights. Suggested starting tokens are `#15171B`, `#22262C`, `#F1F2F4`, `#ADB3BD` and `#FF856A`. Adjust shades for tested contrast. Use Instrument Sans or Inter for interface text and IBM Plex Mono sparingly for numerical metadata. Preserve existing typography if a compatible app already exists.

Use a restrained title hierarchy, well-spaced controls, precise charts and subtle depth. Give the creature deliberate lighting that reveals its volume and face. Reserve map colors for interpretable data scales. Include units, legend, source date and active-data status near the map.

Use smooth, interruptible camera transitions and panels. Provide an introductory transition with an immediate path into the map. Respect reduced motion, user-selected sound settings and keyboard focus. Keep important controls accessible while the creature is visible.

## Application areas

- Explore contains the map, search, layers, dates, region selection and contextual statistics.
- Compare contains synchronized maps or panels and meaningful differences.
- Plan contains editable interventions, assumptions, costs and scenario comparisons.
- Sources explains resources, methodology, provenance and data capabilities.
- About explains the actual project and implemented technology. Add genuine team information when provided.
- Assistant remains available across routes with text input, optional microphone, transcript and character.
- Owner tools contain source ingestion, usage and demonstration readiness checks.

Combine routes or panels when that improves navigation. Preserve deep-linkable state and a discoverable return to Explore.

## Agreed feature inventory

Implement each identifier and record its status in `handoff/FEATURE-MATRIX.md`.

| ID | Feature | Required behavior and evidence dependency |
| --- | --- | --- |
| F01 | 2D/3D map | Pan, zoom, rotate, pitch, reset and switch views. Buildings use sourced geometry and heights when available. Label inferred heights. |
| F02 | Temperature layer | Render correctly scaled surface or air temperature with units, dates, legend and missing-data treatment. Demo fixture supports the complete flow. |
| F03 | Layer controls | Toggle supported heat, vegetation, buildings, boundaries and other relevant layers with opacity and clear availability. |
| F04 | Place search | Search loaded areas and locations. Resolve actual identifiers and geometries. Configure an external geocoder only when available and appropriate. |
| F05 | Draw an area | Draw, edit and clear a polygon. Calculate area with geographic units and query the intersected dataset. |
| F06 | Area card | Show relevant statistics, coverage, observation date and provenance for a selected area. |
| F07 | Compare two places | Side-by-side map/panel comparison with compatible dates, metrics and units. Show the absolute difference where meaningful. |
| F08 | Date exploration | Select available dates and show temporal changes only for comparable observations. Surface gaps and seasonal/time-of-day differences. |
| F09 | Before/after | Swipe between compatible dated or scenario layers with synchronized location and explicit labels. |
| F10 | Priority ranking | Use documented, configurable criteria. Explain contributions. Include vulnerability or facilities only when supported. |
| F11 | Source and method panel | Trace results to resource, observation, unit, method, parameters and limitations. |
| F12 | Speaking assistant | Project-wide grounded questions, typed and voice input, UI actions, English speech, captions and interruption. |
| F13 | Report export | Download a readable report containing selected area, map, statistics, sources, assumptions, data version and demo/scenario labels. Provide useful tabular export where relevant. |
| F14 | Saved places | Save and restore areas with version-aware handling and a clear recovery path for removed regions. |
| F15 | Shareable view | Encode public view state in a link. Restore compatible area/date/layers and handle invalid or outdated parameters. |
| F16 | Responsive access | Complete core journeys on desktop and mobile. Provide a QR entry point once an actual reachable demo URL exists. |
| F17 | English experience | English across UI, chart labels, speech, status, accessibility text and reports. |
| F18 | Sound and motion settings | Mute, captions, motion preference, assistant collapse and accessible controls. User gesture enables audio. |
| F19 | Cool this place | Place/edit/remove tree, shade and cool-roof interventions. Report supported coverage/count/cost values. Cooling estimates require a documented model. |
| F20 | Budget planner | Use supplied or explicitly user-entered unit costs, constraints and supported objective metrics to propose feasible plans. Show assumptions and alternatives. |
| F21 | Route heat profile | Select endpoints, obtain valid walkable routes and sample the available temperature layer along them. Compare routes using transparent metrics. |
| F22 | Schools and stops | Locate supported facilities within relevant heat/vegetation areas. Explain proximity and overlap rules. |
| F23 | Explain this area | Accept a drawn/selected area and explain its available evidence. Phrase associations as associations unless causal evidence exists. |
| F24 | Guided demonstration | Approximately 60-second guided tour through loaded data, comparison and planning. Pause/stop controls and explicit demo context. |
| F25 | Discuss two plans | Assistant compares current plans using computed facts and answers follow-up questions with sources and assumptions. |
| F26 | Area story | Generate a concise shareable visual story containing selected evidence, map, comparisons and conclusions from the current dataset. |
| F27 | Material inspection | Show source/file coverage, columns where applicable, dates, units, geometry and validation issues before activation. |
| F28 | Material capability suggestions | Explain which analyses the imported resources support and what input is required for additional analyses. |
| F29 | Result-to-source drilldown | Clicking a quantitative result opens its provenance and calculation details. |
| F30 | Speech interruption | A stop action or a newly submitted question cancels old audio and queued speech, clears speaking animation and suppresses late responses. |
| F31 | Demo readiness | Owner checks backend, selected LLM, active TTS, audio, microphone, map assets and active data. Distinguish checked, failed and untested. |
| F32 | Usage dashboard | Owner sees actual LLM requests/tokens, TTS characters, timing, errors and estimates for the remaining demo budget. |
| F33 | Dataset-aware caches | Version assistant answers, derived analyses and generated audio. Preserve valid reuse and invalidate stale results when data or methods change. |

## Main demonstration

The user enters Explore and sees the current data status. A short greeting is available after sound opt-in. The user selects an area, sees its values, asks why it is interesting, inspects the answer's source, compares a second area, places an intervention, compares scenarios and exports a report.

The assistant can also open About, change a supported layer, focus a region, start a comparison and undo the last reversible action. Its words follow the actual success or failure of the action.

## Scenario correctness

Trees, shade and cool roofs are legitimate intervention categories. A numeric cooling effect needs a suitable method, inputs and validation. Show an editable plan and its supported quantities even when a temperature prediction is unavailable. Clearly state whether costs are supplied, sourced or user-entered.

Route temperature is a sampled property of the loaded layer. Explain surface-temperature limitations when relevant. A claim of actual shaded routing additionally requires geometric/tree canopy and sun/time information. Use capability checks before offering that option.

## Useful interactions

Preserve selection while opening Sources. Restore focus when closing drawers. Support Escape and browser navigation. Make a collapsed assistant easy to reopen. Keep timestamps and units consistent across all views. Avoid filling the layout with decorative badges, repeated summaries or unnecessary text.
