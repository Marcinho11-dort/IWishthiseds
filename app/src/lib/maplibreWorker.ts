import * as maplibregl from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

let configured = false

/** Configure MapLibre GL JS to load its bundled Vite ESM Web Worker URL cleanly in dev & preview builds. */
export function ensureMaplibreWorker(): void {
  if (configured) return
  configured = true
  maplibregl.setWorkerUrl(maplibreWorkerUrl)
}
