import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Activity,
  CloudRain,
  Compass,
  Droplets,
  Layers,
  Map as MapIcon,
  Mountain,
  Pause,
  Play,
  RefreshCw,
  Satellite,
  ShieldAlert,
  Sprout,
} from 'lucide-react'
import { CinematicPageIntro } from '../components/KineticUI'
import { RealRotation3D, type DioramaMode } from '../components/three/RealRotation3D'
import { RealSatelliteLab3D } from '../components/three/RealSatelliteLab3D'
import { RealTerrainSoil3D } from '../components/three/RealTerrainSoil3D'
import { RealTranshumance3D } from '../components/three/RealTranshumance3D'
import { Scene3DBoundary } from '../components/three/Scene3DBoundary'
import { computePaddockHealth, SEASONAL_TRANSHUMANCE } from '../components/three/sceneHelpers'
import { api, type GbifFloraResult, type SoilGridsResult } from '../lib/api'
import { usePrefs } from '../lib/prefs'
import { useApp } from '../lib/store'

type SceneTab = 'soil' | 'rotation' | 'satellite' | 'transhumance'

interface DemStats {
  minElevM: number
  maxElevM: number
  reliefM: number
  isLiveTiles: boolean
}

const TABS: { id: SceneTab; icon: typeof Sprout }[] = [
  { id: 'soil', icon: Sprout },
  { id: 'rotation', icon: RefreshCw },
  { id: 'satellite', icon: Satellite },
  { id: 'transhumance', icon: Mountain },
]

const LANDSAT_BANDS = [
  { band: 'Band 2 · Blue (482 nm)', role: 'Atmospheric scattering & bare dry sand albedo filter', res: '30 m' },
  { band: 'Band 4 · Red (655 nm)', role: 'Chlorophyll absorption trough — drops sharply over healthy Festuca cover', res: '30 m' },
  { band: 'Band 5 · NIR (865 nm)', role: 'Mesophyll reflectance peak — drives NDVI = (B5 - B4) / (B5 + B4)', res: '30 m' },
  { band: 'Band 6 · SWIR-1 (1609 nm)', role: 'Canopy water stress & dry stubble discrimination in Karakul basins', res: '30 m' },
  { band: 'AWS Terrarium DEM Z11', role: '256x256 RGB terrain height decoding -> slope aspect & alpine snowline', res: '~38 m' },
]

export function Lab3DPage() {
  const navigate = useNavigate()
  const { t, monthName, formatMoney } = usePrefs()
  const [searchParams, setSearchParams] = useSearchParams()
  const {
    index,
    selectedId,
    selectPasture,
    selectedDetail,
    monthIndex,
    setMonthIndex,
    soilWeather,
    scienceProfile,
    headCount,
    setHeadCount,
    economics,
    slotErrors,
    retrySlot,
  } = useApp()

  const rawScene = searchParams.get('scene') as SceneTab | null
  const activeTab: SceneTab =
    rawScene && TABS.some((t) => t.id === rawScene) ? rawScene : 'soil'

  const setActiveTab = useCallback(
    (tab: SceneTab) => {
      setSearchParams({ scene: tab }, { replace: true })
    },
    [setSearchParams],
  )

  // Real DEM statistics reported by RealTerrainSoil3D
  const [demStats, setDemStats] = useState<DemStats | null>(null)
  const handleTerrainMeta = useCallback((meta: DemStats) => {
    setDemStats((prev) => {
      if (
        prev &&
        prev.minElevM === meta.minElevM &&
        prev.maxElevM === meta.maxElevM &&
        prev.reliefM === meta.reliefM &&
        prev.isLiveTiles === meta.isLiveTiles
      ) {
        return prev
      }
      return meta
    })
  }, [])

  // Soil Cube interactive state
  const [grazingStress, setGrazingStress] = useState(0.35)
  const [weatherOverride, setWeatherOverride] = useState<'live' | 'storm' | 'drought'>('live')

  // Rotation Diorama state
  const [simDay, setSimDay] = useState(62)
  const [playingDay, setPlayingDay] = useState(false)
  const [dioramaMode, setDioramaMode] = useState<DioramaMode>('split')

  // Satellite Exploded Stack state
  const [explode, setExplode] = useState(0.65)

  // Transhumance season playback state
  const [playingSeason, setPlayingSeason] = useState(false)
  const [soilgrids, setSoilgrids] = useState<SoilGridsResult | null>(null)
  const [gbif, setGbif] = useState<GbifFloraResult | null>(null)

  useEffect(() => {
    if (!selectedId) {
      setSoilgrids(null)
      setGbif(null)
      return
    }
    const ctrl = new AbortController()
    void api
      .soilgrids(selectedId)
      .then((res) => {
        if (!ctrl.signal.aborted) setSoilgrids(res)
      })
      .catch(() => {})
    void api
      .gbifFlora(selectedId)
      .then((res) => {
        if (!ctrl.signal.aborted) setGbif(res)
      })
      .catch(() => {})
    return () => ctrl.abort()
  }, [selectedId])

  // NURA 3D Tour live 3D Lab showcase choreography (Soil moisture storm -> Exploded Landsat 8 Spectral Stack!)
  useEffect(() => {
    const onNuraLab = (ev: Event) => {
      const mode = (ev as CustomEvent<{ mode?: string }>).detail?.mode
      if (mode === 'soil_storm') {
        setActiveTab('soil')
        setWeatherOverride('storm')
      } else if (mode === 'landsat_explode') {
        setActiveTab('satellite')
        setExplode(0.18)
        window.setTimeout(() => setExplode(0.86), 420)
      }
    }
    window.addEventListener('nura:lab-action', onNuraLab)
    return () => window.removeEventListener('nura:lab-action', onNuraLab)
  }, [setActiveTab])

  useEffect(() => {
    if (!playingDay || activeTab !== 'rotation') return
    const t = window.setInterval(() => {
      setSimDay((d) => (d >= 120 ? 1 : d + 2))
    }, 140)
    return () => window.clearInterval(t)
  }, [playingDay, activeTab])

  useEffect(() => {
    if (!playingSeason || activeTab !== 'transhumance') return
    const t = window.setInterval(() => {
      setMonthIndex((monthIndex + 1) % 12)
    }, 1250)
    return () => window.clearInterval(t)
  }, [playingSeason, activeTab, monthIndex, setMonthIndex])

  const sm0 =
    weatherOverride === 'storm'
      ? 0.44
      : weatherOverride === 'drought'
        ? 0.08
        : soilWeather?.soil_moisture_0_7cm_m3 ?? scienceProfile?.soil_horizon.soil_moisture_0_7cm_m3 ?? 0.24
  const sm28 =
    weatherOverride === 'storm'
      ? 0.46
      : weatherOverride === 'drought'
        ? 0.1
        : soilWeather?.soil_moisture_7_28cm_m3 ?? scienceProfile?.soil_horizon.soil_moisture_7_28cm_m3 ?? 0.27
  const et0 =
    weatherOverride === 'storm'
      ? 1.4
      : weatherOverride === 'drought'
        ? 6.5
        : soilWeather?.mean_et0_mm_day ?? 3.1
  const precipMm =
    weatherOverride === 'storm'
      ? 18.0
      : weatherOverride === 'drought'
        ? 0.0
        : soilWeather?.forecast_precip_5d_mm ?? 0.6

  const activeSummary = index?.pastures.find((p) => p.id === selectedId)
  const activeNdvi = selectedDetail?.ndvi ?? activeSummary?.ndvi ?? 0.56
  const activeLon = activeSummary?.center[0] ?? selectedDetail?.center[0] ?? 68.41
  const activeLat = activeSummary?.center[1] ?? selectedDetail?.center[1] ?? 39.74
  const activeElev = activeSummary?.elevation_m ?? selectedDetail?.elevation_m ?? 1940

  const soilHealthPct = Math.round(Math.max(8, Math.min(100, (activeNdvi / 0.72) * (1 - grazingStress * 0.72) * 100)))
  const rootDepthCm = Math.round(14 + (soilHealthPct / 100) * 42)

  const rotStatuses = computePaddockHealth(simDay, 'rotational', activeNdvi, headCount)
  const contStatuses = computePaddockHealth(simDay, 'continuous', activeNdvi, headCount)
  const rotAvgPct = Math.round((rotStatuses.reduce((s, x) => s + x.health, 0) / 4) * 100)
  const contAvgPct = Math.round((contStatuses.reduce((s, x) => s + x.health, 0) / 4) * 100)

  const transStop = SEASONAL_TRANSHUMANCE[monthIndex % 12]
  const horizon = scienceProfile?.soil_horizon
  const wilting = horizon?.wilting_point_m3 ?? 0.11
  const capacity = horizon?.field_capacity_m3 ?? 0.34
  const moistureGaugePct = Math.round(Math.max(0, Math.min(100, ((sm0 - wilting) / (capacity - wilting)) * 100)))
  const subsoilGaugePct = Math.round(Math.max(0, Math.min(100, ((sm28 - wilting) / (capacity - wilting)) * 100)))

  const monthlySeries = scienceProfile?.monthly_biomass ?? []
  const maxBiomass = Math.max(800, ...monthlySeries.map((m) => m.biomass_kg_ha))

  return (
    <div className="page-shell" data-testid="lab-3d-page">
      <div className="page-container">
        <CinematicPageIntro
          eyebrow={t('lab.eyebrow')}
          title={t('lab.title')}
          rightSlot={
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', maxWidth: '100%', minWidth: 0 }}>
              <select
                aria-label={t('field.selectStation')}
                data-testid="lab-pasture-select"
                value={selectedId}
                onChange={(e) => selectPasture(e.target.value, false)}
                style={{ background: 'var(--bg-deep)', border: '1px solid var(--border-strong)', borderRadius: 10, padding: '8px 12px', fontSize: '0.84rem', maxWidth: '100%' }}
              >
                {index?.pastures.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.province})</option>
                ))}
              </select>
              <select
                aria-label={t('home.cycle')}
                value={monthIndex}
                onChange={(e) => setMonthIndex(Number(e.target.value))}
                style={{ background: 'var(--bg-deep)', border: '1px solid var(--border-strong)', borderRadius: 10, padding: '8px 12px', fontSize: '0.84rem', maxWidth: '100%' }}
              >
                {Array.from({ length: 12 }, (_, idx) => (
                  <option key={idx} value={idx}>{monthName(idx)}</option>
                ))}
              </select>
            </div>
          }
        />

        {/* 4 Interactive Scene Switcher Tabs */}
        <div className="segmented" style={{ flexWrap: 'wrap', alignSelf: 'flex-start' }} data-testid="lab-tabs">
          {TABS.map(({ id, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={activeTab === id ? 'active' : ''}
              data-testid={`lab-tab-${id}`}
              onClick={() => setActiveTab(id)}
            >
              <Icon size={14} /> {t(`lab.tab.${id}`)}
            </button>
          ))}
        </div>

        {/* Main 3D Stage + Right Interactive Inspector */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 18, alignItems: 'stretch' }}>
          {/* 3D Canvas Container */}
          <div
            className="glass-surface"
            data-testid="lab-canvas-stage"
            style={{
              height: 'clamp(410px, 58vh, 550px)',
              position: 'relative',
              overflow: 'hidden',
              background: 'radial-gradient(circle at 50% 45%, rgba(18, 38, 28, 0.72), rgba(7, 13, 10, 0.96))',
            }}
          >
            <Scene3DBoundary height="100%">
              {activeTab === 'soil' && (
                <RealTerrainSoil3D
                  pastureId={selectedId}
                  lon={activeLon}
                  lat={activeLat}
                  elevationM={activeElev}
                  ndvi={activeNdvi}
                  soilMoisture07={sm0}
                  soilMoisture28={sm28}
                  et0={et0}
                  precipMm={precipMm}
                  grazingStress={grazingStress}
                  onTerrainMeta={handleTerrainMeta}
                />
              )}
              {activeTab === 'rotation' && (
                <RealRotation3D
                  pastureId={selectedId}
                  lon={activeLon}
                  lat={activeLat}
                  elevationM={activeElev}
                  day={simDay}
                  mode={dioramaMode}
                  baseNdvi={activeNdvi}
                  headCount={headCount}
                />
              )}
              {activeTab === 'satellite' && (
                <RealSatelliteLab3D
                  pastureId={selectedId}
                  lon={activeLon}
                  lat={activeLat}
                  elevationM={activeElev}
                  ndvi={activeNdvi}
                  soilMoisture={sm0}
                  explode={explode}
                />
              )}
              {activeTab === 'transhumance' && <RealTranshumance3D monthIndex={monthIndex} />}
            </Scene3DBoundary>

            {/* Crisp native 2D canvas overlay telemetry chips */}
            <div
              style={{
                position: 'absolute',
                top: 12,
                left: 12,
                right: 12,
                display: 'flex',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                pointerEvents: 'none',
              }}
            >
              {activeTab === 'soil' && (
                <>
                  <span className="badge-live" style={{ background: 'rgba(7,13,10,0.9)' }}>
                    {demStats
                      ? `DEM ${demStats.minElevM.toLocaleString()}m – ${demStats.maxElevM.toLocaleString()}m (+${demStats.reliefM}m)`
                      : `ELEV ${activeElev.toLocaleString()}m · CANOPY ${soilHealthPct}%`}
                  </span>
                  <span className="badge-live" style={{ background: 'rgba(7,13,10,0.9)', color: '#7dd3fc', borderColor: 'rgba(56,189,248,0.4)' }}>
                    {demStats?.isLiveTiles ? 'AWS + ESRI LIVE · ' : ''}SM {sm0.toFixed(2)} m³/m³ · ET0 {et0.toFixed(1)} mm/d
                  </span>
                </>
              )}
              {activeTab === 'rotation' && (
                <>
                  <span className="badge-demo" style={{ background: 'rgba(7,13,10,0.9)', color: '#fca5a5', borderColor: 'rgba(248,113,113,0.45)' }}>
                    UNMANAGED: {contAvgPct}% COVER
                  </span>
                  <span className="badge-live" style={{ background: 'rgba(7,13,10,0.9)' }}>
                    AGROPULSE 4-PADDOCK: {rotAvgPct}% COVER
                  </span>
                </>
              )}
              {activeTab === 'satellite' && (
                <>
                  <span className="badge-live" style={{ background: 'rgba(7,13,10,0.9)' }}>
                    NASA LANDSAT 8 · OPTICAL ({activeElev}m) · NDVI {activeNdvi.toFixed(2)}
                  </span>
                  <span className="badge-live" style={{ background: 'rgba(7,13,10,0.9)', color: '#7dd3fc', borderColor: 'rgba(56,189,248,0.4)' }}>
                    SOIL {sm0.toFixed(2)} m³/m³
                  </span>
                </>
              )}
              {activeTab === 'transhumance' && (
                <>
                  <span className="badge-demo" style={{ background: 'rgba(7,13,10,0.9)' }}>
                    {transStop.month}: {transStop.zoneName.split(' ')[0]} ({transStop.elevationM}m)
                  </span>
                  <span className="badge-live" style={{ background: 'rgba(7,13,10,0.9)', color: '#e2e8f0', borderColor: 'rgba(226,232,240,0.4)' }}>
                    SNOWLINE ~{transStop.snowlineM}m
                  </span>
                </>
              )}
            </div>

            <div
              style={{
                position: 'absolute',
                bottom: 10,
                left: 14,
                right: 14,
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.72rem',
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-mono)',
                pointerEvents: 'none',
              }}
            >
              <span>{t('lab.orbitHint')}</span>
              <span>{activeLat.toFixed(2)}°N, {activeLon.toFixed(2)}°E</span>
            </div>
          </div>

          {/* Right Controls & Scientific Telemetry Inspector */}
          <div className="glass-surface" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {activeTab === 'soil' && (
              <div data-testid="lab-panel-soil" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                <div className="section-label">
                  <span>{t('lab.soilTitle')}</span>
                  <span className="badge-live">{soilHealthPct}%</span>
                </div>
                <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  AWS Terrarium DEM · <strong>{horizon?.soil_type ?? 'Chestnut/Calcisol'}</strong> · 45% PUF · {rootDepthCm} cm.
                </p>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 5 }}>
                    <span>{t('lab.harvestPressure')}</span>
                    <strong style={{ fontFamily: 'var(--font-mono)', color: grazingStress > 0.6 ? '#f87171' : '#6ee7b7' }}>
                      {Math.round(grazingStress * 100)}%
                    </strong>
                  </div>
                  <input
                    type="range"
                    className="ag-slider"
                    data-testid="soil-stress-slider"
                    min={0.15}
                    max={0.92}
                    step={0.02}
                    value={grazingStress}
                    onChange={(e) => setGrazingStress(Number(e.target.value))}
                  />
                </div>

                <div>
                  <div className="section-label">
                    <span>{t('lab.weatherScenario')}</span>
                    <CloudRain size={14} color="#38bdf8" />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7 }}>
                    {(['live', 'storm', 'drought'] as const).map((w) => (
                      <button
                        key={w}
                        type="button"
                        data-testid={`soil-weather-${w}`}
                        onClick={() => setWeatherOverride(w)}
                        className={weatherOverride === w ? 'btn-primary' : 'btn-secondary'}
                        style={{ justifyContent: 'center', fontSize: '0.76rem' }}
                      >
                        {w === 'live' ? t('lab.wLive') : w === 'storm' ? t('lab.wStorm') : t('lab.wDrought')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="metric-grid">
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('lab.topsoil')}</div>
                    <div className="metric-chip-val" style={{ color: '#38bdf8' }}>{sm0.toFixed(2)} m³/m³</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('lab.availWater')}</div>
                    <div className="metric-chip-val" style={{ color: '#6ee7b7' }}>{horizon?.available_water_pct ?? moistureGaugePct}%</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('lab.rootDepth')}</div>
                    <div className="metric-chip-val" style={{ color: '#fbbf24' }}>{rootDepthCm} cm</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('lab.et0Loss')}</div>
                    <div className="metric-chip-val">{et0.toFixed(1)} mm/d</div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'rotation' && (
              <div data-testid="lab-panel-rotation" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                <div className="section-label">
                  <span>{t('lab.rotTitle')}</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: '#fbbf24' }}>{simDay} / 120</span>
                </div>

                <div className="segmented" style={{ alignSelf: 'flex-start' }}>
                  {(['split', 'rotational', 'continuous'] as DioramaMode[]).map((m) => (
                    <button key={m} type="button" className={dioramaMode === m ? 'active' : ''} onClick={() => setDioramaMode(m)}>
                      {m === 'split' ? t('lab.split') : m === 'rotational' ? t('lab.rot4') : t('lab.unmanaged')}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    type="button"
                    className="btn-primary"
                    data-testid="btn-rotation-play"
                    onClick={() => setPlayingDay(!playingDay)}
                  >
                    {playingDay ? <Pause size={14} /> : <Play size={14} />} {playingDay ? t('lab.pause') : t('lab.play120')}
                  </button>
                  <input
                    type="range"
                    className="ag-slider"
                    data-testid="rotation-day-slider"
                    min={1}
                    max={120}
                    value={simDay}
                    onChange={(e) => {
                      setPlayingDay(false)
                      setSimDay(Number(e.target.value))
                    }}
                  />
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: 4 }}>
                    <span>{t('lab.herdPressure')}</span>
                    <strong style={{ fontFamily: 'var(--font-mono)', color: '#fbbf24' }}>{headCount} {t('common.head')}</strong>
                  </div>
                  <input
                    type="range"
                    className="ag-slider"
                    min={100}
                    max={1200}
                    step={50}
                    value={headCount}
                    onChange={(e) => setHeadCount(Number(e.target.value))}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                  {rotStatuses.map((p) => (
                    <div
                      key={p.code}
                      className="card-block"
                      style={{
                        padding: '7px 8px',
                        borderColor: p.grazingNow ? '#fbbf24' : 'var(--border-subtle)',
                      }}
                    >
                      <div style={{ fontSize: '0.7rem', color: p.grazingNow ? '#fbbf24' : '#6ee7b7', fontWeight: 700 }}>
                        {p.code} {p.grazingNow ? '· GRAZE' : '· REST'}
                      </div>
                      <div style={{ fontSize: '0.9rem', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                        {Math.round(p.health * 100)}%
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('lab.rot4')}</div>
                    <div className="metric-chip-val" style={{ color: '#34d399' }}>{rotAvgPct}%</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('lab.unmanaged')}</div>
                    <div className="metric-chip-val" style={{ color: '#f87171' }}>{contAvgPct}%</div>
                  </div>
                </div>

                {economics && (
                  <div className="status-banner optimal">
                    <div>
                      <strong>+{formatMoney(economics.rotational_regrowth_dividend_usd)}</strong> · 4-Paddock biomass regrowth dividend.
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'satellite' && (
              <div data-testid="lab-panel-satellite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="section-label">
                  <span>{t('lab.satTitle')}</span>
                  <Layers size={14} color="#6ee7b7" />
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 5 }}>
                    <span>{t('lab.explode')}</span>
                    <strong style={{ fontFamily: 'var(--font-mono)', color: '#6ee7b7' }}>{Math.round(explode * 100)}%</strong>
                  </div>
                  <input
                    type="range"
                    className="ag-slider"
                    data-testid="satellite-explode-slider"
                    min={0}
                    max={1}
                    step={0.05}
                    value={explode}
                    onChange={(e) => setExplode(Number(e.target.value))}
                  />
                </div>

                <div className="card-block" style={{ fontSize: '0.78rem', lineHeight: 1.5, display: 'grid', gap: 6 }}>
                  {LANDSAT_BANDS.map((b) => (
                    <div key={b.band} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 4 }}>
                      <div>
                        <strong style={{ color: '#6ee7b7' }}>{b.band}</strong>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.73rem' }}>{b.role}</div>
                      </div>
                      <span style={{ fontFamily: 'var(--font-mono)', color: '#fbbf24', flexShrink: 0 }}>{b.res}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'transhumance' && (
              <div data-testid="lab-panel-transhumance" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                <div className="section-label">
                  <span>{t('lab.transTitle', { month: monthName(monthIndex) })}</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: '#fbbf24' }}>{transStop.elevationM} m</span>
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setPlayingSeason(!playingSeason)}
                  >
                    {playingSeason ? <Pause size={14} /> : <Play size={14} />} {playingSeason ? t('lab.pauseYear') : t('lab.play12m')}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => { selectPasture(transStop.pastureId, true); navigate('/map') }}
                  >
                    <MapIcon size={14} /> {t('lab.openOnMap', { zone: transStop.zoneName.split(' ')[0] })}
                  </button>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {SEASONAL_TRANSHUMANCE.map((s, idx) => (
                    <button
                      key={s.month}
                      type="button"
                      onClick={() => { setPlayingSeason(false); setMonthIndex(idx) }}
                      className={monthIndex === idx ? 'btn-primary' : 'btn-secondary'}
                      style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                    >
                      {monthName(idx)}
                    </button>
                  ))}
                </div>

                <div className="status-banner optimal">
                  <Compass size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>{transStop.zoneName} ({transStop.band})</strong> — {transStop.advisory} (~{transStop.snowlineM} m)
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {slotErrors.science && (
          <div className="status-banner caution" style={{ justifyContent: 'space-between' }}>
            <span>{slotErrors.science}</span>
            <button type="button" className="btn-secondary" onClick={() => retrySlot('science')}>
              {t('common.retry')}
            </button>
          </div>
        )}

        {/* Full-Width Agronomic, Hydrological & Remote-Sensing Scientific Data Deck */}
        <section
          data-testid="lab-science-deck"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 16 }}
        >
          {/* Card 1: Soil Horizon & Plant-Available Water Gauge */}
          <div className="glass-surface" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="section-label">
              <span>{t('lab.deckSoil')}</span>
              <Droplets size={15} color="#38bdf8" />
            </div>

            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Classification: <strong style={{ color: 'var(--text-primary)' }}>{horizon?.soil_type ?? 'Haplic / Steppe Soil'}</strong> · Dominant Flora: <em style={{ color: '#6ee7b7' }}>{scienceProfile?.dominant_flora ?? selectedDetail?.dominant_flora}</em>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', marginBottom: 4 }}>
                <span>{t('lab.topsoil')}: {sm0.toFixed(2)} m³/m³</span>
                <span style={{ color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>{moistureGaugePct}% PAW</span>
              </div>
              <div style={{ height: 9, borderRadius: 99, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                <div style={{ width: `${moistureGaugePct}%`, height: '100%', background: 'linear-gradient(90deg, #f59e0b, #38bdf8)', transition: 'width 0.35s ease' }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', margin: '8px 0 4px' }}>
                <span>{t('lab.subsoil')}: {sm28.toFixed(2)} m³/m³</span>
                <span style={{ color: '#6ee7b7', fontFamily: 'var(--font-mono)' }}>{subsoilGaugePct}% PAW</span>
              </div>
              <div style={{ height: 9, borderRadius: 99, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                <div style={{ width: `${subsoilGaugePct}%`, height: '100%', background: 'linear-gradient(90deg, #10b981, #0ea5e9)', transition: 'width 0.35s ease' }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 4, fontFamily: 'var(--font-mono)' }}>
                <span>{t('lab.wilting')}: {wilting.toFixed(2)} m³/m³</span>
                <span>{t('lab.fieldCapacity')}: {capacity.toFixed(2)} m³/m³</span>
              </div>
            </div>

            <div className="metric-grid">
              <div className="metric-chip">
                <div className="metric-chip-lbl">{t('lab.organicCarbon')}</div>
                <div className="metric-chip-val" style={{ color: '#6ee7b7' }}>{horizon?.organic_carbon_pct ?? 1.4}%</div>
              </div>
              <div className="metric-chip">
                <div className="metric-chip-lbl">{t('lab.bulkDensity')}</div>
                <div className="metric-chip-val">{horizon?.bulk_density_g_cm3 ?? 1.32} g/cm³</div>
              </div>
              <div className="metric-chip">
                <div className="metric-chip-lbl">{t('lab.erosionRate')}</div>
                <div className="metric-chip-val" style={{ color: '#fbbf24' }}>{horizon?.erosion_tonnes_ha_yr ?? 2.4} t/ha/yr</div>
              </div>
              <div className="metric-chip">
                <div className="metric-chip-lbl">{t('lab.waterBalance')}</div>
                <div className="metric-chip-val" style={{ color: (horizon?.water_balance_mm_day ?? -1) < -2 ? '#f87171' : '#38bdf8' }}>
                  {(horizon?.water_balance_mm_day ?? -1.2).toFixed(2)} mm/d
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Interactive 12-Month Phenology & Biomass Curve */}
          <div className="glass-surface" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="section-label">
              <span>{t('lab.deckPhenology')}</span>
              <Activity size={15} color="#6ee7b7" />
            </div>
            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              {t('lab.deckPhenologySub')}
            </p>

            {monthlySeries.length > 0 && (
              <svg viewBox="0 0 360 148" style={{ width: '100%', height: 150, overflow: 'visible' }}>
                <defs>
                  <linearGradient id="biomassGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity="0.48" />
                    <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {/* Horizontal gridlines */}
                {[0.25, 0.5, 0.75].map((g) => (
                  <line
                    key={g}
                    x1={16}
                    x2={346}
                    y1={16 + (1 - g) * 96}
                    y2={16 + (1 - g) * 96}
                    stroke="rgba(255,255,255,0.08)"
                    strokeDasharray="3 3"
                  />
                ))}
                {/* Area fill */}
                <polygon
                  fill="url(#biomassGrad)"
                  points={[
                    '16,112',
                    ...monthlySeries.map((pt, i) => {
                      const x = 16 + (i / 11) * 330
                      const y = 112 - (pt.biomass_kg_ha / maxBiomass) * 94
                      return `${x.toFixed(1)},${y.toFixed(1)}`
                    }),
                    '346,112',
                  ].join(' ')}
                />
                {/* Curve stroke */}
                <polyline
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="2.5"
                  points={monthlySeries
                    .map((pt, i) => {
                      const x = 16 + (i / 11) * 330
                      const y = 112 - (pt.biomass_kg_ha / maxBiomass) * 94
                      return `${x.toFixed(1)},${y.toFixed(1)}`
                    })
                    .join(' ')}
                />
                {/* Clickable nodes */}
                {monthlySeries.map((pt, i) => {
                  const x = 16 + (i / 11) * 330
                  const y = 112 - (pt.biomass_kg_ha / maxBiomass) * 94
                  const active = i === monthIndex
                  return (
                    <g key={pt.month} style={{ cursor: 'pointer' }} onClick={() => setMonthIndex(i)}>
                      <circle
                        cx={x}
                        cy={y}
                        r={active ? 6.5 : 4}
                        fill={active ? '#fbbf24' : '#34d399'}
                        stroke="#070d0a"
                        strokeWidth={1.6}
                      />
                      <text
                        x={x}
                        y={132}
                        textAnchor="middle"
                        fontSize="9.5"
                        fill={active ? '#fbbf24' : '#9ab0a3'}
                        fontWeight={active ? 700 : 500}
                      >
                        {pt.month.slice(0, 3)}
                      </text>
                      {active && (
                        <text x={x} y={Math.max(12, y - 10)} textAnchor="middle" fontSize="9.5" fill="#fbbf24" fontWeight={700}>
                          {pt.biomass_kg_ha} kg/ha
                        </text>
                      )}
                    </g>
                  )
                })}
              </svg>
            )}
          </div>

          {/* Card 3: Interactive 4-Regime Grazing Intensity Matrix */}
          <div className="glass-surface" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="section-label">
              <span>{t('lab.deckMatrix')}</span>
              <ShieldAlert size={15} color="#fbbf24" />
            </div>
            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              {t('lab.deckMatrixSub')}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {(scienceProfile?.grazing_regimes ?? []).map((reg) => {
                const selected = Math.abs(grazingStress - reg.stress) < 0.08
                return (
                  <button
                    key={reg.id}
                    type="button"
                    onClick={() => {
                      setGrazingStress(reg.stress)
                      if (activeTab !== 'soil') setActiveTab('soil')
                    }}
                    className="card-block"
                    style={{
                      textAlign: 'left',
                      padding: '9px 11px',
                      borderColor: selected ? '#6ee7b7' : 'var(--border-subtle)',
                      background: selected ? 'rgba(16, 185, 129, 0.14)' : 'rgba(11, 18, 14, 0.55)',
                      display: 'grid',
                      gap: 3,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.81rem' }}>
                      <strong style={{ color: reg.stress > 0.65 ? '#fca5a5' : reg.stress > 0.45 ? '#fde68a' : '#6ee7b7' }}>
                        {reg.label}
                      </strong>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                        Canopy {reg.residual_canopy_pct}% · Roots {reg.root_depth_cm}cm · {reg.erosion_mult}× erosion
                      </span>
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      Recovery: {reg.recovery_months} mo — {reg.verdict}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {soilgrids && (
            <div className="glass-surface" data-testid="lab-soilgrids-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="section-label">
                <span>{t('lab.soilgridsTitle')}</span>
                <Layers size={15} color="#fbbf24" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                <div className="metric-chip">
                  <div className="metric-chip-lbl">{t('lab.soilPh')} ({soilgrids.depth_cm})</div>
                  <div className="metric-chip-val" style={{ color: '#6ee7b7' }}>
                    {soilgrids.soil_ph.toFixed(1)} · {soilgrids.alkalinity_status}
                  </div>
                </div>
                <div className="metric-chip">
                  <div className="metric-chip-lbl">{t('lab.soilSoc')}</div>
                  <div className="metric-chip-val" style={{ color: '#fbbf24' }}>
                    {soilgrids.soc_g_kg.toFixed(1)} g/kg ({soilgrids.topsoil_carbon_t_ha.toFixed(1)} tC/ha)
                  </div>
                </div>
                <div className="metric-chip">
                  <div className="metric-chip-lbl">{t('lab.soilNitrogen')}</div>
                  <div className="metric-chip-val" style={{ color: '#38bdf8' }}>
                    {soilgrids.nitrogen_g_kg.toFixed(2)} g/kg
                  </div>
                </div>
                <div className="metric-chip">
                  <div className="metric-chip-lbl">{t('lab.soilTexture')}</div>
                  <div className="metric-chip-val" style={{ color: '#e2e8f0', fontSize: '0.8rem' }}>
                    {soilgrids.texture_class}
                  </div>
                </div>
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                Clay {soilgrids.clay_pct}% · Sand {soilgrids.sand_pct}% · Silt {soilgrids.silt_pct}%
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{soilgrids.source}</div>
            </div>
          )}

          {gbif && (
            <div className="glass-surface" data-testid="lab-gbif-flora-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="section-label">
                <span>{t('lab.gbifTitle')}</span>
                <Sprout size={15} color="#6ee7b7" />
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                {gbif.total_gbif_records.toLocaleString()} {t('lab.gbifRecords')}
              </div>
              {gbif.toxic_watch_alerts.length > 0 && (
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'rgba(245, 158, 11, 0.1)',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    color: '#fbbf24',
                    fontSize: '0.74rem',
                  }}
                >
                  <strong>{t('lab.gbifToxic')}:</strong> {gbif.toxic_watch_alerts[0]}
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {gbif.species.slice(0, 6).map((sp) => (
                  <div
                    key={sp.scientific_name}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '0.76rem',
                      padding: '5px 8px',
                      borderRadius: 8,
                      background: sp.toxic_watch ? 'rgba(245, 158, 11, 0.08)' : 'rgba(255,255,255,0.03)',
                    }}
                  >
                    <span style={{ color: sp.toxic_watch ? '#fbbf24' : 'var(--text-primary)' }}>
                      <em>{sp.scientific_name}</em>{' '}
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>({sp.family})</span>
                    </span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                      ×{sp.occurrences}
                    </span>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{gbif.source}</div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
