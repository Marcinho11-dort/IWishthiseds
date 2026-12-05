import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import 'maplibre-gl/dist/maplibre-gl.css'
import * as maplibregl from 'maplibre-gl'
import { AnimatePresence, motion } from 'motion/react'
import {
  ChevronDown,
  Coins,
  Droplets,
  Flame,
  Globe,
  Layers,
  Mountain,
  Radio,
  Route,
  Waves,
  X,
} from 'lucide-react'
import { API, api, type FirmsUzbekistanResult } from '../lib/api'
import { formatWaterStatus } from '../lib/formatLabels'
import { ensureMaplibreWorker } from '../lib/maplibreWorker'
import { usePrefs } from '../lib/prefs'
import { useApp } from '../lib/store'
import { FloodPanel } from './FloodPanel'

ensureMaplibreWorker()

const apiBase = API.replace(/\/$/, '')
const satelliteTileUrl = apiBase
  ? `${apiBase}/api/tiles/satellite/{z}/{x}/{y}`
  : 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
const demTileUrl = `${apiBase}/api/tiles/dem/{z}/{x}/{y}`

function ndviColorExpr(): maplibregl.ExpressionSpecification {
  return [
    'interpolate',
    ['linear'],
    ['coalesce', ['get', 'ndvi'], 0.25],
    0.12, '#f87171',
    0.26, '#fbbf24',
    0.45, '#34d399',
    0.72, '#10b981',
  ]
}

/** Generate approximate geodesic circle polygon (~3km radius livestock safe walk range) around each water point. */
function makeWaterRadiiGeo(waters: GeoJSON.FeatureCollection): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = []
  const rKm = 3.0
  for (const f of waters.features) {
    if (f.geometry.type !== 'Point') continue
    if (f.properties?.usable_for_drinking === false || f.properties?.is_dry === true) continue
    const [lon, lat] = f.geometry.coordinates as [number, number]
    const dLat = rKm / 111.0
    const dLon = rKm / (111.0 * Math.max(0.25, Math.cos((lat * Math.PI) / 180)))
    const ring: [number, number][] = []
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * Math.PI * 2
      ring.push([lon + Math.cos(a) * dLon, lat + Math.sin(a) * dLat])
    }
    features.push({
      type: 'Feature',
      properties: { ...(f.properties ?? {}), radius_km: rKm },
      geometry: { type: 'Polygon', coordinates: [ring] },
    })
  }
  return { type: 'FeatureCollection', features }
}

export function PastureMap({ floodFocus = false }: { floodFocus?: boolean }) {
  const navigate = useNavigate()
  const { prefs, t } = usePrefs()
  const {
    index,
    geo,
    selectedId,
    selectPasture,
    selectedDetail,
    terrain3d,
    setTerrain3d,
    cameraTarget,
    flyNational,
  } = useApp()

  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState<string | null>(null)
  const markersRef = useRef<maplibregl.Marker[]>([])
  const fireMarkersRef = useRef<maplibregl.Marker[]>([])
  const herdMarkerRef = useRef<maplibregl.Marker | null>(null)
  const selectRef = useRef(selectPasture)
  useEffect(() => { selectRef.current = selectPasture }, [selectPasture])

  // Real interactive layer controls + Live NASA FIRMS VIIRS Thermal Hotspots
  const [layersOpen, setLayersOpen] = useState(false)
  const [floodOpen, setFloodOpen] = useState(floodFocus)
  const [showPaddocks, setShowPaddocks] = useState(!floodFocus)
  const [showWaterRadii, setShowWaterRadii] = useState(!floodFocus)
  const [showRoutes, setShowRoutes] = useState(!floodFocus)
  const [showFirms, setShowFirms] = useState(!floodFocus)
  const [firmsData, setFirmsData] = useState<FirmsUzbekistanResult | null>(null)
  const [activeFire, setActiveFire] = useState<{ lat: number; lon: number; frp_mw: number; date: string } | null>(null)
  const [popupOpen, setPopupOpen] = useState(false)
  const activeLayerCount = [terrain3d, showPaddocks, showWaterRadii, showRoutes, showFirms].filter(Boolean).length

  useEffect(() => {
    if (floodFocus) return
    let alive = true
    void api.firmsUzbekistan()
      .then((res) => {
        if (alive) setFirmsData(res)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [floodFocus])

  const waterRadiiGeo = useMemo(
    () => (geo ? makeWaterRadiiGeo(geo.waters) : { type: 'FeatureCollection' as const, features: [] }),
    [geo],
  )

  // Initialize MapLibre + AWS Terrarium 3D DEM once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = new maplibregl.Map({
      container: containerRef.current,
      center: floodFocus ? [68.43, 40.53] : [64.58, 41.38],
      zoom: floodFocus ? 9.1 : 5.35,
      pitch: floodFocus ? 0 : 32,
      bearing: 0,
      maxPitch: 78,
      style: {
        version: 8,
        sky: {
          'sky-color': '#121924',
          'sky-horizon-blend': 0.45,
          'horizon-color': '#3a4a5c',
          'fog-color': '#18202a',
          'fog-ground-blend': 0.55,
        },
        sources: {
          basemap: {
            type: 'raster',
            tiles: [satelliteTileUrl],
            tileSize: 256,
            maxzoom: 17,
            attribution: 'Esri World Imagery',
          },
          'terrarium-terrain': {
            type: 'raster-dem',
            tiles: [demTileUrl],
            encoding: 'terrarium',
            tileSize: 256,
            maxzoom: 15,
          },
          'terrarium-hillshade': {
            type: 'raster-dem',
            tiles: [demTileUrl],
            encoding: 'terrarium',
            tileSize: 256,
            maxzoom: 15,
          },
        },
        layers: [
          {
            id: 'dark-basemap',
            type: 'raster',
            source: 'basemap',
            paint: { 'raster-brightness-max': 0.78, 'raster-contrast': 0.14, 'raster-saturation': -0.04 },
          },
          {
            id: 'terrain-hillshade',
            type: 'hillshade',
            source: 'terrarium-hillshade',
            paint: {
              'hillshade-exaggeration': 0.52,
              'hillshade-shadow-color': '#090b0f',
              'hillshade-highlight-color': '#f0eadc',
              'hillshade-accent-color': '#49525e',
            },
          },
        ],
      },
    })

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right')
    map.on('error', (event) => {
      const message = event.error?.message
      if (typeof message === 'string' && /style|source|tile/i.test(message)) {
        setMapError(message)
      }
    })

    map.on('style.load', () => {
      setMapError(null)
      map.setTerrain(floodFocus ? null : { source: 'terrarium-terrain', exaggeration: 1.85 })

      const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
      map.addSource('uz-border', { type: 'geojson', data: empty })
      map.addSource('pastures-src', { type: 'geojson', data: empty })
      map.addSource('pasture-glow-src', { type: 'geojson', data: empty })
      map.addSource('paddocks-src', { type: 'geojson', data: empty })
      map.addSource('routes-src', { type: 'geojson', data: empty })
      map.addSource('water-radii-src', { type: 'geojson', data: empty })
      map.addSource('firms-src', { type: 'geojson', data: empty })
      map.addSource('migration-route-src', { type: 'geojson', data: empty })
      map.addSource('field-visits-src', { type: 'geojson', data: empty })

      // Glowing Uzbekistan National Boundary
      map.addLayer({
        id: 'uz-border-aura',
        type: 'line',
        source: 'uz-border',
        paint: { 'line-color': '#10b981', 'line-width': 7, 'line-opacity': 0.22, 'line-blur': 4 },
      })
      map.addLayer({
        id: 'uz-border-glow',
        type: 'line',
        source: 'uz-border',
        paint: { 'line-color': '#6ee7b7', 'line-width': 2.2, 'line-opacity': 0.8, 'line-dasharray': [3, 2] },
      })

      // National-zoom glowing NDVI regional heat halos (fade gracefully as you zoom into 3D paddocks)
      map.addLayer({
        id: 'pasture-national-glow',
        type: 'circle',
        source: 'pasture-glow-src',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 4.5, 22, 8.5, 42, 11, 8],
          'circle-color': ndviColorExpr(),
          'circle-blur': 0.85,
          'circle-opacity': ['interpolate', ['linear'], ['zoom'], 4.5, 0.52, 9.2, 0.25, 11.2, 0.0],
        },
      })

      // 3km Livestock Safe Water-Walk Radii
      map.addLayer({
        id: 'water-radii-fill',
        type: 'fill',
        source: 'water-radii-src',
        paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.16 },
      })
      map.addLayer({
        id: 'water-radii-line',
        type: 'line',
        source: 'water-radii-src',
        paint: { 'line-color': '#38bdf8', 'line-width': 1.6, 'line-dasharray': [2, 2], 'line-opacity': 0.75 },
      })

      // Color-coded NDVI Pasture Polygons
      map.addLayer({
        id: 'pastures-halo',
        type: 'fill',
        source: 'pastures-src',
        paint: {
          'fill-color': ndviColorExpr(),
          'fill-opacity': 0.34,
        },
      })
      map.addLayer({
        id: 'pastures-outline',
        type: 'line',
        source: 'pastures-src',
        paint: {
          'line-color': ndviColorExpr(),
          'line-width': 2.6,
          'line-opacity': 0.95,
        },
      })

      // 3D Extruded Rotational Paddocks (A, B, C, D)
      map.addLayer({
        id: 'paddocks-3d',
        type: 'fill-extrusion',
        source: 'paddocks-src',
        paint: {
          'fill-extrusion-color': ndviColorExpr(),
          'fill-extrusion-height': ['coalesce', ['get', 'extrude_m'], 220],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.76,
        },
      })

      // Glowing Golden Herd Rotation Routes
      map.addLayer({
        id: 'rotation-routes-glow',
        type: 'line',
        source: 'routes-src',
        paint: { 'line-color': '#fbbf24', 'line-width': 8, 'line-opacity': 0.28, 'line-blur': 4 },
      })
      map.addLayer({
        id: 'rotation-routes-line',
        type: 'line',
        source: 'routes-src',
        paint: {
          'line-color': '#fbbf24',
          'line-width': 3.4,
          'line-dasharray': [2, 1.5],
          'line-opacity': 0.96,
        },
      })

      // Live NASA FIRMS NOAA-20 VIIRS Thermal Hotspots Layer
      map.addLayer({
        id: 'firms-glow',
        type: 'circle',
        source: 'firms-src',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['coalesce', ['get', 'frp_mw'], 5], 1, 10, 25, 22],
          'circle-color': '#ef4444',
          'circle-blur': 0.85,
          'circle-opacity': 0.55,
        },
      })
      map.addLayer({
        id: 'firms-core',
        type: 'circle',
        source: 'firms-src',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['coalesce', ['get', 'frp_mw'], 5], 1, 3.8, 25, 7],
          'circle-color': '#f97316',
          'circle-stroke-color': '#fef08a',
          'circle-stroke-width': 1.2,
          'circle-opacity': 0.95,
        },
      })

      // Smart Herd Migration Corridor Line + Waypoints
      map.addLayer({
        id: 'migration-route-glow',
        type: 'line',
        source: 'migration-route-src',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-color': '#10b981', 'line-width': 9, 'line-opacity': 0.28, 'line-blur': 5 },
      })
      map.addLayer({
        id: 'migration-route-line',
        type: 'line',
        source: 'migration-route-src',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: {
          'line-color': '#34d399',
          'line-width': 3.6,
          'line-dasharray': [2.2, 1.4],
          'line-opacity': 0.96,
        },
      })
      map.addLayer({
        id: 'migration-route-pts',
        type: 'circle',
        source: 'migration-route-src',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 6,
          'circle-color': ['match', ['get', 'kind'], 'dest', '#10b981', 'water', '#38bdf8', '#fbbf24'],
          'circle-stroke-color': '#ecfdf5',
          'circle-stroke-width': 2,
        },
      })

      // Live SQLite Field Notebook Observation Pins (Web + Telegram)
      map.addLayer({
        id: 'field-visits-pins',
        type: 'circle',
        source: 'field-visits-src',
        paint: {
          'circle-radius': 6.5,
          'circle-color': ['match', ['get', 'water_status'], 'dry', '#ef4444', 'available', '#38bdf8', '#a855f7'],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1.8,
          'circle-opacity': 0.94,
        },
      })

      if (floodFocus) {
        for (const id of [
          'uz-border-aura',
          'uz-border-glow',
          'pasture-national-glow',
          'water-radii-fill',
          'water-radii-line',
          'pastures-halo',
          'pastures-outline',
          'paddocks-3d',
          'rotation-routes-glow',
          'rotation-routes-line',
          'firms-glow',
          'firms-core',
          'migration-route-glow',
          'migration-route-line',
          'migration-route-pts',
          'field-visits-pins',
        ]) {
          map.setLayoutProperty(id, 'visibility', 'none')
        }
      }

      const setPointer = () => { map.getCanvas().style.cursor = 'pointer' }
      const clearPointer = () => { map.getCanvas().style.cursor = '' }
      map.on('mouseenter', 'pastures-halo', setPointer)
      map.on('mouseleave', 'pastures-halo', clearPointer)
      map.on('mouseenter', 'paddocks-3d', setPointer)
      map.on('mouseleave', 'paddocks-3d', clearPointer)
      map.on('mouseenter', 'firms-core', setPointer)
      map.on('mouseleave', 'firms-core', clearPointer)

      map.on('click', 'firms-core', (e: maplibregl.MapLayerMouseEvent) => {
        const feat = e.features?.[0]
        if (!feat || feat.geometry.type !== 'Point') return
        const [hlon, hlat] = feat.geometry.coordinates as [number, number]
        setActiveFire({
          lat: Number(hlat.toFixed(4)),
          lon: Number(hlon.toFixed(4)),
          frp_mw: Number(feat.properties?.frp_mw ?? 5),
          date: String(feat.properties?.date ?? '5d'),
        })
      })

      map.on('click', 'paddocks-3d', (e: maplibregl.MapLayerMouseEvent) => {
        const pid = e.features?.[0]?.properties?.pasture_id
        if (typeof pid === 'string') {
          selectRef.current(pid, true)
          setPopupOpen(true)
        }
      })
      map.on('click', 'pastures-halo', (e: maplibregl.MapLayerMouseEvent) => {
        const pid = e.features?.[0]?.properties?.id
        if (typeof pid === 'string') {
          selectRef.current(pid, true)
          setPopupOpen(true)
        }
      })

      setMapReady(true)
    })

    mapRef.current = map
    return () => {
      markersRef.current.forEach((m) => m.remove())
      markersRef.current = []
      fireMarkersRef.current.forEach((m) => m.remove())
      fireMarkersRef.current = []
      herdMarkerRef.current?.remove()
      herdMarkerRef.current = null
      map.remove()
      mapRef.current = null
      setMapReady(false)
    }
  }, [floodFocus])

  // Toggle 3D Terrain DEM exaggeration
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    map.setTerrain(!floodFocus && terrain3d ? { source: 'terrarium-terrain', exaggeration: 1.85 } : null)
  }, [terrain3d, mapReady, floodFocus])

  // Sync GeoJSON sources reliably once BOTH mapReady AND geo exist!
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !geo) return
    ;(map.getSource('uz-border') as maplibregl.GeoJSONSource | undefined)?.setData(geo.country_border)
    ;(map.getSource('pastures-src') as maplibregl.GeoJSONSource | undefined)?.setData(geo.pastures)
    ;(map.getSource('paddocks-src') as maplibregl.GeoJSONSource | undefined)?.setData(geo.paddocks)
    ;(map.getSource('routes-src') as maplibregl.GeoJSONSource | undefined)?.setData(geo.rotation_routes)
    ;(map.getSource('water-radii-src') as maplibregl.GeoJSONSource | undefined)?.setData(waterRadiiGeo)
    if (index) {
      const glowPts: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: index.pastures.map((p) => ({
          type: 'Feature',
          properties: { id: p.id, ndvi: p.ndvi },
          geometry: { type: 'Point', coordinates: p.center },
        })),
      }
      ;(map.getSource('pasture-glow-src') as maplibregl.GeoJSONSource | undefined)?.setData(glowPts)
    }
  }, [geo, index, mapReady, waterRadiiGeo])

  // Sync Live NASA FIRMS GeoJSON source + crisp glowing top thermal hotspot markers
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !firmsData?.geojson || floodFocus) return
    ;(map.getSource('firms-src') as maplibregl.GeoJSONSource | undefined)?.setData(firmsData.geojson)

    fireMarkersRef.current.forEach((m) => m.remove())
    fireMarkersRef.current = []
    if (!showFirms || !firmsData.hotspots.length) return

    for (const h of firmsData.hotspots.slice(0, 35)) {
      const dot = document.createElement('button')
      dot.type = 'button'
      dot.title = `NASA FIRMS VIIRS · ${h.frp_mw} MW (${h.date})`
      const sz = h.frp_mw >= 15 ? 13 : h.frp_mw >= 6 ? 10 : 8
      dot.style.cssText = `width:${sz}px;height:${sz}px;border-radius:999px;border:1.5px solid #fef08a;background:#f97316;box-shadow:0 0 12px 3px rgba(239,68,68,0.85);cursor:pointer;padding:0;z-index:4;`
      dot.onclick = (e) => {
        e.stopPropagation()
        setActiveFire({ lat: h.lat, lon: h.lon, frp_mw: h.frp_mw, date: h.date })
      }
      fireMarkersRef.current.push(new maplibregl.Marker({ element: dot }).setLngLat([h.lon, h.lat]).addTo(map))
    }
  }, [firmsData, mapReady, showFirms, floodFocus])

  // Toggle interactive map layers cleanly
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    if (floodFocus) return
    const setVis = (id: string, on: boolean) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
    }
    setVis('paddocks-3d', showPaddocks)
    setVis('water-radii-fill', showWaterRadii)
    setVis('water-radii-line', showWaterRadii)
    setVis('rotation-routes-glow', showRoutes)
    setVis('rotation-routes-line', showRoutes)
    setVis('firms-glow', showFirms)
    setVis('firms-core', showFirms)
    if (herdMarkerRef.current) {
      herdMarkerRef.current.getElement().style.display = showRoutes ? 'block' : 'none'
    }
  }, [mapReady, showPaddocks, showWaterRadii, showRoutes, showFirms, floodFocus])

  // Zero-lag DOM Marker animating GPS Herd Beacon along selected pasture's rotational route (no GeoJSON tile worker lag!)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || floodFocus || !selectedDetail?.rotation_route || selectedDetail.rotation_route.length < 2) return
    const pts = selectedDetail.rotation_route
    if (!herdMarkerRef.current) {
      const el = document.createElement('div')
      el.title = 'Active GPS Herd Position'
      el.style.cssText =
        'width:16px;height:16px;border-radius:999px;background:#fbbf24;border:3px solid #fef3c7;box-shadow:0 0 18px rgba(251,191,36,0.95);pointer-events:none;'
      herdMarkerRef.current = new maplibregl.Marker({ element: el }).setLngLat(pts[0]).addTo(map)
    }
    const marker = herdMarkerRef.current
    let stepIdx = 0
    const totalSteps = 80
    const timer = window.setInterval(() => {
      stepIdx = (stepIdx + 1) % totalSteps
      const cycle = stepIdx / totalSteps
      const segFloat = cycle * (pts.length - 1)
      const idx = Math.min(pts.length - 2, Math.floor(segFloat))
      const frac = segFloat - idx
      const lon = pts[idx][0] + (pts[idx + 1][0] - pts[idx][0]) * frac
      const lat = pts[idx][1] + (pts[idx + 1][1] - pts[idx][1]) * frac
      marker.setLngLat([lon, lat])
    }, 100)
    return () => window.clearInterval(timer)
  }, [mapReady, selectedDetail, floodFocus])

  // Update interactive pasture pill markers & water pins
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !index || !geo || floodFocus) return
    markersRef.current.forEach((m) => m.remove())
    markersRef.current = []

    for (const f of geo.waters.features) {
      if (f.geometry.type !== 'Point') continue
      const props = f.properties ?? {}
      const nonPotable = props.usable_for_drinking === false || props.is_dry === true
      const pin = document.createElement('div')
      pin.className = 'water-pin'
      pin.style.zIndex = '2'
      if (nonPotable) {
        pin.style.background = 'rgba(239, 68, 68, 0.85)'
        pin.style.borderColor = '#fca5a5'
      }
      const statusTxt = nonPotable ? t('map.dryNonPotable') : formatWaterStatus(String(props.seasonality ?? props.status ?? ''), prefs.lang)
      const obsTxt = props.observed_date ? ` · ${String(props.observed_date)}` : ''
      pin.title = `${String(props.name ?? 'Water Source')} (${statusTxt}${obsTxt})`
      const mk = new maplibregl.Marker({ element: pin }).setLngLat(f.geometry.coordinates as [number, number]).addTo(map)
      markersRef.current.push(mk)
    }

    for (const p of index.pastures) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `uz-map-marker ${p.id === selectedId ? 'selected' : ''}`
      btn.style.zIndex = p.id === selectedId ? '10' : '5'
      btn.setAttribute('data-pasture-id', p.id)
      const dotColor = p.ndvi >= 0.48 ? '#34d399' : p.ndvi >= 0.25 ? '#fbbf24' : '#f87171'
      const dot = document.createElement('span')
      dot.style.cssText = `width:7px;height:7px;border-radius:50%;background:${p.id === selectedId ? '#04150d' : dotColor};display:inline-block`
      const nameSpan = document.createElement('span')
      nameSpan.textContent = p.name.split(' ')[0]
      const ndviSpan = document.createElement('span')
      ndviSpan.style.cssText = 'font-family:var(--font-mono);opacity:0.88'
      ndviSpan.textContent = p.ndvi.toFixed(2)
      btn.replaceChildren(dot, nameSpan, ndviSpan)
      btn.onclick = (e) => {
        e.stopPropagation()
        selectRef.current(p.id, true)
        setPopupOpen(true)
        map.flyTo({
          center: p.center,
          zoom: Math.max(11.3, p.zoom),
          pitch: 58,
          bearing: 22,
          duration: 1350,
          essential: true,
        })
      }
      const mk = new maplibregl.Marker({ element: btn, anchor: 'bottom' }).setLngLat(p.center).addTo(map)
      markersRef.current.push(mk)
    }
  }, [index, geo, selectedId, mapReady, prefs.lang, t, floodFocus])

  // Smooth camera flights
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !cameraTarget || floodFocus) return
    map.flyTo({
      center: cameraTarget.center,
      zoom: cameraTarget.zoom,
      pitch: cameraTarget.pitch,
      bearing: cameraTarget.bearing,
      duration: 1450,
      essential: true,
    })
  }, [cameraTarget, mapReady, floodFocus])

  // NURA 3D Tour & Visual Q&A live camera choreography (focuses zone elevation/water, orbits 3D mountains, or opens FIRMS radar)
  useEffect(() => {
    let retryTimer = 0
    let orbitTimer = 0
    const applyAction = (det: {
      mode?: string
      pastureId?: string
      monthIndex?: number
      livestockType?: string
      headCount?: number
      lon?: number
      lat?: number
      zoom?: number
      pitch?: number
      terrain3d?: boolean
    }) => {
      const map = mapRef.current
      if (!map) return false
      const mode = det.mode
      if (mode === 'focus_zone' && typeof det.lon === 'number' && typeof det.lat === 'number') {
        if (det.terrain3d !== false) setTerrain3d(true)
        setShowPaddocks(true)
        setPopupOpen(false)
        map.flyTo({
          center: [det.lon, det.lat],
          zoom: det.zoom ?? 11.4,
          pitch: det.pitch ?? 62,
          bearing: 26,
          duration: 1350,
          essential: true,
        })
      } else if (mode === 'orbit3d') {
        setTerrain3d(true)
        setShowPaddocks(true)
        setPopupOpen(false)
        const tgtLon = typeof det.lon === 'number' ? det.lon : 68.45
        const tgtLat = typeof det.lat === 'number' ? det.lat : 39.65
        map.flyTo({
          center: [tgtLon, tgtLat],
          zoom: det.zoom ?? 9.5,
          pitch: 64,
          bearing: 36,
          duration: 1550,
          essential: true,
        })
        window.clearTimeout(orbitTimer)
        orbitTimer = window.setTimeout(() => {
          mapRef.current?.easeTo({ bearing: -24, pitch: 60, duration: 2100, essential: true })
        }, 1600)
      } else if (mode === 'firms') {
        setShowFirms(true)
        setLayersOpen(true)
        setPopupOpen(false)
        map.flyTo({
          center: [64.6, 41.15],
          zoom: 5.5,
          pitch: 36,
          bearing: -8,
          duration: 1350,
          essential: true,
        })
      } else if (mode === 'migration') {
        const origId = det.pastureId || 'aralkum_saxaul'
        setPopupOpen(false)
        void api
          .migrationRoutes(origId, det.monthIndex ?? 4, (det.livestockType as 'sheep_goat' | 'cattle' | 'horse') ?? 'sheep_goat', det.headCount ?? 350, 1)
          .then((res) => {
            const top = res.routes[0]
            if (top) {
              window.dispatchEvent(new CustomEvent('agropulse:migration-route', { detail: { origin: res.origin, candidate: top } }))
            }
          })
          .catch(() => {})
      }
      return true
    }

    const onNuraMap = (ev: Event) => {
      const det = (ev as CustomEvent<{
        mode?: string
        pastureId?: string
        monthIndex?: number
        livestockType?: string
        headCount?: number
        lon?: number
        lat?: number
        zoom?: number
        pitch?: number
        terrain3d?: boolean
      }>).detail ?? {}
      if (!applyAction(det)) {
        window.clearTimeout(retryTimer)
        retryTimer = window.setTimeout(() => {
          applyAction(det)
        }, 450)
      }
    }
    window.addEventListener('nura:map-action', onNuraMap)
    return () => {
      window.clearTimeout(retryTimer)
      window.clearTimeout(orbitTimer)
      window.removeEventListener('nura:map-action', onNuraMap)
    }
  }, [setTerrain3d])

  // Render Smart Herd Migration Corridor line + water waypoints on 3D map
  useEffect(() => {
    const drawCorridor = (origin: { center: [number, number]; pasture_name: string }, cand: {
      pasture_name: string
      center: [number, number]
      corridor_coords: [number, number][]
      water_stops: { name: string; coordinates: [number, number] }[]
    }) => {
      const map = mapRef.current
      if (!map || !mapReady) return
      const coords = cand.corridor_coords.length >= 2 ? cand.corridor_coords : [origin.center, cand.center]
      const fc: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { title: `${origin.pasture_name} -> ${cand.pasture_name}` },
            geometry: { type: 'LineString', coordinates: coords },
          },
          {
            type: 'Feature',
            properties: { kind: 'origin', title: origin.pasture_name },
            geometry: { type: 'Point', coordinates: origin.center },
          },
          ...cand.water_stops.map((w) => ({
            type: 'Feature' as const,
            properties: { kind: 'water', title: w.name },
            geometry: { type: 'Point' as const, coordinates: w.coordinates },
          })),
          {
            type: 'Feature',
            properties: { kind: 'dest', title: cand.pasture_name },
            geometry: { type: 'Point', coordinates: cand.center },
          },
        ],
      }
      ;(map.getSource('migration-route-src') as maplibregl.GeoJSONSource | undefined)?.setData(fc)
      const bounds = new maplibregl.LngLatBounds()
      coords.forEach((c) => bounds.extend(c))
      map.fitBounds(bounds, { padding: { top: 90, bottom: 110, left: 360, right: 80 }, pitch: 44, duration: 1200, maxZoom: 8.5 })
    }

    const onCorridor = (ev: Event) => {
      const det = (ev as CustomEvent<{
        origin?: { center: [number, number]; pasture_name: string }
        candidate?: { pasture_name: string; center: [number, number]; corridor_coords: [number, number][]; water_stops: { name: string; coordinates: [number, number] }[] }
      }>).detail
      if (det?.origin && det?.candidate) {
        drawCorridor(det.origin, det.candidate)
      }
    }
    window.addEventListener('agropulse:migration-route', onCorridor)
    return () => window.removeEventListener('agropulse:migration-route', onCorridor)
  }, [mapReady])

  // Sync live SQLite field visit pins (Web GPS + Telegram bot locations)
  useEffect(() => {
    const loadVisits = () => {
      const map = mapRef.current
      if (!map || !mapReady || floodFocus) return
      void api
        .listVisits(undefined, index?.version, 100)
        .then((res) => {
          const fc: GeoJSON.FeatureCollection = {
            type: 'FeatureCollection',
            features: res.visits
              .map((v) => {
                const matched = index?.pastures.find((p) => p.id === v.pasture_id)
                const coords =
                  typeof v.lon === 'number' && typeof v.lat === 'number'
                    ? [v.lon, v.lat]
                    : matched?.center
                if (!coords) return null
                return {
                  type: 'Feature' as const,
                  properties: {
                    id: v.id,
                    pasture_name: v.pasture_name,
                    water_status: v.water_status,
                    source: v.source,
                    visit_date: v.visit_date,
                  },
                  geometry: { type: 'Point' as const, coordinates: coords },
                }
              })
              .filter((x): x is NonNullable<typeof x> => x !== null),
          }
          ;(map.getSource('field-visits-src') as maplibregl.GeoJSONSource | undefined)?.setData(fc)
        })
        .catch(() => {})
    }
    loadVisits()
    window.addEventListener('agropulse:visit-saved', loadVisits)
    return () => window.removeEventListener('agropulse:visit-saved', loadVisits)
  }, [index, mapReady, floodFocus])

  return (
    <div style={{ position: 'absolute', inset: 0 }} data-testid="pasture-map">
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      {mapError && (
        <div
          role="alert"
          className="glass-surface"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 30,
            width: 'min(360px, calc(100% - 32px))',
            padding: 16,
            textAlign: 'center',
          }}
        >
          <strong style={{ display: 'block', marginBottom: 6 }}>Map display is temporarily unavailable</strong>
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginBottom: 12 }}>
            The map tiles or terrain could not be loaded. Check the network or backend connection.
          </div>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setMapError(null)
              mapRef.current?.resize()
            }}
          >
            Retry map
          </button>
        </div>
      )}

      {floodFocus && !floodOpen && (
        <button
          type="button"
          className="glass-pill flood-map-reopen"
          onClick={() => setFloodOpen(true)}
          aria-label="Open Sardoba flood results"
        >
          <Waves size={14} color="#22d3ee" /> Flood impact results
        </button>
      )}

      {!floodFocus && (
      <>
      {/* Right-top compact HUD bar + Collapsible Map Layers Drawer (unclutters 3D canvas!) */}
      <div
        className="desktop-only-hud"
        style={{
          position: 'fixed',
          top: 72,
          right: 16,
          zIndex: 25,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          alignItems: 'flex-end',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <button
            type="button"
            className="glass-pill"
            onClick={() => {
              setPopupOpen(false)
              flyNational()
            }}
            data-testid="btn-national-view"
          >
            <Globe size={14} color="#6ee7b7" /> {t('map.allUzbekistan')}
          </button>
          <button
            type="button"
            className="glass-pill"
            data-testid="btn-map-layers-box"
            aria-expanded={layersOpen}
            onClick={() => {
              setLayersOpen((o) => !o)
              setFloodOpen(false)
            }}
            style={{
              borderColor: layersOpen ? 'rgba(47, 184, 128, 0.5)' : undefined,
              background: layersOpen ? 'rgba(18, 28, 25, 0.94)' : undefined,
            }}
          >
            <Layers size={14} color="#38bdf8" />
            <span>{t('map.layersBtn')}</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: '#6ee7b7' }}>
              {activeLayerCount}/5
            </span>
            <ChevronDown
              size={13}
              style={{
                transform: layersOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 160ms ease',
              }}
            />
          </button>
          <button
            type="button"
            className="glass-pill"
            data-testid="btn-toggle-flood"
            aria-expanded={floodOpen}
            title="Uzspace Challenge 1 — Sardoba flood extent and exposed assets"
            onClick={() => {
              setFloodOpen((o) => !o)
              setLayersOpen(false)
            }}
            style={{
              borderColor: floodOpen ? 'rgba(34, 211, 238, 0.55)' : undefined,
              background: floodOpen ? 'rgba(8, 30, 40, 0.94)' : undefined,
            }}
          >
            <Waves size={14} color="#22d3ee" />
            <span>Sardoba 2020</span>
          </button>
        </div>

        <AnimatePresence>
          {layersOpen && (
            <motion.div
              className="glass-surface"
              data-testid="map-layers-drawer"
              initial={{ opacity: 0, y: -6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.96 }}
              transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
              style={{
                transformOrigin: 'top right',
                padding: 9,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                minWidth: 214,
                borderRadius: 12,
                background: 'rgba(13, 17, 23, 0.95)',
              }}
            >
              <button
                type="button"
                className="glass-pill"
                style={{ width: '100%', justifyContent: 'space-between' }}
                onClick={() => setTerrain3d(!terrain3d)}
                data-testid="btn-toggle-3d"
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <Mountain size={14} color={terrain3d ? '#6ee7b7' : '#a7beb0'} /> {t('map.dem3d')}
                </span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: terrain3d ? '#6ee7b7' : '#64748b' }}>
                  {terrain3d ? t('common.on') : t('common.off')}
                </span>
              </button>
              <button
                type="button"
                className="glass-pill"
                style={{ width: '100%', justifyContent: 'space-between', borderColor: showPaddocks ? 'rgba(52,211,153,0.45)' : undefined }}
                onClick={() => setShowPaddocks(!showPaddocks)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <Layers size={14} color={showPaddocks ? '#34d399' : '#64748b'} /> {t('map.paddocks3d')}
                </span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: showPaddocks ? '#6ee7b7' : '#64748b' }}>
                  {showPaddocks ? t('common.on') : t('common.off')}
                </span>
              </button>
              <button
                type="button"
                className="glass-pill"
                style={{ width: '100%', justifyContent: 'space-between', borderColor: showWaterRadii ? 'rgba(56,189,248,0.45)' : undefined }}
                onClick={() => setShowWaterRadii(!showWaterRadii)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <Droplets size={14} color={showWaterRadii ? '#38bdf8' : '#64748b'} /> {t('map.waterRadii')}
                </span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: showWaterRadii ? '#38bdf8' : '#64748b' }}>
                  {showWaterRadii ? t('common.on') : t('common.off')}
                </span>
              </button>
              <button
                type="button"
                className="glass-pill"
                style={{ width: '100%', justifyContent: 'space-between', borderColor: showRoutes ? 'rgba(251,191,36,0.45)' : undefined }}
                onClick={() => setShowRoutes(!showRoutes)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <Route size={14} color={showRoutes ? '#fbbf24' : '#64748b'} /> {t('map.herdRoutes')}
                </span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: showRoutes ? '#fbbf24' : '#64748b' }}>
                  {showRoutes ? t('common.on') : t('common.off')}
                </span>
              </button>
              <button
                type="button"
                className="glass-pill"
                data-testid="btn-toggle-firms"
                style={{ width: '100%', justifyContent: 'space-between', borderColor: showFirms ? 'rgba(239, 68, 68, 0.55)' : undefined }}
                onClick={() => setShowFirms(!showFirms)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <Flame size={14} color={showFirms ? '#f97316' : '#64748b'} /> {t('map.firmsFire')}
                </span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: showFirms ? '#fb923c' : '#64748b' }}>
                  {firmsData?.firms_live ? firmsData.count : showFirms ? t('common.on') : t('common.off')}
                </span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      </>
      )}

      {/* Uzspace Challenge 1: Sardoba flood extent & exposed assets (existing /map page, no new route) */}
      <FloodPanel mapRef={mapRef} mapReady={mapReady} open={floodOpen} onClose={() => setFloodOpen(false)} />

      {/* Clicked NASA FIRMS Thermal Hotspot Mini-Card */}
      <AnimatePresence>
        {!floodFocus && activeFire && (
          <motion.div
            className="glass-surface desktop-only-hud"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            style={{
              position: 'fixed',
              top: 120,
              right: 16,
              width: 268,
              padding: 12,
              zIndex: 23,
              borderColor: 'rgba(239, 68, 68, 0.45)',
              fontSize: '0.76rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <strong style={{ color: '#fb923c', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Flame size={13} /> {t('map.firePopupTitle')}
              </strong>
              <button type="button" onClick={() => setActiveFire(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0 }}>
                <X size={13} />
              </button>
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', display: 'grid', gap: 2 }}>
              <div>FRP: <strong style={{ color: '#f97316' }}>{activeFire.frp_mw} MW</strong> · {activeFire.date}</div>
              <div>{activeFire.lat}°N, {activeFire.lon}°E</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live Floating Action Card for Clicked Pasture Zone (appears right beside map!) */}
      <AnimatePresence>
        {popupOpen && selectedDetail && (
          <motion.div
            key={selectedDetail.pasture_id}
            data-testid="map-zone-popup"
            className="glass-surface desktop-only-hud"
            initial={{ opacity: 0, y: 18, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 300, damping: 26 }}
            style={{
              position: 'fixed',
              bottom: 92,
              right: 16,
              width: 296,
              padding: 13,
              zIndex: 22,
              borderColor: 'rgba(52, 211, 153, 0.38)',
              display: 'flex',
              flexDirection: 'column',
              gap: 9,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <div>
                <div style={{ fontSize: '0.67rem', color: '#6ee7b7', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                  {t('map.activeZoneLock')} · {selectedDetail.province.toUpperCase()}
                </div>
                <strong style={{ fontSize: '0.96rem', color: '#ecfdf5' }}>{selectedDetail.name}</strong>
              </div>
              <button
                type="button"
                onClick={() => setPopupOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 2 }}
                title={t('common.close')}
              >
                <X size={14} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, fontSize: '0.73rem', fontFamily: 'var(--font-mono)' }}>
              <div className="metric-chip" style={{ padding: '6px 7px' }}>
                <div className="metric-chip-lbl">{t('map.biomass')}</div>
                <div style={{ color: '#34d399', fontWeight: 700 }}>{selectedDetail.mean_biomass_kg_ha} kg</div>
              </div>
              <div className="metric-chip" style={{ padding: '6px 7px' }}>
                <div className="metric-chip-lbl">{t('map.paddocks')}</div>
                <div style={{ color: '#fbbf24', fontWeight: 700 }}>{t('map.blocks', { n: selectedDetail.paddocks.length })}</div>
              </div>
              <div className="metric-chip" style={{ padding: '6px 7px' }}>
                <div className="metric-chip-lbl">{t('map.water')}</div>
                <div style={{ color: selectedDetail.nearest_water ? '#38bdf8' : '#f87171', fontWeight: 700 }}>
                  {selectedDetail.nearest_water
                    ? `${selectedDetail.nearest_water.distance_km} km`
                    : selectedDetail.water_availability_status === 'only_dry_sources'
                      ? formatWaterStatus('dry', prefs.lang)
                      : 'N/A'}
                </div>
              </div>
            </div>

            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
              {t('map.flora')}: <em style={{ color: '#a7f3d0' }}>{selectedDetail.dominant_flora}</em>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <button type="button" className="btn-secondary" style={{ justifyContent: 'center', fontSize: '0.73rem', padding: '7px 8px' }} onClick={() => navigate('/hub?tab=vf')}>
                <Radio size={13} color="#38bdf8" /> {t('map.virtualFence')}
              </button>
              <button type="button" className="btn-secondary" style={{ justifyContent: 'center', fontSize: '0.73rem', padding: '7px 8px' }} onClick={() => navigate('/hub?tab=carbon')}>
                <Coins size={13} color="#fbbf24" /> {t('map.carbonVcu')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
