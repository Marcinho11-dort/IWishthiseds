import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import { ensureMaplibreWorker } from '../lib/maplibreWorker'

ensureMaplibreWorker()
import { motion } from 'motion/react'
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Camera,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Compass,
  Download,
  Droplets,
  Eye,
  Footprints,
  Globe,
  HelpCircle,
  MapPin,
  Radio,
  RotateCcw,
  RotateCw,
  Square,
  Target,
  Volume2,
} from 'lucide-react'
import { Panorama360Viewer, type PanoHotspot } from '../components/three/Panorama360Viewer'
import { type PastureSummary } from '../lib/api'
import { formatConditionLabel, formatWaterStatus } from '../lib/formatLabels'
import { usePrefs } from '../lib/prefs'
import { asset } from '../lib/asset'
import { fitBoundaryToSvg } from '../lib/uzbekistanMap'
import { useApp } from '../lib/store'
import { buildShepherdBriefingText, useVoiceShepherd } from '../lib/voiceBriefing'

interface FieldSample {
  id: string
  pastureName: string
  stopTitle: string
  coords: [number, number]
  elevationM: number
  ndvi: number
  soilMoisture07: number
  biomassKgHa: number
  dominantFlora: string
  timestamp: string
}

type ViewportEngine = 'photo360' | 'terrain3d'

function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371
  const dLat = ((b[1] - a[1]) * Math.PI) / 180
  const dLon = ((b[0] - a[0]) * Math.PI) / 180
  const lat1 = (a[1] * Math.PI) / 180
  const lat2 = (b[1] * Math.PI) / 180
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return Math.round(2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(Math.max(0, 1 - x))))
}

function compassLabel(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8]
}

export function Field360Page() {
  const { prefs, t, monthName } = usePrefs()
  const voice = useVoiceShepherd()
  const {
    index,
    geo,
    selectedId,
    selectPasture,
    selectedDetail,
    fieldWaypoints,
    fieldMode,
    setFieldMode,
    soilWeather,
    scienceProfile,
    simulation,
    monthIndex,
  } = useApp()
  const borderRings = useMemo(() => {
    if (index?.country.border_rings?.length) return index.country.border_rings
    return index?.country.border_ring?.length ? [index.country.border_ring] : []
  }, [index?.country.border_ring, index?.country.border_rings])
  const countryMap = useMemo(() => fitBoundaryToSvg(borderRings, 260, 156, 10), [borderRings])

  const [viewportEngine, setViewportEngine] = useState<ViewportEngine>('photo360')
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const markersRef = useRef<maplibregl.Marker[]>([])
  const [mapReady, setMapReady] = useState(false)

  const [walkState, setWalkState] = useState<{ pid: string; idx: number; walked: number }>({
    pid: selectedId,
    idx: 0,
    walked: 0,
  })
  const [heading, setHeading] = useState(35)
  const [pitch, setPitch] = useState(0)
  const [panoRotateCmd, setPanoRotateCmd] = useState<{ seq: number; deltaDeg: number }>({ seq: 0, deltaDeg: 0 })
  const [samples, setSamples] = useState<FieldSample[]>([])
  const [hudOpen, setHudOpen] = useState(true)
  const [radarOpen, setRadarOpen] = useState(false)

  // NURA 3D Tour live 360° sphere sweep listener
  useEffect(() => {
    const onNuraPano = (ev: Event) => {
      const deg = (ev as CustomEvent<{ deltaDeg?: number }>).detail?.deltaDeg ?? 80
      setViewportEngine('photo360')
      setPanoRotateCmd(prev => ({ seq: prev.seq + 1, deltaDeg: deg }))
    }
    window.addEventListener('nura:pano-action', onNuraPano)
    return () => window.removeEventListener('nura:pano-action', onNuraPano)
  }, [])

  // Steppe GeoGuessr 360° Challenge state (works across all 24 Uzbekistan zones!)
  const [roundSeed, setRoundSeed] = useState(0)
  const [guessId, setGuessId] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [totalScore, setTotalScore] = useState(0)
  const [roundsPlayed, setRoundsPlayed] = useState(0)

  const secretPasture: PastureSummary | null = useMemo(() => {
    if (!index?.pastures.length) return null
    if (fieldMode !== 'challenge') return null
    return index.pastures[(roundSeed * 7 + 4) % index.pastures.length]
  }, [index, fieldMode, roundSeed])

  const activePastureId = fieldMode === 'challenge' && secretPasture ? secretPasture.id : selectedId
  const activeSummary = useMemo(
    () => index?.pastures.find((p) => p.id === activePastureId) ?? null,
    [index, activePastureId],
  )

  const wpIndex = walkState.pid === activePastureId ? walkState.idx : 0
  const distanceWalkedM = walkState.pid === activePastureId ? walkState.walked : 0

  const waypoints = useMemo(() => fieldWaypoints?.waypoints ?? [], [fieldWaypoints])
  const currentWp = waypoints[wpIndex % Math.max(1, waypoints.length)]

  // Pick the real 360° equirectangular panorama & yaw offset for the active pasture + paddock step
  const panoramaUrl = useMemo(() => {
    if (fieldMode === 'challenge' && secretPasture?.panorama) return asset(secretPasture.panorama)
    return asset(selectedDetail?.panorama ?? activeSummary?.panorama ?? '/panoramas/zaamin_alpine_360.jpg')
  }, [fieldMode, secretPasture, selectedDetail, activeSummary])

  const panoramaYaw = useMemo(() => {
    const base =
      fieldMode === 'challenge'
        ? (secretPasture?.panorama_yaw ?? 0)
        : (selectedDetail?.panorama_yaw ?? activeSummary?.panorama_yaw ?? 0)
    // Shift viewpoint azimuth by 72° on each paddock step so stepping feels like turning toward the next sector
    return (base + wpIndex * 72) % 360
  }, [fieldMode, secretPasture, selectedDetail, activeSummary, wpIndex])

  // Build real agronomic 3D-projected hotspots embedded inside the 360° photograph
  const panoHotspots: PanoHotspot[] = useMemo(() => {
    const ndviVal = currentWp?.ndvi ?? selectedDetail?.ndvi ?? 0.48
    const elevVal = currentWp?.elevation_m ?? selectedDetail?.elevation_m ?? 920
    const smVal = soilWeather?.soil_moisture_0_7cm_m3 ?? scienceProfile?.soil_horizon.soil_moisture_0_7cm_m3 ?? 0.24
    const biomass = Math.round(ndviVal * 1850 + elevVal * 0.14)
    const flora = selectedDetail?.dominant_flora ?? 'Festuca-Artemisia steppe'
    const potableWater = selectedDetail?.nearest_water
    const dryWater = selectedDetail?.nearest_dry_water
    const waterName = potableWater
      ? potableWater.name
      : dryWater
        ? `${dryWater.name} (${formatWaterStatus(dryWater.status, prefs.lang)})`
        : t('field.nearestWater')
    const waterMetric = potableWater ? `${potableWater.distance_km} km` : dryWater ? formatWaterStatus('dry', prefs.lang) : '—'
    const waterDetail = potableWater
      ? `${t('field.nearestWater')}: ${potableWater.name} (${potableWater.distance_km} km, ${formatWaterStatus(potableWater.seasonality ?? potableWater.status, prefs.lang)}${potableWater.observed_date ? `, ${potableWater.observed_date}` : ''}).`
      : dryWater
        ? t('water.dryAlert', { name: dryWater.name, km: dryWater.distance_km, status: formatWaterStatus(dryWater.status, prefs.lang) })
        : t('water.noPotable')
    const nextWp = waypoints[(wpIndex + 1) % Math.max(1, waypoints.length)]

    return [
      {
        id: 'flora',
        label: t('field.canopyQuadrat'),
        metric: `${biomass} kg/ha`,
        detail: `${t('map.flora')}: ${flora} · NDVI ${ndviVal.toFixed(2)} (${formatConditionLabel(selectedDetail?.condition, prefs.lang)}).`,
        yawDeg: (panoramaYaw + 22) % 360,
        pitchDeg: -14,
        color: '#2fb880',
        action: 'inspect',
      },
      {
        id: 'soil',
        label: t('field.soilProbe'),
        metric: `${smVal.toFixed(2)} m³/m³`,
        detail: `${selectedDetail?.soil_type ?? 'Steppe sierozem'} · Open-Meteo 0–7cm ${smVal.toFixed(2)} m³/m³ · SOC ${(scienceProfile?.soil_horizon.organic_carbon_pct ?? 1.4).toFixed(1)}%.`,
        yawDeg: (panoramaYaw - 44 + 360) % 360,
        pitchDeg: -22,
        color: '#d89b3c',
        action: 'probe',
      },
      {
        id: 'water',
        label: waterName,
        metric: waterMetric,
        detail: waterDetail,
        yawDeg: (panoramaYaw + 108) % 360,
        pitchDeg: -4,
        color: potableWater ? '#4b9ce2' : '#f87171',
        action: 'inspect',
      },
      ...(nextWp
        ? [
            {
              id: 'next',
              label: t('field.stepTo', { name: nextWp.title }),
              metric: `${nextWp.next_distance_m} m`,
              detail: `${nextWp.title} (${nextWp.elevation_m}m · NDVI ${nextWp.ndvi.toFixed(2)})`,
              yawDeg: (panoramaYaw - 128 + 360) % 360,
              pitchDeg: -8,
              color: '#f2f0ea',
              action: 'next_stop' as const,
            },
          ]
        : []),
    ]
  }, [currentWp, selectedDetail, soilWeather, scienceProfile, activeSummary, waypoints, wpIndex, panoramaYaw, t])

  // Initialize MapLibre 3D Satellite Terrain only when user toggles 'terrain3d'
  useEffect(() => {
    if (viewportEngine !== 'terrain3d') {
      if (mapRef.current) {
        markersRef.current.forEach((m) => m.remove())
        markersRef.current = []
        mapRef.current.remove()
        mapRef.current = null
        setMapReady(false)
      }
      return
    }
    if (!containerRef.current || mapRef.current) return
    const startCenter = currentWp?.coordinates ?? activeSummary?.center ?? [68.41, 39.74]
    const map = new maplibregl.Map({
      container: containerRef.current,
      center: startCenter,
      zoom: 14.8,
      pitch: 79,
      bearing: 35,
      maxPitch: 85,
      minZoom: 12,
      maxZoom: 17.5,
      style: {
        version: 8,
        sky: {
          'sky-color': '#182433',
          'sky-horizon-blend': 0.55,
          'horizon-color': '#93a6b8',
          'horizon-fog-blend': 0.48,
          'fog-color': '#354352',
          'fog-ground-blend': 0.68,
        },
        sources: {
          sat: {
            type: 'raster',
            tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
            tileSize: 256,
            maxzoom: 17,
          },
          dem: {
            type: 'raster-dem',
            tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
            encoding: 'terrarium',
            tileSize: 256,
            maxzoom: 15,
          },
        },
        layers: [
          { id: 'sat-layer', type: 'raster', source: 'sat' },
          {
            id: 'dem-shade',
            type: 'hillshade',
            source: 'dem',
            paint: { 'hillshade-exaggeration': 0.42, 'hillshade-shadow-color': '#0b0d10' },
          },
        ],
      },
    })

    map.on('load', () => {
      map.setTerrain({ source: 'dem', exaggeration: 2.0 })
      map.addSource('field-trail', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      })
      map.addLayer({
        id: 'field-trail-line',
        type: 'line',
        source: 'field-trail',
        paint: {
          'line-color': '#d89b3c',
          'line-width': 3,
          'line-dasharray': [2.5, 2],
        },
      })
      setMapReady(true)
    })

    map.on('rotate', () => setHeading(Math.round(((map.getBearing() % 360) + 360) % 360)))
    map.on('pitch', () => setPitch(Math.round(map.getPitch())))

    mapRef.current = map
    return () => {
      markersRef.current.forEach((m) => m.remove())
      markersRef.current = []
      map.remove()
      mapRef.current = null
      setMapReady(false)
    }
  }, [viewportEngine]) // eslint-disable-line react-hooks/exhaustive-deps

  // Sync trail & waypoints in 3D Satellite Terrain mode
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || viewportEngine !== 'terrain3d') return

    const src = map.getSource('field-trail') as maplibregl.GeoJSONSource | undefined
    if (src) {
      if (fieldMode === 'roam' && waypoints.length >= 2) {
        src.setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates: waypoints.map((w) => w.coordinates) },
            },
          ],
        })
      } else {
        src.setData({ type: 'FeatureCollection', features: [] })
      }
    }

    markersRef.current.forEach((m) => m.remove())
    markersRef.current = []
    if (fieldMode !== 'roam') return

    for (const wp of waypoints) {
      const el = document.createElement('button')
      el.type = 'button'
      const active = wp.index === wpIndex
      el.textContent = `${wp.index + 1}`
      el.title = `${wp.title} (${wp.elevation_m}m · NDVI ${wp.ndvi.toFixed(2)})`
      el.style.cssText = `
        width: ${active ? 30 : 24}px;
        height: ${active ? 30 : 24}px;
        border-radius: 999px;
        border: 2px solid ${active ? '#f2f0ea' : '#d89b3c'};
        background: ${active ? '#2fb880' : 'rgba(11,13,17,0.9)'};
        color: ${active ? '#07090b' : '#f2f0ea'};
        font-family: var(--font-mono);
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
      `
      el.onclick = () => {
        setWalkState((prev) => ({
          pid: activePastureId,
          idx: wp.index,
          walked: (prev.pid === activePastureId ? prev.walked : 0) + (wp.index === prev.idx ? 0 : 280),
        }))
      }
      markersRef.current.push(new maplibregl.Marker({ element: el }).setLngLat(wp.coordinates).addTo(map))
    }
  }, [mapReady, viewportEngine, waypoints, wpIndex, fieldMode, activePastureId])

  useEffect(() => {
    const map = mapRef.current
    if (!map || viewportEngine !== 'terrain3d') return
    if (fieldMode === 'challenge' && secretPasture) {
      map.flyTo({ center: secretPasture.center, zoom: 14.5, pitch: 80, bearing: 45, duration: 1100 })
      return
    }
    if (currentWp) {
      map.flyTo({
        center: currentWp.coordinates,
        zoom: 15.1,
        pitch: 79,
        bearing: currentWp.bearing_deg,
        duration: 1000,
      })
    }
  }, [currentWp, fieldMode, secretPasture, viewportEngine])

  const rotateBy = (delta: number) => {
    if (viewportEngine === 'photo360') {
      setPanoRotateCmd((prev) => ({ seq: prev.seq + 1, deltaDeg: delta }))
      return
    }
    const map = mapRef.current
    if (!map) return
    const next = (map.getBearing() + delta + 360) % 360
    map.easeTo({ bearing: next, duration: 420 })
    setHeading(Math.round(next))
  }

  const jumpToStop = useCallback(
    (targetIdx: number) => {
      if (!waypoints.length) return
      const clamped = ((targetIdx % waypoints.length) + waypoints.length) % waypoints.length
      const cur = waypoints[wpIndex % waypoints.length]
      setWalkState({
        pid: activePastureId,
        idx: clamped,
        walked: distanceWalkedM + Math.max(120, Math.round(cur.next_distance_m * 0.9)),
      })
    },
    [waypoints, wpIndex, activePastureId, distanceWalkedM],
  )

  const dropProbe = useCallback(() => {
    const sm = soilWeather?.soil_moisture_0_7cm_m3 ?? scienceProfile?.soil_horizon.soil_moisture_0_7cm_m3 ?? 0.24
    const ndviVal = currentWp?.ndvi ?? selectedDetail?.ndvi ?? 0.45
    const elevVal = currentWp?.elevation_m ?? selectedDetail?.elevation_m ?? 900
    const estBiomass = Math.round(ndviVal * 1850 + elevVal * 0.14)
    const entry: FieldSample = {
      id: `${Date.now()}`,
      pastureName: selectedDetail?.name ?? activePastureId,
      stopTitle: currentWp?.title ?? 'Station Center',
      coords: currentWp?.coordinates ?? selectedDetail?.center ?? [68.41, 39.74],
      elevationM: elevVal,
      ndvi: ndviVal,
      soilMoisture07: sm,
      biomassKgHa: estBiomass,
      dominantFlora: scienceProfile?.dominant_flora ?? selectedDetail?.dominant_flora ?? 'Festuca-Artemisia steppe',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    }
    setSamples((prev) => [entry, ...prev].slice(0, 12))
  }, [currentWp, selectedDetail, activePastureId, soilWeather, scienceProfile])

  const handleHotspotClick = useCallback(
    (h: PanoHotspot) => {
      if (h.action === 'next_stop') {
        jumpToStop(wpIndex + 1)
      } else if (h.action === 'probe') {
        dropProbe()
      }
    },
    [jumpToStop, wpIndex, dropProbe],
  )

  const handlePanoHeading = useCallback((h: number, p: number) => {
    setHeading(h)
    setPitch(p)
  }, [])

  const exportFieldLog = () => {
    if (!samples.length) return
    const md = [
      `# AgroPulse Uzbekistan — 360° Field Survey Log`,
      `Exported: ${new Date().toISOString()}`,
      `Pasture: ${selectedDetail?.name ?? activePastureId} (${selectedDetail?.province ?? ''})`,
      '',
      '| Time | Waypoint | Coordinates | Elev (m) | NDVI | SM 0-7cm | Biomass (kg/ha) | Flora |',
      '|---|---|---|---:|---:|---:|---:|---|',
      ...samples.map(
        (s) =>
          `| ${s.timestamp} | ${s.stopTitle} | ${s.coords[1].toFixed(4)}N, ${s.coords[0].toFixed(4)}E | ${s.elevationM} | ${s.ndvi.toFixed(2)} | ${s.soilMoisture07.toFixed(2)} | ${s.biomassKgHa} | ${s.dominantFlora} |`,
      ),
    ].join('\n')
    const blob = new Blob([md], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `agropulse-field-log-${activePastureId}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleLockGuess = () => {
    if (!guessId || !secretPasture || !index) return
    const guessed = index.pastures.find((p) => p.id === guessId)
    if (!guessed) return
    const dist = haversineKm(guessed.center, secretPasture.center)
    const pts = Math.max(0, Math.round(5000 * Math.exp(-dist / 160)))
    setTotalScore((s) => s + pts)
    setRoundsPlayed((r) => r + 1)
    setSubmitted(true)
  }

  const nextChallengeRound = () => {
    setRoundSeed((s) => s + 1)
    setGuessId(null)
    setSubmitted(false)
  }

  const radarData = useMemo(() => {
    if (!waypoints.length) return null
    const pts = waypoints.map((w) => w.coordinates)
    const feat = geo?.pastures.features.find((f) => String(f.properties?.id) === activePastureId)
    const polyCoords =
      feat && feat.geometry.type === 'Polygon' ? (feat.geometry.coordinates[0] as [number, number][]) : pts
    const all = [...pts, ...polyCoords]
    const lons = all.map((c) => c[0])
    const lats = all.map((c) => c[1])
    const minLon = Math.min(...lons)
    const maxLon = Math.max(...lons)
    const minLat = Math.min(...lats)
    const maxLat = Math.max(...lats)
    const spanLon = Math.max(0.015, maxLon - minLon)
    const spanLat = Math.max(0.015, maxLat - minLat)
    const proj = (c: [number, number]): [number, number] => [
      18 + ((c[0] - minLon) / spanLon) * 164,
      118 - ((c[1] - minLat) / spanLat) * 96,
    ]
    return {
      poly: polyCoords.map((c) => proj(c).join(',')).join(' '),
      wps: waypoints.map((w) => ({ ...w, xy: proj(w.coordinates) })),
    }
  }, [waypoints, geo, activePastureId])

  const activeRadarWp = radarData?.wps.find((w) => w.index === wpIndex) ?? radarData?.wps[0]
  const compassCardinals = [
    { deg: 0, label: 'N' },
    { deg: 45, label: 'NE' },
    { deg: 90, label: 'E' },
    { deg: 135, label: 'SE' },
    { deg: 180, label: 'S' },
    { deg: 225, label: 'SW' },
    { deg: 270, label: 'W' },
    { deg: 315, label: 'NW' },
  ]

  return (
    <div className="fullscreen-viewport" data-testid="field-360-page">
      {/* Main Viewport: Real 360° Photo Sphere (default) OR 3D Satellite Terrain */}
      {viewportEngine === 'photo360' ? (
        <Panorama360Viewer
          imageUrl={panoramaUrl}
          initialYawDeg={panoramaYaw}
          hotspots={panoHotspots}
          hideHotspots={fieldMode === 'challenge'}
          externalRotateCmd={panoRotateCmd}
          onHeadingChange={handlePanoHeading}
          onHotspotClick={handleHotspotClick}
        />
      ) : (
        <div ref={containerRef} style={{ width: '100%', height: '100%' }} data-testid="terrain-3d-viewport" />
      )}

      {/* Left Survey Station Control Panel (Collapsible for clean 360° Horizon!) */}
      <motion.div
        className="glass-surface field-hud-left"
        style={{
          position: 'fixed',
          top: 72,
          left: 'calc(var(--sidebar-w, 0px) + 12px)',
          width: hudOpen ? 344 : 'auto',
          minWidth: hudOpen ? undefined : 220,
          maxWidth: 'calc(100vw - var(--sidebar-w, 0px) - 24px)',
          maxHeight: hudOpen ? 'calc(100vh - 96px)' : 'none',
          overflowY: hudOpen ? 'auto' : 'visible',
          padding: hudOpen ? 14 : '9px 12px',
          zIndex: 25,
          display: 'flex',
          flexDirection: 'column',
          gap: hudOpen ? 10 : 0,
        }}
        initial={{ opacity: 0, x: -16 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
      >
        {!hudOpen ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.67rem', color: 'var(--meadow-bright)', fontFamily: 'var(--font-mono)' }}>
                {heading}° {compassLabel(heading)} · NDVI {(currentWp?.ndvi ?? selectedDetail?.ndvi ?? 0.48).toFixed(2)}
              </div>
              <div style={{ fontSize: '0.84rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {selectedDetail?.name ?? 'Field 360°'}
              </div>
            </div>
            <button
              type="button"
              className="btn-secondary"
              data-testid="btn-toggle-field-hud"
              style={{ padding: '5px 8px' }}
              onClick={() => setHudOpen(true)}
              aria-label={t('map.expandPanel')}
              title={t('map.expandPanel')}
            >
              <ChevronDown size={14} />
            </button>
          </div>
        ) : (
        <>
        {/* Mode Switcher + HUD Collapse */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div className="segmented">
            <button type="button" className={fieldMode === 'roam' ? 'active' : ''} onClick={() => setFieldMode('roam')}>
              <Eye size={13} /> {t('nav.field')}
            </button>
            <button
              type="button"
              className={fieldMode === 'challenge' ? 'active' : ''}
              data-testid="btn-geoguessr-mode"
              onClick={() => {
                setFieldMode('challenge')
                setSubmitted(false)
                setGuessId(null)
              }}
            >
              <Target size={13} /> GeoGuessr 360°
            </button>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span className="badge-neutral">
              {heading}° {compassLabel(heading)}
            </span>
            <button
              type="button"
              className="btn-secondary"
              data-testid="btn-toggle-field-hud"
              style={{ padding: '4px 7px' }}
              onClick={() => setHudOpen(false)}
              aria-label={t('field.collapseHud')}
              title={t('field.collapseHud')}
            >
              <ChevronUp size={13} />
            </button>
          </div>
        </div>

        {/* Viewport Switcher: Real 360° Photo Sphere vs 3D Satellite Terrain */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <button
            type="button"
            className={viewportEngine === 'photo360' ? 'btn-primary' : 'btn-secondary'}
            data-testid="btn-engine-photo360"
            style={{ fontSize: '0.76rem', padding: '7px 10px' }}
            onClick={() => setViewportEngine('photo360')}
          >
            <Camera size={13} /> {t('field.realPhoto360')}
          </button>
          <button
            type="button"
            className={viewportEngine === 'terrain3d' ? 'btn-primary' : 'btn-secondary'}
            data-testid="btn-engine-terrain3d"
            style={{ fontSize: '0.76rem', padding: '7px 10px' }}
            onClick={() => setViewportEngine('terrain3d')}
          >
            <Globe size={13} /> {t('field.satDem3d')}
          </button>
        </div>

        {/* V10 Voice Shepherd Audio Briefing directly inside 360° Field View */}
        {fieldMode === 'roam' && selectedDetail && (
          <button
            type="button"
            data-testid="btn-field360-voice"
            className={voice.speaking ? 'btn-primary' : 'btn-secondary'}
            style={{ justifyContent: 'center', fontSize: '0.76rem', padding: '7px 10px' }}
            onClick={() => {
              if (voice.speaking) {
                voice.stop()
              } else {
                const script = buildShepherdBriefingText({
                  lang: prefs.lang,
                  pasture: selectedDetail,
                  simulation,
                  soilWeather,
                  sentinel: null,
                  monthLabel: monthName(monthIndex),
                })
                void voice.speak(script, prefs.lang)
              }
            }}
          >
            {voice.speaking ? <Square size={12} /> : <Volume2 size={13} color="#5ad4a0" />}
            {voice.loadingAudio ? t('v10.voiceLoading') : voice.speaking ? t('v10.voiceStop') : `${t('v10.voiceTitle')} · ${t('v10.voicePlay')}`}
          </button>
        )}

        {fieldMode === 'roam' ? (
          <>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: 5 }}>
                <span>{t('field.selectStation')}</span>
                <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--meadow-bright)' }}>
                  {index?.pastures.length ?? 24} {t('nav.zones')}
                </span>
              </div>
              <select
                aria-label={t('field.selectStation')}
                value={selectedId}
                onChange={(e) => selectPasture(e.target.value, false)}
                style={{
                  width: '100%',
                  background: 'var(--bg-deep)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 9,
                  padding: '8px 10px',
                  fontSize: '0.8rem',
                }}
              >
                {index?.pastures.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {p.province}
                  </option>
                ))}
              </select>
              {selectedDetail && (selectedDetail.panorama_is_representative || !selectedDetail.nearest_water) && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 7 }}>
                  {selectedDetail.panorama_is_representative && (
                    <div className="badge-neutral" style={{ fontSize: '0.68rem', color: '#fde68a', justifyContent: 'flex-start' }}>
                      {t('prov.representativePano')}
                    </div>
                  )}
                  {!selectedDetail.nearest_water && (
                    <div className="status-banner overgrazing_alert" style={{ padding: '6px 9px', fontSize: '0.72rem' }}>
                      <span>
                        {selectedDetail.nearest_dry_water
                          ? t('water.dryAlert', {
                              name: selectedDetail.nearest_dry_water.name,
                              km: selectedDetail.nearest_dry_water.distance_km,
                              status: formatWaterStatus(selectedDetail.nearest_dry_water.status, prefs.lang),
                            })
                          : t('water.noPotable')}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {currentWp && (
              <div className="card-block" style={{ padding: 12 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.72rem',
                    color: 'var(--wheat)',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  <span>
                    {t('field.stationOf', { cur: currentWp.index + 1, total: waypoints.length })}
                  </span>
                  <span>{t('field.traversed', { m: distanceWalkedM })}</span>
                </div>
                <strong style={{ display: 'block', marginTop: 4, fontSize: '0.92rem' }}>{currentWp.title}</strong>
                <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)', marginTop: 3, lineHeight: 1.48 }}>
                  {currentWp.note}
                </div>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 10,
                    marginTop: 8,
                    fontSize: '0.74rem',
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--meadow-bright)',
                  }}
                >
                  <span>{currentWp.elevation_m}m {t('field.elevShort')}</span>
                  <span>NDVI {currentWp.ndvi.toFixed(2)}</span>
                  <span style={{ color: 'var(--river)' }}>
                    <Droplets size={11} style={{ display: 'inline', verticalAlign: 'middle' }} /> SM{' '}
                    {(soilWeather?.soil_moisture_0_7cm_m3 ?? 0.24).toFixed(2)}
                  </span>
                </div>
              </div>
            )}

            {/* 360° Pan + Rotational Paddock Stepping */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
              <button type="button" className="btn-secondary" style={{ fontSize: '0.77rem' }} onClick={() => rotateBy(-45)}>
                <RotateCcw size={13} /> {t('field.panLeft')}
              </button>
              <button type="button" className="btn-secondary" style={{ fontSize: '0.77rem' }} onClick={() => rotateBy(45)}>
                {t('field.panRight')} <RotateCw size={13} />
              </button>
              <button type="button" className="btn-secondary" style={{ fontSize: '0.77rem' }} onClick={() => jumpToStop(wpIndex - 1)}>
                <ArrowLeft size={13} /> {t('field.prevPaddock')}
              </button>
              <button
                type="button"
                className="btn-primary"
                style={{ fontSize: '0.77rem' }}
                onClick={() => jumpToStop(wpIndex + 1)}
                data-testid="btn-step-forward"
              >
                <Footprints size={13} /> {t('field.nextPaddock')} <ArrowRight size={13} />
              </button>
            </div>

            {/* Live Soil & Biomass Probe Sampler */}
            <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
              <button
                type="button"
                className="btn-secondary"
                data-testid="btn-drop-probe"
                style={{ flex: 1, borderColor: 'var(--border-active)', color: 'var(--meadow-bright)', fontSize: '0.78rem' }}
                onClick={dropProbe}
              >
                <ClipboardCheck size={14} /> {t('field.logProbe')}
              </button>
              {samples.length > 0 && (
                <button
                  type="button"
                  className="btn-secondary"
                  title={t('field.exportLog')}
                  style={{ padding: '8px 10px' }}
                  onClick={exportFieldLog}
                >
                  <Download size={14} />
                </button>
              )}
            </div>

            {samples.length > 0 && (
              <div className="card-block" style={{ padding: 10, maxHeight: 132, overflowY: 'auto' }} data-testid="field-survey-log">
                <div style={{ fontSize: '0.72rem', color: 'var(--wheat)', fontWeight: 600, marginBottom: 5 }}>
                  {t('field.surveyLog', { count: samples.length })}
                </div>
                <div style={{ display: 'grid', gap: 5 }}>
                  {samples.map((s) => (
                    <div key={s.id} style={{ fontSize: '0.72rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 4 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <strong>{s.stopTitle}</strong>
                        <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{s.timestamp}</span>
                      </div>
                      <div style={{ color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                        {s.biomassKgHa} kg/ha · NDVI {s.ndvi.toFixed(2)} · SM {s.soilMoisture07.toFixed(2)} · {s.elevationM}m
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          /* Steppe GeoGuessr 360° Challenge across all 24 Uzbekistan Zones */
          <div data-testid="geoguessr-panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '0.92rem', color: 'var(--wheat)' }}>
                {t('field.roundTitle', { round: roundsPlayed + (submitted ? 0 : 1) })}
              </strong>
              <span className="badge-live">
                <Award size={11} /> {t('field.pts', { pts: totalScore })}
              </span>
            </div>

            <div className="card-block" style={{ padding: 11, fontSize: '0.78rem', lineHeight: 1.5 }}>
              <div style={{ color: 'var(--meadow-bright)', fontWeight: 600, marginBottom: 4 }}>
                <HelpCircle size={12} style={{ display: 'inline', verticalAlign: 'middle' }} /> {t('field.clues')}
              </div>
              <div>
                {t('map.elevation')}: <strong>~{secretPasture?.elevation_m} m</strong> · {t('map.biome')}: <strong>{secretPasture?.biome}</strong>
              </div>
              <div>
                {t('field.nearestWater')}: <strong>{secretPasture?.nearest_water_km ?? '—'} km</strong> · NDVI:{' '}
                <strong>{secretPasture?.ndvi.toFixed(2)}</strong>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn-secondary" style={{ flex: 1, fontSize: '0.77rem' }} onClick={() => rotateBy(-60)}>
                <RotateCcw size={13} /> {t('field.panLeft')}
              </button>
              <button type="button" className="btn-secondary" style={{ flex: 1, fontSize: '0.77rem' }} onClick={() => rotateBy(60)}>
                {t('field.panRight')} <RotateCw size={13} />
              </button>
            </div>

            {/* Interactive Uzbekistan 24-Node Pin Picker */}
            <div className="card-block" style={{ padding: 9 }} data-testid="geoguessr-minimap">
              <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginBottom: 5, display: 'flex', justifyContent: 'space-between' }}>
                <span>{t('field.pickStation', { count: index?.pastures.length ?? 24 })}</span>
                {guessId && <span style={{ color: 'var(--wheat)' }}>{index?.pastures.find((p) => p.id === guessId)?.province}</span>}
              </div>
              <svg
                viewBox="0 0 260 156"
                style={{ width: '100%', height: 142, background: 'var(--bg-deep)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}
              >
                {borderRings.map((ring, ringIndex) => (
                  <polygon
                    key={`country-border-${ringIndex}`}
                    points={ring.map((coordinate) => countryMap.project(coordinate).join(',')).join(' ')}
                    fill="rgba(47, 184, 128, 0.08)"
                    stroke="rgba(242, 240, 234, 0.34)"
                    strokeWidth={1.1}
                  />
                ))}
                {submitted && secretPasture && guessId && (() => {
                  const g = index?.pastures.find((p) => p.id === guessId)
                  if (!g) return null
                  const [x1, y1] = countryMap.project(g.center)
                  const [x2, y2] = countryMap.project(secretPasture.center)
                  return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#d89b3c" strokeWidth={1.6} strokeDasharray="4 3" />
                })()}
                {index?.pastures.map((p) => {
                  const [x, y] = countryMap.project(p.center)
                  const isGuess = p.id === guessId
                  const isSecret = submitted && secretPasture?.id === p.id
                  return (
                    <g
                      key={p.id}
                      style={{ cursor: submitted ? 'default' : 'pointer' }}
                      onClick={() => {
                        if (!submitted) setGuessId(p.id)
                      }}
                    >
                      <circle
                        cx={x}
                        cy={y}
                        r={isSecret || isGuess ? 5.8 : 3.6}
                        fill={isSecret ? '#2fb880' : isGuess ? '#d89b3c' : '#a1a9b5'}
                        stroke="#0b0d10"
                        strokeWidth={1.1}
                      />
                      <title>
                        {p.name} ({p.province})
                      </title>
                    </g>
                  )
                })}
              </svg>
            </div>

            <select
              aria-label="Select Region to Lock Guess"
              value={guessId ?? ''}
              onChange={(e) => setGuessId(e.target.value)}
              disabled={submitted}
              style={{
                width: '100%',
                padding: 8,
                borderRadius: 9,
                background: 'var(--bg-deep)',
                border: '1px solid var(--border-strong)',
                fontSize: '0.8rem',
              }}
            >
              <option value="">{t('field.chooseStation')}</option>
              {index?.pastures.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.province})
                </option>
              ))}
            </select>

            {!submitted ? (
              <button type="button" className="btn-primary" disabled={!guessId} onClick={handleLockGuess} data-testid="btn-lock-guess">
                <MapPin size={14} /> {t('field.lockGuess')}
              </button>
            ) : secretPasture && guessId ? (
              <div className="status-banner optimal" style={{ flexDirection: 'column', gap: 6 }}>
                <div>
                  {t('field.actualStation')}: <strong>{secretPasture.name}</strong> ({secretPasture.province})
                </div>
                <div>
                  {t('field.distanceOff')}:{' '}
                  <strong>
                    {haversineKm(
                      index?.pastures.find((p) => p.id === guessId)?.center ?? secretPasture.center,
                      secretPasture.center,
                    )}{' '}
                    km
                  </strong>
                </div>
                <button type="button" className="btn-primary" onClick={nextChallengeRound}>
                  {t('field.nextMystery')}
                </button>
              </div>
            ) : null}
          </div>
        )}
        </>
        )}
      </motion.div>

      {/* Top-Right Aviation Compass Tape + Collapsible Sector Radar Drawer */}
      <div
        className="glass-surface desktop-only-hud"
        data-testid="field-compass-tape"
        style={{
          position: 'fixed',
          top: 72,
          right: 16,
          width: 300,
          padding: '8px 12px',
          zIndex: 24,
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '0.7rem',
            color: 'var(--meadow-bright)',
            fontFamily: 'var(--font-mono)',
            marginBottom: 4,
          }}
        >
          <span>
            <Compass size={12} style={{ display: 'inline', verticalAlign: 'middle' }} /> HDG {heading}° {compassLabel(heading)}
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            PITCH {pitch}° · {currentWp?.elevation_m ?? selectedDetail?.elevation_m ?? 900}m
          </span>
        </div>
        <div style={{ position: 'relative', height: 22, overflow: 'hidden', borderTop: '1px solid var(--border-subtle)' }}>
          {compassCardinals.map((c) => {
            let diff = c.deg - heading
            if (diff > 180) diff -= 360
            if (diff < -180) diff += 360
            const pct = 50 + (diff / 90) * 50
            if (pct < 2 || pct > 98) return null
            return (
              <span
                key={c.label}
                style={{
                  position: 'absolute',
                  left: `${pct}%`,
                  top: 3,
                  transform: 'translateX(-50%)',
                  fontSize: c.label.length === 1 ? '0.72rem' : '0.62rem',
                  fontWeight: c.label.length === 1 ? 700 : 500,
                  color: c.label === 'N' ? 'var(--wheat)' : 'var(--text-secondary)',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {c.label}
              </span>
            )
          })}
          <div style={{ position: 'absolute', left: '50%', top: 0, width: 2, height: 7, background: 'var(--wheat)', transform: 'translateX(-50%)' }} />
        </div>
      </div>

      {/* Top-Right Collapsible Tactical Paddock Radar (Synchronized 360° FOV Cone) */}
      {fieldMode === 'roam' && radarData && (
        <div
          className="desktop-only-hud"
          style={{
            position: 'fixed',
            top: 136,
            right: 16,
            zIndex: 24,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: 6,
          }}
        >
          <button
            type="button"
            className="glass-pill"
            data-testid="btn-toggle-field-radar"
            onClick={() => setRadarOpen((o) => !o)}
          >
            <Radio size={12} color="var(--meadow)" />
            <span>{t('field.radarBtn')}</span>
            <ChevronDown
              size={12}
              style={{
                transform: radarOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 160ms ease',
              }}
            />
          </button>

          {radarOpen && (
            <div
              className="glass-surface"
              data-testid="field-tactical-radar"
              style={{
                width: 220,
                padding: 10,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: 5 }}>
                <span>
                  <Radio size={11} style={{ display: 'inline', verticalAlign: 'middle', color: 'var(--meadow)' }} /> {t('field.sectorRadar')}
                </span>
                <span style={{ color: 'var(--wheat)', fontFamily: 'var(--font-mono)' }}>{t('field.lock360')}</span>
              </div>
              <svg viewBox="0 0 200 132" style={{ width: '100%', height: 124, background: 'var(--bg-deep)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                <polygon points={radarData.poly} fill="rgba(47, 184, 128, 0.12)" stroke="rgba(47, 184, 128, 0.45)" strokeWidth={1.1} />
                <polyline
                  fill="none"
                  stroke="#d89b3c"
                  strokeWidth={1.5}
                  strokeDasharray="3 2"
                  points={radarData.wps.map((w) => w.xy.join(',')).join(' ')}
                />
                {activeRadarWp && (
                  <g transform={`translate(${activeRadarWp.xy[0]}, ${activeRadarWp.xy[1]}) rotate(${heading})`}>
                    <path d="M 0 0 L -15 -34 A 36 36 0 0 1 15 -34 Z" fill="rgba(216, 155, 60, 0.25)" stroke="rgba(216, 155, 60, 0.65)" strokeWidth={0.8} />
                  </g>
                )}
                {radarData.wps.map((w) => {
                  const isAct = w.index === wpIndex
                  return (
                    <g key={w.index} style={{ cursor: 'pointer' }} onClick={() => jumpToStop(w.index)}>
                      <circle
                        cx={w.xy[0]}
                        cy={w.xy[1]}
                        r={isAct ? 6 : 4.2}
                        fill={isAct ? '#2fb880' : '#0b0d10'}
                        stroke={isAct ? '#f2f0ea' : '#d89b3c'}
                        strokeWidth={1.4}
                      />
                      <text x={w.xy[0]} y={w.xy[1] + 3} textAnchor="middle" fontSize="6.5" fill="#f2f0ea" fontWeight="700">
                        {w.index + 1}
                      </text>
                    </g>
                  )
                })}
              </svg>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
