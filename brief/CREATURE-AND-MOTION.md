# The 3D companion

Create one small, appealing 3D creature from the Quaternius Ultimate Monsters pack. Its dominant colors match graphite, light gray and coral-orange. Preserve dimensional form with readable lighting and material response. Avoid choosing green as its dominant design color.

Combine three desired qualities in this single character: the supplied monster's appearance and body clips, pointer-following gaze inspired by Robot Expressions, and playful reactions inspired by Interactive Monster. Implement these behaviors within the selected 3D rig. Rive examples are references for behavior and expression. Record any reused assets and their specific license requirements.

## Asset inspection before commitment

1. Download from a documented source and record the actual file/license.
2. Inspect candidate models for silhouette, recognizable eyes/mouth, materials, hierarchy, skeleton, clips and face controls.
3. Select a model that can support the assistant states with manageable work. The pack has 50 characters and does not promise 50 clips on one character.
4. Inspect the rendered model from multiple angles. Verify normals, texture loading, scale, pivot and camera framing.
5. Prefer existing eye/head/jaw controls. If needed, add lightweight controls or facial mesh adjustments and record what changed. Separate eyeballs can be rotated. A stylized jaw or mouth mesh can follow the audio envelope. Implement believable behavior for the actual chosen anatomy.
6. If a candidate makes these controls impractical, inspect another suitable pack model. Preserve the Quaternius-based 3D direction while resolving ordinary rig issues.
7. Optimize geometry and textures, preserve visual quality, and load only the selected character in the normal app.

Document unsupported motions precisely. Adapt available clips, layer procedural motion and test transitions. Do not claim a rig feature exists until inspected and demonstrated.

If the complete combined behavior remains technically impractical after inspecting suitable models and attempting reasonable adaptations, retain the best working Quaternius 3D character and its verified animations. Record exactly which requested behaviors remain limited and why. This is the owner's accepted fallback. Continue implementing the rest of the product.

## Required behavior

| State/event | Desired behavior |
| --- | --- |
| Page entry | Brief visible greeting gesture. Spoken greeting follows sound opt-in. Settle into quiet idle. |
| Idle | Gentle breathing or floating, natural blinking and infrequent variation. |
| Pointer movement | Eyes track the pointer within limits, with a softer head follow and smooth return to rest. |
| User typing | Look toward the chat input with attentive posture. |
| Microphone active | Listening posture with clear microphone status. |
| Response pending | Thoughtful tilt or restrained thinking gesture. |
| Speaking | Mouth follows played audio, with subtle head/body emphasis. |
| Map area selected | Look toward or gesture toward the selected screen location when visible. |
| Explaining a hot area | More focused, thoughtful expression with readable restraint. |
| Action succeeds | Brief nod or acknowledgement. |
| Action fails | Clear attentive reaction paired with useful text. |
| Tap/click on creature | Small playful reaction and access to the assistant without blocking map controls. |
| Muted | Text and relevant gestures remain available. |
| Interrupted | Stop speech movement promptly and transition to the next listening/thinking state. |
| Collapsed | Minimize unobtrusively and provide a clear reopen affordance. |

## Motion coordination

Use explicit state priorities. Speaking and interruption override idle gestures. Layer gaze/blink over compatible body animation. Keep a single owner for each animated bone/morph channel to avoid competing updates. Crossfade clips and clamp motion ranges. Prevent jaw motion during silence and clear residual mouth movement after cancellation.

Estimate the pointer direction relative to the rendered companion. Adapt gaze to mobile taps and selected UI context. Avoid clipping the creature into panels. Keep the helper and its controls within viewport safe areas.

All per-frame animation runs locally as lightweight graphics. Triggering a blink, glance or idle loop requires no LLM request. Pause costly work when the tab is hidden and reduce motion when requested.

## Performance and accessibility

Measure the combined cost of map and character rendering on available hardware. Cap device pixel ratio, optimize lighting/shadows, pause hidden canvases and choose adaptive quality settings. Preserve face readability at small sizes. Supply a static visual fallback when WebGL is unavailable, while text/audio assistant functions remain usable.

Keep keyboard access to assistant controls, a visible mute/stop, focus management and reduced-motion behavior. Sound is user-controlled. A failed asset loads a recoverable assistant state with diagnostics for the owner.
