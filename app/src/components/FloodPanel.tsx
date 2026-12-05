import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, ChevronDown, Download, Info, Layers3, MapPin, Waves, X } from 'lucide-react'
import type * as maplibregl from 'maplibre-gl'
import { API, type FloodBounds, type FloodPriorityLocation, type FloodSummary } from '../lib/api'

/**
 * Uzspace Hackathon 2026 - Challenge 1 (Sardoba Dam Breach).
 *
 * Self-contained flood module for the existing /map page. It adds the new-flood
 * extent, exposed roads, Sentinel-1 evidence rasters and the priority inspection
 * points to the live MapLibre map, and exposes the deliverables/reporting numbers.
 *
 * Data is loaded from the FastAPI backend when it is reachable and falls back to
 * the pre-generated static bundle in `public/flood/` (GitHub Pages demo).
 */

type LayerKey = 'extent' | 'roads' | 'priority' | 'validation' | 'cropland' | 'sarPre' | 'sarPost' | 'sarDiff'

interface FloodData {
  aoi: GeoJSON.FeatureCollection
  extent: GeoJSON.FeatureCollection
  roads: GeoJSON.FeatureCollection
  priority: GeoJSON.FeatureCollection
  validation: GeoJSON.FeatureCollection
  bounds: FloodBounds
}

const STATIC_BASE = `${import.meta.env.BASE_URL}flood`

const CATEGORY_COLOR: Record<string, string> = {
  correctly_detected_flooding: '#34d399',
  false_positives: '#f87171',
  missed_flooding: '#fbbf24',
  correctly_non_flooded: '#38bdf8',
  uncertain_cases: '#c084fc',
}

const CATEGORY_LABEL: Record<string, string> = {
  correctly_detected_flooding: 'Correctly detected flooding',
  false_positives: 'False positives',
  missed_flooding: 'Missed flooding',
  correctly_non_flooded: 'Correctly non-flooded',
  uncertain_cases: 'Uncertain cases',
}

const LAYER_META: { key: LayerKey; label: string; color: string }[] = [
  { key: 'extent', label: 'New flood extent', color: '#22d3ee' },
  { key: 'roads', label: 'Exposed roads', color: '#fb923c' },
  { key: 'priority', label: 'Priority locations', color: '#f43f5e' },
  { key: 'validation', label: 'Validation points', color: '#a3e635' },
  { key: 'cropland', label: 'Flooded cropland', color: '#facc15' },
  { key: 'sarPre', label: 'VV pre · 23 Apr', color: '#94a3b8' },
  { key: 'sarPost', label: 'VV post · 5 May', color: '#e2e8f0' },
  { key: 'sarDiff', label: 'VV change (post − pre)', color: '#38bdf8' },
]

const RASTER_LAYERS: [string, string][] = [
  ['flood-sar-pre', 'pre_vv.png'],
  ['flood-sar-post', 'post_vv.png'],
  ['flood-sar-diff', 'diff_vv.png'],
  ['flood-cropland', 'exposed_cropland.png'],
]

const FLOOD_DOWNLOADS = [
  'summary_metrics.csv',
  'exposed_roads_by_class.csv',
  'validation_results.csv',
  'priority_locations.csv',
  'priority_locations.geojson',
  'new_flood_extent.gpkg',
  'exposed_roads.gpkg',
  'exposed_cropland.tif',
] as const

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return (await res.json()) as T
}

interface Loader {
  kind: 'api' | 'static'
  asset: (file: string) => string
  summary: () => Promise<FloodSummary>
  bounds: () => Promise<FloodBounds>
  layer: (name: string) => Promise<GeoJSON.FeatureCollection>
}

const staticLoader: Loader = {
  kind: 'static',
  asset: (file) => `${STATIC_BASE}/${file}`,
  summary: () => fetchJson<FloodSummary>(`${STATIC_BASE}/summary.json`),
  bounds: () => fetchJson<FloodBounds>(`${STATIC_BASE}/bounds.json`),
  layer: (name) => fetchJson<GeoJSON.FeatureCollection>(`${STATIC_BASE}/${name}.geojson`),
}

const LOADERS: Loader[] = API
  ? [
      {
        kind: 'api',
        asset: (file) => `${API}/api/flood/raster/${file}`,
        summary: () => fetchJson<FloodSummary>(`${API}/api/flood/summary`),
        bounds: () => fetchJson<FloodBounds>(`${API}/api/flood/bounds`),
        layer: (name) => fetchJson<GeoJSON.FeatureCollection>(`${API}/api/flood/layer/${name}`),
      },
      staticLoader,
    ]
  : [staticLoader]

function fmt(value: number | string | undefined, digits = 1): string {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
}

function addFloodLayers(map: maplibregl.Map, data: FloodData, asset: (file: string) => string): void {
  const imageSource = (id: string, file: string): void => {
    if (map.getSource(id)) return
    map.addSource(id, {
      type: 'image',
      url: asset(file),
      coordinates: data.bounds.image_coordinates,
    })
  }

  // Evidence rasters go below everything else.
  for (const [id, file] of RASTER_LAYERS) {
    imageSource(`src-${id}`, file)
    if (!map.getLayer(id)) {
      map.addLayer({
        id,
        type: 'raster',
        source: `src-${id}`,
        paint: { 'raster-opacity': 0.9 },
        layout: { visibility: 'none' },
      })
    }
  }

  if (!map.getSource('flood-aoi')) map.addSource('flood-aoi', { type: 'geojson', data: data.aoi })
  if (!map.getSource('flood-extent')) map.addSource('flood-extent', { type: 'geojson', data: data.extent })
  if (!map.getSource('flood-roads')) map.addSource('flood-roads', { type: 'geojson', data: data.roads })
  if (!map.getSource('flood-priority')) map.addSource('flood-priority', { type: 'geojson', data: data.priority })
  if (!map.getSource('flood-validation')) map.addSource('flood-validation', { type: 'geojson', data: data.validation })

  if (!map.getLayer('flood-aoi-line')) {
    map.addLayer({
      id: 'flood-aoi-line',
      type: 'line',
      source: 'flood-aoi',
      paint: { 'line-color': '#a78bfa', 'line-width': 1.6, 'line-opacity': 0.85, 'line-dasharray': [3, 2] },
    })
  }
  if (!map.getLayer('flood-extent-fill')) {
    map.addLayer({
      id: 'flood-extent-fill',
      type: 'fill',
      source: 'flood-extent',
      paint: { 'fill-color': '#22d3ee', 'fill-opacity': 0.28 },
    })
  }
  if (!map.getLayer('flood-extent-line')) {
    map.addLayer({
      id: 'flood-extent-line',
      type: 'line',
      source: 'flood-extent',
      paint: { 'line-color': '#67e8f9', 'line-width': 1.1, 'line-opacity': 0.9 },
    })
  }
  if (!map.getLayer('flood-roads-glow')) {
    map.addLayer({
      id: 'flood-roads-glow',
      type: 'line',
      source: 'flood-roads',
      paint: { 'line-color': '#fb923c', 'line-width': 7, 'line-opacity': 0.3, 'line-blur': 4 },
    })
  }
  if (!map.getLayer('flood-roads-line')) {
    map.addLayer({
      id: 'flood-roads-line',
      type: 'line',
      source: 'flood-roads',
      paint: { 'line-color': '#fdba74', 'line-width': 2.2, 'line-opacity': 0.98 },
    })
  }
  if (!map.getLayer('flood-validation-pts')) {
    map.addLayer({
      id: 'flood-validation-pts',
      type: 'circle',
      source: 'flood-validation',
      paint: {
        'circle-radius': 5.4,
        'circle-color': [
          'match',
          ['get', 'category'],
          'correctly_detected_flooding', CATEGORY_COLOR.correctly_detected_flooding,
          'false_positives', CATEGORY_COLOR.false_positives,
          'missed_flooding', CATEGORY_COLOR.missed_flooding,
          'correctly_non_flooded', CATEGORY_COLOR.correctly_non_flooded,
          CATEGORY_COLOR.uncertain_cases,
        ],
        'circle-stroke-color': '#0f172a',
        'circle-stroke-width': 1.4,
        'circle-opacity': 0.95,
      },
    })
  }
  if (!map.getLayer('flood-priority-pts')) {
    map.addLayer({
      id: 'flood-priority-pts',
      type: 'circle',
      source: 'flood-priority',
      paint: {
        'circle-radius': 9,
        'circle-color': '#f43f5e',
        'circle-opacity': 0.85,
        'circle-stroke-color': '#fff1f2',
        'circle-stroke-width': 2,
      },
    })
  }
}

export interface FloodPanelProps {
  mapRef: React.RefObject<maplibregl.Map | null>
  mapReady: boolean
  open: boolean
  onClose: () => void
}

export function FloodPanel({ mapRef, mapReady, open, onClose }: FloodPanelProps) {
  const [summary, setSummary] = useState<FloodSummary | null>(null)
  const [data, setData] = useState<FloodData | null>(null)
  const [asset, setAsset] = useState<((file: string) => string) | null>(null)
  const [source, setSource] = useState<'api' | 'static' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [showMethod, setShowMethod] = useState(false)
  const [showLimits, setShowLimits] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const requested = useRef(false)
  const fittedBounds = useRef(false)
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({
    extent: true,
    roads: true,
    priority: true,
    validation: false,
    cropland: false,
    sarPre: false,
    sarPost: false,
    sarDiff: false,
  })

  // Load the deliverables once, on first open.
  useEffect(() => {
    if (!open || requested.current) return
    requested.current = true
    setLoading(true)
    void (async () => {
      for (const loader of LOADERS) {
        try {
          const summaryPayload = await loader.summary()
          const [aoi, extent, roads, priority, validation, bounds] = await Promise.all([
            loader.layer('aoi'),
            loader.layer('flood_extent'),
            loader.layer('exposed_roads'),
            loader.layer('priority_locations'),
            loader.layer('validation_points'),
            loader.bounds(),
          ])
          setSummary(summaryPayload)
          setData({ aoi, extent, roads, priority, validation, bounds })
          setAsset(() => loader.asset)
          setSource(loader.kind)
          setError(null)
          setLoading(false)
          return
        } catch {
          // try the next source (API -> static bundle)
        }
      }
      setError('Flood deliverables are not available in this build.')
      setLoading(false)
    })()
  }, [open])

  // Create map sources/layers once both the style and the data are ready.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !data || !asset) return
    const installLayers = () => {
      if (!map.isStyleLoaded()) return
      map.off('idle', installLayers)
      addFloodLayers(map, data, asset)
      if (!fittedBounds.current) {
        const [west, south, east, north] = data.bounds.bounds
        const mobile = window.matchMedia('(max-width: 960px)').matches
        map.fitBounds([[west, south], [east, north]], {
          padding: mobile ? { top: 76, right: 24, bottom: 36, left: 24 } : { top: 76, right: 32, bottom: 36, left: 430 },
          duration: 0,
        })
        fittedBounds.current = true
      }
    }
    map.on('idle', installLayers)
    installLayers()
    return () => { map.off('idle', installLayers) }
  }, [mapRef, mapReady, data, asset])

  // Layer visibility toggles.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const ids: Record<LayerKey, string[]> = {
      extent: ['flood-extent-fill', 'flood-extent-line'],
      roads: ['flood-roads-glow', 'flood-roads-line'],
      priority: ['flood-priority-pts'],
      validation: ['flood-validation-pts'],
      cropland: ['flood-cropland'],
      sarPre: ['flood-sar-pre'],
      sarPost: ['flood-sar-post'],
      sarDiff: ['flood-sar-diff'],
    }
    for (const [key, layerIds] of Object.entries(ids) as [LayerKey, string[]][]) {
      for (const id of layerIds) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', layers[key] ? 'visible' : 'none')
      }
    }
  }, [mapRef, mapReady, layers, data])

  const flyTo = useCallback(
    (lon: number, lat: number, id?: string) => {
      if (id) setSelected(id)
      mapRef.current?.flyTo({ center: [lon, lat], zoom: 12.4, pitch: 46, bearing: 12, duration: 1400, essential: true })
    },
    [mapRef],
  )

  // Clicking a priority point on the map selects it in the list.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]
      if (!f || f.geometry.type !== 'Point') return
      const [lon, lat] = f.geometry.coordinates as [number, number]
      flyTo(lon, lat, String(f.properties?.location_id ?? ''))
    }
    const enter = () => {
      map.getCanvas().style.cursor = 'pointer'
    }
    const leave = () => {
      map.getCanvas().style.cursor = ''
    }
    map.on('click', 'flood-priority-pts', onClick)
    map.on('mouseenter', 'flood-priority-pts', enter)
    map.on('mouseleave', 'flood-priority-pts', leave)
    return () => {
      map.off('click', 'flood-priority-pts', onClick)
      map.off('mouseenter', 'flood-priority-pts', enter)
      map.off('mouseleave', 'flood-priority-pts', leave)
    }
  }, [mapRef, mapReady, flyTo])

  const priorities: FloodPriorityLocation[] = useMemo(() => {
    if (summary?.priority_locations?.length) return summary.priority_locations
    return (data?.priority.features ?? []).flatMap((feature) => {
      const properties = feature.properties
      if (!properties || typeof properties.location_id !== 'string') return []
      const lat = Number(properties.lat)
      const lon = Number(properties.lon)
      const priorityRank = Number(properties.priority_rank)
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(priorityRank)) return []
      return [{
        location_id: properties.location_id,
        lat,
        lon,
        asset_type: String(properties.asset_type ?? ''),
        priority_rank: priorityRank,
        priority_reason: String(properties.priority_reason ?? ''),
        confidence: String(properties.confidence ?? ''),
        notes: String(properties.notes ?? ''),
      }]
    })
  }, [summary, data])

  const counts = summary?.validation.counts ?? {}
  const total = summary?.validation.total ?? 36
  const method = summary?.method ?? {}
  const metrics = summary?.metrics ?? {}

  const metricTiles = [
    { key: 'likely_newly_flooded_area', label: 'Newly flooded', unit: 'ha', color: '#22d3ee', digits: 0 },
    { key: 'potentially_exposed_cropland', label: 'Exposed cropland', unit: 'ha', color: '#facc15', digits: 0 },
    { key: 'potentially_exposed_drivable_roads', label: 'Drivable roads', unit: 'km', color: '#fb923c', digits: 1 },
    { key: 'potentially_exposed_all_roads', label: 'All mapped roads', unit: 'km', color: '#fda4af', digits: 1 },
  ]

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.aside
            className="flood-drawer glass-surface"
            data-testid="flood-drawer"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
          >
            <header className="flood-head">
              <div>
                <div className="flood-kicker">
                  <Waves size={13} /> Uzspace Challenge 1 · Sardoba Dam Breach
                </div>
                <h2>Flood extent &amp; exposed assets</h2>
                <div className="flood-dates">
                  Breach 1 May 2020 · Sentinel-1A 23 Apr 2020 → 5 May 2020 · EPSG:32642
                </div>
              </div>
              <button type="button" className="flood-icon-btn" onClick={onClose} title="Close flood panel" aria-label="Close flood panel">
                <X size={15} />
              </button>
            </header>

            <div className="flood-scroll">
              {loading && <p className="flood-note">Loading flood deliverables…</p>}
              {error && (
                <p className="flood-note flood-note-warn">
                  <AlertTriangle size={13} /> {error}
                </p>
              )}

              {summary && (
                <>
                  <div className="flood-metrics">
                    {metricTiles.map((tile) => (
                      <div className="flood-metric" key={tile.key}>
                        <span className="flood-metric-label">{tile.label}</span>
                        <span className="flood-metric-value" style={{ color: tile.color }}>
                          {fmt(metrics[tile.key]?.value, tile.digits)}
                          <em>{tile.unit}</em>
                        </span>
                      </div>
                    ))}
                  </div>

                  <section className="flood-section">
                    <h3><Download size={13} /> Download challenge outputs</h3>
                    <div className="flood-downloads">
                      {FLOOD_DOWNLOADS.map((filename) => (
                        <a key={filename} href={`${STATIC_BASE}/downloads/${filename}`} download={filename}>
                          <Download size={12} /> {filename}
                        </a>
                      ))}
                    </div>
                  </section>

                  <section className="flood-section">
                    <h3>
                      <Layers3 size={13} /> Map layers
                    </h3>
                    <div className="flood-chips">
                      {LAYER_META.map((meta) => (
                        <button
                          key={meta.key}
                          type="button"
                          className={`flood-chip${layers[meta.key] ? ' is-on' : ''}`}
                          style={{ borderColor: layers[meta.key] ? meta.color : undefined }}
                          onClick={() => setLayers((prev) => ({ ...prev, [meta.key]: !prev[meta.key] }))}
                        >
                          <span className="flood-dot" style={{ background: meta.color }} />
                          {meta.label}
                        </button>
                      ))}
                    </div>
                    <p className="flood-hint">
                      {source === 'api' ? 'Served by the FastAPI backend.' : 'Served from the static demo bundle.'} Toggle the
                      VV rasters to inspect the SAR evidence behind the flood boundary.
                    </p>
                  </section>

                  <section className="flood-section">
                    <button type="button" className="flood-collapse" onClick={() => setShowMethod((v) => !v)}>
                      <span>
                        <Info size={13} /> How the flood boundary was identified
                      </span>
                      <ChevronDown size={13} style={{ transform: showMethod ? 'rotate(180deg)' : 'none' }} />
                    </button>
                    {showMethod && (
                      <dl className="flood-method">
                        {Object.entries(method).map(([k, v]) => (
                          <div key={k}>
                            <dt>{k.replaceAll('_', ' ')}</dt>
                            <dd>{String(v)}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </section>

                  <section className="flood-section">
                    <h3>Diagnostic sample · {total} points</h3>
                    <ul className="flood-validation">
                      {Object.keys(CATEGORY_LABEL).map((key) => (
                        <li key={key}>
                          <span className="flood-dot" style={{ background: CATEGORY_COLOR[key] }} />
                          <span>{CATEGORY_LABEL[key]}</span>
                          <strong>{counts[key] ?? 0}</strong>
                        </li>
                      ))}
                    </ul>
                    <p className="flood-hint">
                      Self-diagnostic sample check only — not an area-wide accuracy estimate. Counts are mutually exclusive and
                      sum to {total}.
                    </p>
                  </section>

                  <section className="flood-section">
                    <h3>
                      <MapPin size={13} /> Priority inspection locations
                    </h3>
                    {priorities.length === 0 && <p className="flood-note">No priority locations in this payload.</p>}
                    <ol className="flood-priority">
                      {priorities.map((p) => (
                        <li key={p.location_id}>
                          <button
                            type="button"
                            className={`flood-priority-row${selected === p.location_id ? ' is-selected' : ''}`}
                            onClick={() => flyTo(p.lon, p.lat, p.location_id)}
                          >
                            <span className="flood-rank">{p.priority_rank}</span>
                            <span className="flood-priority-body">
                              <span className="flood-priority-top">
                                <strong>{p.asset_type.replaceAll('_', ' ')}</strong>
                                <code>{p.location_id}</code>
                                <span className={`flood-conf flood-conf-${p.confidence}`}>{p.confidence}</span>
                              </span>
                              <span className="flood-priority-reason">{p.priority_reason}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ol>
                  </section>

                  <section className="flood-section">
                    <button type="button" className="flood-collapse" onClick={() => setShowLimits((v) => !v)}>
                      <span>
                        <AlertTriangle size={13} /> Limitations &amp; attribution
                      </span>
                      <ChevronDown size={13} style={{ transform: showLimits ? 'rotate(180deg)' : 'none' }} />
                    </button>
                    {showLimits && (
                      <>
                        <ul className="flood-limits">
                          {(summary.limitations ?? []).map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                        <p className="flood-attribution">{(summary.attribution ?? []).join(' · ')}</p>
                      </>
                    )}
                  </section>

                  <p className="flood-hint">
                    An asset inside the mapped flood footprint is <strong>potentially exposed</strong>; this does not confirm
                    damage, road closure, or the presence of people.
                  </p>
                </>
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  )
}
