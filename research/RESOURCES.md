# Starting resources

These links were researched during planning. Verify current downloads, licenses, runtime APIs and account-specific limits during implementation. This package includes instructions and links. Asset files and provider credentials are supplied or obtained during the build.

## Character and animation

- [Quaternius Ultimate Monsters](https://quaternius.com/packs/ultimatemonsters.html) contains 50 animated characters. Inspect the selected files for the actual clip/rig/face capabilities and preserve the license accompanying the download.
- [Rive Interactive Monster](https://rive.app/marketplace/23986-44827-interactive-monster/) is a reference for playful interaction. Its page listed CC BY during research.
- [Rive Robot Expressions](https://rive.app/community/files/18720-35184-robot-expressions/) is a reference for pointer-following expression and multiple moods. Its page listed CC BY during research.
- [Rive React runtime](https://rive.app/docs/runtimes/react/react) documents Rive integration if a separately justified component uses it.
- [TalkingHead](https://github.com/met4citizen/TalkingHead) provides 3D speech/gesture mechanisms. Check rig compatibility before reuse.
- [Talking Avatar](https://github.com/interviewflowai/talking-avatar) provides audio-driven lip movement and custom model integration. The selected monster's required face controls must be verified.

## Map and drawing

- [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/) provides map runtime documentation.
- [MapLibre 3D building example](https://maplibre.org/maplibre-gl-js/docs/examples/display-buildings-in-3d/) demonstrates extrusion from building data.
- [Terra Draw](https://github.com/JamesLMilner/terra-draw) supports map drawing/editing.
- [deck.gl layers](https://deck.gl/docs/api-reference/layers) are optional for a justified visualization need. Use a temperature raster or appropriately encoded polygon layer for measured temperature. A density heatmap has a different numerical interpretation.

## AI and current voice path

- [Groq tool use](https://console.groq.com/docs/tool-use/overview) documents actions and data access.
- [Groq rate limits](https://console.groq.com/docs/rate-limits) gives published limits. Verify the actual account values.
- [Groq speech to text](https://console.groq.com/docs/speech-to-text) is a candidate for server-side microphone transcription. Verify current model and allowance before adopting it.
- [edge-tts](https://github.com/rany2/edge-tts) is the current server-side test provider. List current voices and test live synthesis.
- [ElevenLabs Voice Design](https://elevenlabs.io/docs/eleven-api/guides/how-to/voices/voice-design) explains saving a designed voice and obtaining its voice ID.
- [ElevenLabs API pricing](https://elevenlabs.io/pricing/api) and [billing](https://elevenlabs.io/docs/overview/administration/billing) explain current account/voice allowances. The owner currently has Free.
- [ElevenLabs audio streaming](https://elevenlabs.io/docs/eleven-api/concepts/audio-streaming) explains audio delivery and latency. Verify current timestamped options for captions and synchronization in the API reference.

Earlier exploration included [Kokoro](https://github.com/hexgrad/kokoro) and [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS). The latest owner instruction chooses Edge TTS testing and a later explicit ElevenLabs switch. Local inference on the owner's laptop is outside the accepted architecture.

## Urban heat background

- [EPA measuring heat islands](https://www.epa.gov/heatislands/measuring-heat-islands) explains measurement approaches and surface/air temperature considerations.
- [USGS surface urban heat island mapping](https://www.usgs.gov/publications/mapping-surface-urban-heat-island-effect-using-landsat-surface-temperature-product) gives background on surface temperature analysis.
- [EPA trees and vegetation](https://www.epa.gov/heatislands/using-trees-and-vegetation-reduce-heat-islands) supports intervention background.
- [EPA cool roofs](https://www.epa.gov/heatislands/using-cool-roofs-reduce-heat-islands) supports intervention background.

These are planning references. The organizer's actual materials and brief determine the final source selection, city, methods and capabilities. Store attribution and evidence for every incorporated resource.
