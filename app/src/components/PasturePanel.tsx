import { sentinelMethod } from '../lib/sentinelMethod'
import { NdviSparkline } from './NdviSparkline'
import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Compass,
  Download,
  Droplets,
  FileSpreadsheet,
  FileText,
  GitCompare,
  MapPin,
  Mic,
  Navigation,
  RefreshCw,
  Route,
  Satellite,
  Search,
  ShieldAlert,
  Sprout,
  Square,
  ThermometerSun,
  Volume2,
} from 'lucide-react'
import { api, type LivestockType, type MigrationResponse, type SentinelObservation } from '../lib/api'
import { exportNationalPasturesCsv, exportPaddockScheduleCsv } from '../lib/exportCsv'
import { formatWaterStatus } from '../lib/formatLabels'
import { exportPasturePassport } from '../lib/passport'
import { openOfficialAuditPdf } from '../lib/pdfReport'
import { usePrefs } from '../lib/prefs'
import { asset } from '../lib/asset'
import { useApp } from '../lib/store'
import { buildShepherdBriefingText, useVoiceShepherd } from '../lib/voiceBriefing'

export function PasturePanel() {
  const location = useLocation()
  const navigate = useNavigate()
  const { prefs, t, monthName } = usePrefs()
  const {
    index,
    selectedId,
    selectPasture,
    selectedDetail,
    monthIndex,
    role,
    setRole,
    livestockType,
    setLivestockType,
    headCount,
    setHeadCount,
    simulation,
    soilWeather,
    soilLoading,
    slotErrors,
    retrySlot,
    setFieldMode,
  } = useApp()

  const [zoneQuery, setZoneQuery] = useState('')
  const [sentinelObs, setSentinelObs] = useState<SentinelObservation | null>(null)
  const [sentinelLoading, setSentinelLoading] = useState(false)
  const [panelOpen, setPanelOpen] = useState(true)
  const [migration, setMigration] = useState<MigrationResponse | null>(null)
  const [activeMigDest, setActiveMigDest] = useState<string>('')
  const voice = useVoiceShepherd()

  useEffect(() => {
    const onNuraPanel = (ev: Event) => {
      const open = (ev as CustomEvent<{ open?: boolean }>).detail?.open
      if (typeof open === 'boolean') setPanelOpen(open)
    }
    window.addEventListener('nura:map-panel', onNuraPanel)
    return () => window.removeEventListener('nura:map-panel', onNuraPanel)
  }, [])

  useEffect(() => {
    if (!selectedId) return
    let alive = true
    api
      .sentinelPasture(selectedId)
      .then(obs => {
        if (alive) setSentinelObs(obs)
      })
      .catch(() => {
        if (alive) setSentinelObs(null)
      })
    let migTimer = 0
    const autoMigrate = new URLSearchParams(location.search).get('migrate') === '1'
    api
      .migrationRoutes(selectedId, monthIndex, livestockType, headCount, 3)
      .then(res => {
        if (alive) {
          setMigration(res)
          if (autoMigrate && res.routes?.length) {
            const first = res.routes[0]
            setPanelOpen(true)
            setActiveMigDest(first.pasture_id)
            migTimer = window.setTimeout(() => {
              window.dispatchEvent(
                new CustomEvent('agropulse:migration-route', {
                  detail: { origin: res.origin, candidate: first },
                }),
              )
            }, 220)
          } else {
            setActiveMigDest('')
          }
        }
      })
      .catch(() => {
        if (alive) setMigration(null)
      })
    return () => {
      alive = false
      if (migTimer) window.clearTimeout(migTimer)
    }
  }, [selectedId, monthIndex, livestockType, headCount, location.search])

  const isSentinelBusy = sentinelLoading || (Boolean(selectedId) && sentinelObs?.pasture_id !== selectedId)

  const filteredPastures = useMemo(() => {
    const all = index?.pastures ?? []
    const q = zoneQuery.trim().toLowerCase()
    if (!q) return all
    return all.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.province.toLowerCase().includes(q) ||
        p.biome.toLowerCase().includes(q),
    )
  }, [index, zoneQuery])

  if (!index || !selectedDetail) {
    return (
      <aside className="pasture-panel">
        <div className="pasture-panel-scroll">
          {slotErrors.detail ? (
            <div className="status-banner overgrazing_alert" style={{ justifyContent: 'space-between' }}>
              <span>{slotErrors.detail}</span>
              <button type="button" className="btn-secondary" onClick={() => retrySlot('detail')}>
                {t('common.retry')}
              </button>
            </div>
          ) : (
            t('map.loading')
          )}
        </div>
      </aside>
    )
  }

  const d = selectedDetail
  const ndviColor = d.ndvi >= 0.48 ? '#2fb880' : d.ndvi >= 0.25 ? '#d89b3c' : '#d95d4a'
  const activeSummary = index.pastures.find((p) => p.id === selectedId)
  const panoSrc = asset(d.panorama ?? activeSummary?.panorama ?? '/panoramas/zaamin_alpine_360.jpg')
  const activeMonthStr = monthName(monthIndex)

  if (!panelOpen) {
    return (
      <motion.aside
        className="pasture-panel is-collapsed"
        data-testid="pasture-panel"
        initial={{ opacity: 0, x: -16 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px' }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: '0.67rem', color: 'var(--meadow-bright)', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>
              NDVI {d.ndvi.toFixed(2)} · {d.elevation_m.toLocaleString()} m
            </div>
            <div style={{ fontSize: '0.84rem', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {d.name}
            </div>
          </div>
          <button
            type="button"
            className="btn-secondary"
            data-testid="btn-toggle-pasture-panel"
            style={{ padding: '6px 9px', fontSize: '0.73rem', flexShrink: 0 }}
            onClick={() => setPanelOpen(true)}
            aria-label={t('map.expandPanel')}
            title={t('map.expandPanel')}
          >
            <ChevronDown size={14} />
          </button>
        </div>
      </motion.aside>
    )
  }

  return (
    <motion.aside
      className="pasture-panel"
      data-testid="pasture-panel"
      initial={{ opacity: 0, x: -24 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ type: 'spring', stiffness: 250, damping: 26 }}
    >
      <div className="pasture-panel-scroll">
        {/* Role toggle + Collapse button inside map inspector */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <div className="segmented" style={{ padding: 2 }}>
            <button type="button" className={role === 'pastoralist' ? 'active' : ''} onClick={() => setRole('pastoralist')}>
              <Sprout size={12} /> {t('common.pastoralist')}
            </button>
            <button type="button" className={role === 'ministry' ? 'active' : ''} onClick={() => setRole('ministry')}>
              <Building2 size={12} /> {t('common.ministry')}
            </button>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span className={d.dataset_status === 'real' ? 'badge-live' : 'badge-demo'}>
              {d.dataset_status === 'real' ? t('map.official') : t('map.baselineLive')}
            </span>
            <button
              type="button"
              className="btn-secondary"
              data-testid="btn-toggle-pasture-panel"
              style={{ padding: '4px 7px' }}
              onClick={() => setPanelOpen(false)}
              aria-label={t('map.collapsePanel')}
              title={t('map.collapsePanel')}
            >
              <ChevronUp size={13} />
            </button>
          </div>
        </div>

        {(d.panorama_is_representative ||
          d.provenance?.geometry_is_schematic ||
          d.provenance?.paddocks_are_schematic ||
          d.provenance?.ndvi_curve_is_synthesized) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, fontSize: '0.67rem', color: '#fde68a' }}>
            {d.panorama_is_representative && (
              <span className="badge-neutral">{t('prov.representativePano')}</span>
            )}
            {d.provenance?.paddocks_are_schematic && (
              <span className="badge-neutral">{t('prov.schematicPaddocks')}</span>
            )}
            {d.provenance?.ndvi_curve_is_synthesized && (
              <span className="badge-neutral">{t('prov.syntheticCurve')}</span>
            )}
          </div>
        )}

        <div>
          <div style={{ fontSize: '0.73rem', color: 'var(--meadow-bright)', fontWeight: 600 }}>
            <MapPin size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            {d.province} · {t('map.nationalZones', { count: index.pastures.length })}
          </div>
          <h2 className="panel-title-serif" data-testid="active-pasture-title">{d.name}</h2>

          {/* Real 360° Photographic Horizon Preview — click to jump straight into interactive 360° sphere */}
          <button
            type="button"
            className="biome-photo-card"
            onClick={() => {
              setFieldMode('roam')
              navigate('/field')
            }}
            style={{ width: '100%', height: 108, marginTop: 8, padding: 0, textAlign: 'left', display: 'block' }}
          >
            <img src={panoSrc} alt={d.name} className="biome-photo-img" />
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: 'linear-gradient(180deg, rgba(11,13,16,0.08) 20%, rgba(11,13,16,0.84) 100%)',
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                padding: '8px 10px',
              }}
            >
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#f2f0ea', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Camera size={13} color="#5ad4a0" /> {t('map.openReal360')}
              </span>
              <span className="badge-neutral" style={{ background: 'rgba(11,13,16,0.8)', color: '#f2f0ea' }}>
                360°
              </span>
            </div>
          </button>

          {/* Quick Search + 24-Zone Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, background: 'var(--bg-deep)', border: '1px solid var(--border-subtle)', borderRadius: 9, padding: '5px 9px' }}>
            <Search size={13} color="var(--text-muted)" />
            <input
              type="text"
              value={zoneQuery}
              onChange={(e) => setZoneQuery(e.target.value)}
              placeholder={t('map.filterPlaceholder', { count: index.pastures.length })}
              aria-label={t('map.filterPlaceholder', { count: index.pastures.length })}
              style={{ flex: 1, border: 'none', background: 'transparent', outline: 'none', fontSize: '0.76rem' }}
            />
          </div>

          <div style={{ display: 'flex', gap: 6, marginTop: 6, minWidth: 0 }}>
            <select
              aria-label={t('field.selectStation')}
              value={selectedId}
              onChange={e => selectPasture(e.target.value, true)}
              style={{
                flex: 1,
                minWidth: 0,
                width: '100%',
                background: 'var(--bg-deep)',
                border: '1px solid var(--border-strong)',
                borderRadius: 9,
                padding: '7px 10px',
                fontSize: '0.79rem',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {(filteredPastures.length > 0 ? filteredPastures : index.pastures).map(p => (
                <option key={p.id} value={p.id} style={{ background: '#0b0d10' }}>
                  {p.name} ({p.province}) — NDVI {p.ndvi.toFixed(2)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '7px 9px' }}
              onClick={() => navigate('/compare')}
              title={t('map.compareTip')}
            >
              <GitCompare size={14} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 6, marginTop: 8 }}>
            <button
              type="button"
              className="btn-primary"
              style={{ justifyContent: 'center' }}
              onClick={() => {
                setFieldMode('roam')
                navigate('/field')
              }}
            >
              <Compass size={14} /> {t('home.cta360')}
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '8px 9px', fontSize: '0.74rem' }}
              title={t('map.pdfTip')}
              onClick={() => openOfficialAuditPdf(d, simulation, soilWeather, prefs.uzsPerUsd, prefs.lang)}
            >
              <FileText size={13} /> PDF
            </button>
            <button
              type="button"
              className="btn-secondary"
              data-testid="btn-export-csv-map"
              style={{ padding: '8px 9px', fontSize: '0.74rem' }}
              title={t('v10.csvTip')}
              onClick={() =>
                exportNationalPasturesCsv(
                  index.pastures,
                  activeMonthStr,
                  prefs.lang,
                  sentinelObs ? [sentinelObs] : [],
                )
              }
            >
              <FileSpreadsheet size={13} color="#6ee7b7" /> CSV
            </button>
          </div>
        </div>

        <div className="metric-grid">
          <div className="metric-chip" data-testid="map-metric-ndvi">
            <div className="metric-chip-lbl">NDVI ({activeMonthStr})</div>
            <div className="metric-chip-val" style={{ color: ndviColor }}>{d.ndvi.toFixed(2)}</div>
          </div>
          <div className="metric-chip" data-testid="map-metric-elevation">
            <div className="metric-chip-lbl">{t('map.elevation')}</div>
            <div className="metric-chip-val">{d.elevation_m.toLocaleString()} m</div>
          </div>
          <div className="metric-chip" data-testid="map-metric-water">
            <div className="metric-chip-lbl">{t('map.waterDist')}</div>
            <div
              className="metric-chip-val"
              style={{ color: d.nearest_water ? '#38bdf8' : '#f87171' }}
            >
              {d.nearest_water
                ? `${d.nearest_water.distance_km} km`
                : d.water_availability_status === 'only_dry_sources'
                  ? formatWaterStatus('dry', prefs.lang)
                  : 'N/A'}
            </div>
          </div>
        </div>

        <div
          className="card-block"
          data-testid="panel-water-status"
          style={{
            padding: '8px 11px',
            fontSize: '0.73rem',
            lineHeight: 1.45,
            borderColor: d.nearest_water ? 'rgba(56, 189, 248, 0.25)' : 'rgba(248, 113, 113, 0.35)',
          }}
        >
          {d.nearest_water ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                <strong style={{ color: '#bae6fd' }}>{d.nearest_water.name}</strong>
                <span style={{ fontFamily: 'var(--font-mono)', color: '#7dd3fc' }}>
                  {formatWaterStatus(d.nearest_water.seasonality ?? d.nearest_water.status, prefs.lang)}
                </span>
              </div>
              <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                {t('water.geodesicMethod')} · {t('water.observedLabel')}: {d.nearest_water.observed_date ?? '—'}
              </div>
              {d.water_availability_status === 'seasonal_only' && (
                <div style={{ color: '#fcd34d', marginTop: 3 }}>{t('water.seasonalCaution')}</div>
              )}
            </>
          ) : d.nearest_dry_water ? (
            <div style={{ color: '#fca5a5' }}>
              <AlertTriangle size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              {t('water.dryAlert', {
                name: d.nearest_dry_water.name,
                km: d.nearest_dry_water.distance_km,
                status: formatWaterStatus(d.nearest_dry_water.status, prefs.lang),
              })}
            </div>
          ) : (
            <div style={{ color: '#fca5a5' }}>{t('water.noPotable')}</div>
          )}
        </div>

        {/* V10 Voice Shepherd Mode (Collapsible Disclosure) */}
        <details className="map-disclosure">
          <summary>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Volume2 size={13} color="#5ad4a0" /> {t('v10.voiceTitle')}
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.67rem', color: 'var(--text-muted)' }}>
              {voice.rate.toFixed(2)}x
            </span>
          </summary>
          <div className="map-disclosure-body" style={{ borderColor: voice.speaking ? 'rgba(47,184,128,0.45)' : undefined }}>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={voice.cycleRate}
                style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 6,
                  padding: '1px 6px',
                  fontSize: '0.67rem',
                  fontFamily: 'var(--font-mono)',
                  color: '#cbd5e1',
                  cursor: 'pointer',
                }}
              >
                {voice.rate.toFixed(2)}x
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                data-testid="btn-voice-briefing"
                className={voice.speaking ? 'btn-primary' : 'btn-secondary'}
                style={{ flex: 1, justifyContent: 'center', padding: '7px 10px', fontSize: '0.75rem' }}
                onClick={() => {
                  if (voice.speaking) {
                    voice.stop()
                  } else {
                    const script = buildShepherdBriefingText({
                      lang: prefs.lang,
                      pasture: d,
                      simulation,
                      soilWeather,
                      sentinel: sentinelObs,
                      monthLabel: activeMonthStr,
                    })
                    void voice.speak(script, prefs.lang)
                  }
                }}
              >
                {voice.speaking ? <Square size={12} /> : <Volume2 size={13} />}
                {voice.loadingAudio
                  ? t('v10.voiceLoading')
                  : voice.speaking
                    ? t('v10.voiceStop')
                    : t('v10.voicePlay')}
              </button>
              <button
                type="button"
                data-testid="btn-voice-cmd"
                className={voice.listening ? 'btn-primary' : 'btn-secondary'}
                style={{ padding: '7px 10px', fontSize: '0.75rem' }}
                title={t('v10.voiceListening')}
                onClick={() =>
                  voice.listenCommand(prefs.lang, index.pastures, act => {
                    if (act.type === 'select_pasture' && act.pastureId) {
                      selectPasture(act.pastureId, true)
                    } else if (act.type === 'open_360') {
                      setFieldMode('roam')
                      navigate('/field')
                    } else if (act.type === 'play_briefing') {
                      const script = buildShepherdBriefingText({
                        lang: prefs.lang,
                        pasture: d,
                        simulation,
                        soilWeather,
                        sentinel: sentinelObs,
                        monthLabel: activeMonthStr,
                      })
                      void voice.speak(script, prefs.lang)
                    }
                  })
                }
              >
                <Mic size={13} color={voice.listening ? '#0b0d10' : '#fbbf24'} /> {t('v10.voiceCmd')}
              </button>
            </div>
            {(voice.speaking || voice.lastHeard) && (
              <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                {voice.voiceName && (
                  <div style={{ color: '#5ad4a0', fontFamily: 'var(--font-mono)', fontSize: '0.66rem', marginBottom: 2 }}>
                    ● {voice.voiceName}
                  </div>
                )}
                {voice.speaking && voice.lastScript && (
                  <div style={{ maxHeight: 54, overflowY: 'auto' }}>{voice.lastScript}</div>
                )}
                {voice.lastHeard && (
                  <div style={{ color: '#fbbf24', marginTop: 2 }}>{t('v10.voiceHeard', { text: voice.lastHeard })}</div>
                )}
              </div>
            )}
          </div>
        </details>

        {/* V10 Live ESA Sentinel-2 L2A Satellite Strip (Collapsible Disclosure) */}
        <details className="map-disclosure" data-testid="sentinel2-card">
          <summary>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Satellite size={13} color="#38bdf8" /> {t('v10.s2Title')}
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.67rem', color: '#5ad4a0' }}>
              {sentinelObs?.live ? `${sentinelObs.live_ndvi.toFixed(2)}` : 'S2'}
            </span>
          </summary>
          <div className="map-disclosure-body">
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => {
                  setSentinelLoading(true)
                  api
                    .sentinelPasture(selectedId, true)
                    .then(setSentinelObs)
                    .finally(() => setSentinelLoading(false))
                }}
                style={{ background: 'none', border: 'none', color: '#38bdf8', cursor: 'pointer', display: 'inline-flex', padding: 2 }}
                title="Refresh Sentinel-2"
              >
                <RefreshCw size={12} className={isSentinelBusy ? 'spin-icon' : ''} />
              </button>
            </div>
            {sentinelObs && sentinelObs.live && sentinelObs.pasture_id === selectedId ? (
              <div style={{ display: 'grid', gridTemplateColumns: sentinelObs.thumbnail_url ? '64px 1fr' : '1fr', gap: 9, alignItems: 'center' }}>
                {sentinelObs.thumbnail_url && (
                  <a
                    href={sentinelObs.thumbnail_url}
                    target="_blank"
                    rel="noreferrer"
                    style={{ display: 'block', width: 64, height: 64, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border-subtle)' }}
                  >
                    <img
                      src={sentinelObs.thumbnail_url}
                      alt={sentinelObs.scene_id}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </a>
                )}
                <div style={{ fontSize: '0.72rem', lineHeight: 1.45 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ color: 'var(--text-secondary)' }}>{t('v10.s2Pass')}:</span>
                    <strong style={{ fontFamily: 'var(--font-mono)', color: '#e2e8f0' }}>{sentinelObs.acquired_date}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ color: 'var(--text-secondary)' }}>{t(sentinelMethod(sentinelObs))} / {t('v10.s2Cloud')}</span>
                    <strong style={{ fontFamily: 'var(--font-mono)', color: '#5ad4a0' }}>
                      {sentinelObs.live_ndvi.toFixed(2)} · {sentinelObs.cloud_cover_pct}%
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginTop: 2 }}>
                    <span className="badge-neutral" style={{ fontSize: '0.64rem', padding: '1px 6px' }}>
                      {t(`v10.s2Surface.${sentinelObs.surface_status}`)}
                    </span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.65rem', color: '#94a3b8' }}>
                      {sentinelObs.grid_code || sentinelObs.platform}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                {isSentinelBusy ? t('v10.s2Syncing') : t('map.loadingHydro')}
              </div>
            )}
          </div>
        </details>

        {role === 'pastoralist' ? (
          <>
            <div className="card-block">
              <div className="section-label">
                <span>{t('map.carryingSim')}</span>
                <span style={{ fontFamily: 'var(--font-mono)', color: '#6ee7b7' }}>
                  {simulation ? t('map.seasonDays', { days: simulation.total_sustainable_days }) : '—'}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 10 }}>
                {(['sheep_goat', 'cattle', 'horse'] as LivestockType[]).map(lt => (
                  <button
                    key={lt}
                    type="button"
                    onClick={() => setLivestockType(lt)}
                    style={{
                      border: '1px solid',
                      borderColor: livestockType === lt ? '#34d399' : 'rgba(255,255,255,0.1)',
                      background: livestockType === lt ? 'rgba(52, 211, 153, 0.2)' : 'var(--bg-deep)',
                      color: livestockType === lt ? '#ecfdf5' : '#a7beb0',
                      borderRadius: 9,
                      padding: '6px 4px',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {lt === 'sheep_goat' ? t('common.sheepGoat') : lt === 'cattle' ? t('common.cattle') : t('common.horses')}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: 4 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('map.herdSize')}</span>
                <strong style={{ fontFamily: 'var(--font-mono)', color: '#fbbf24' }}>{headCount.toLocaleString()} {t('common.head')}</strong>
              </div>
              <input
                type="range"
                className="ag-slider"
                min={50}
                max={2500}
                step={25}
                value={headCount}
                onChange={e => setHeadCount(Number(e.target.value))}
              />

              {slotErrors.simulation && (
                <div className="status-banner overgrazing_alert" style={{ marginTop: 10, justifyContent: 'space-between' }}>
                  <span>{slotErrors.simulation}</span>
                  <button type="button" className="btn-secondary" onClick={() => retrySlot('simulation')}>
                    {t('common.retry')}
                  </button>
                </div>
              )}

              {simulation && (
                <div className={`status-banner ${simulation.risk_level}`} style={{ marginTop: 10 }}>
                  {simulation.risk_level === 'optimal' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                  <div>
                    {t(
                      simulation.risk_level === 'optimal'
                        ? 'map.simOptimal'
                        : simulation.risk_level === 'caution'
                          ? 'map.simCaution'
                          : 'map.simAlert',
                      {
                        days: simulation.total_sustainable_days,
                        heads: simulation.head_count.toLocaleString(),
                        livestock:
                          livestockType === 'sheep_goat'
                            ? t('common.sheepGoat')
                            : livestockType === 'cattle'
                              ? t('common.cattle')
                              : t('common.horses'),
                        pct:
                          Math.round(
                            Math.min(
                              100,
                              ((simulation.daily_forage_demand_kg * 120) / Math.max(1, simulation.usable_forage_kg)) * 100,
                            ) * 10,
                          ) / 10,
                        paddocks: simulation.rotation_schedule.length,
                        move: simulation.first_paddock_move_days,
                        maxHead: simulation.max_recommended_heads_30d.toLocaleString(),
                      },
                    )}
                    {simulation.total_usable_exact_hours !== undefined && simulation.total_sustainable_days < 3 && (
                      <div style={{ marginTop: 4, fontSize: '0.72rem', fontFamily: 'var(--font-mono)', opacity: 0.92 }}>
                        {t('sim.exactHours', { hours: simulation.total_usable_exact_hours })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {migration && migration.routes.length > 0 && (
              <div className="card-block" data-testid="migration-router-card">
                <div className="section-label">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Route size={13} color="#34d399" /> {t('mig.title')}
                  </span>
                  <span style={{ fontSize: '0.67rem', fontFamily: 'var(--font-mono)', color: '#6ee7b7' }}>
                    {t('mig.fromOrigin', { name: d.name.split(' ')[0] })}
                  </span>
                </div>
                {(migration.origin.water_availability_status !== 'available' || (simulation?.total_sustainable_days ?? 99) < 30) && (
                  <div style={{ fontSize: '0.71rem', color: '#fde68a', marginBottom: 6 }}>
                    {t('mig.noWaterOrigin')}
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {migration.routes.slice(0, 2).map((cand) => {
                    const isSel = activeMigDest === cand.pasture_id
                    return (
                      <button
                        key={cand.pasture_id}
                        type="button"
                        data-testid={cand.rank === 1 ? 'btn-draw-migration' : undefined}
                        onClick={() => {
                          setActiveMigDest(cand.pasture_id)
                          window.dispatchEvent(
                            new CustomEvent('agropulse:migration-route', {
                              detail: {
                                origin: migration.origin,
                                candidate: cand,
                              },
                            }),
                          )
                        }}
                        style={{
                          textAlign: 'left',
                          padding: '7px 9px',
                          borderRadius: 9,
                          border: '1px solid',
                          borderColor: isSel ? '#34d399' : 'rgba(52,211,153,0.22)',
                          background: isSel ? 'rgba(16,185,129,0.2)' : 'var(--bg-deep)',
                          color: 'var(--text-primary)',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', fontWeight: 700 }}>
                          <span>#{cand.rank} → {cand.pasture_name}</span>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: '#6ee7b7' }}>
                            {t('mig.feedDays', { days: cand.dest_sustainable_days })}
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.69rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                          <span>{t('mig.walkDays', { km: cand.distance_km, days: cand.travel_days })}</span>
                          <span>💧 {cand.water_name.split(' ').slice(0, 2).join(' ')}</span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {simulation && (
              <details className="map-disclosure">
                <summary>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Navigation size={13} color="#fbbf24" /> {t('map.rotationalSeq')}
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.67rem', color: '#fbbf24' }}>
                    {simulation.rotation_schedule.length}
                  </span>
                </summary>
                <div className="map-disclosure-body">
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      onClick={() => exportPaddockScheduleCsv(d, simulation, prefs.lang)}
                      style={{
                        background: 'rgba(52,211,153,0.1)',
                        border: '1px solid rgba(52,211,153,0.28)',
                        color: '#6ee7b7',
                        borderRadius: 6,
                        padding: '2px 7px',
                        fontSize: '0.67rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <FileSpreadsheet size={11} /> {t('v10.csvSchedule')}
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {simulation.rotation_schedule.length === 0 ? (
                      <div style={{ fontSize: '0.76rem', color: '#fca5a5', padding: '6px 8px', background: 'var(--bg-deep)', borderRadius: 8 }}>
                        {t('sim.zeroDayNote', { hours: simulation.total_usable_exact_hours ?? 0 })}
                      </div>
                    ) : (
                      simulation.rotation_schedule.map(step => (
                        <div
                          key={step.paddock_id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            background: 'var(--bg-deep)',
                            padding: '7px 10px',
                            borderRadius: 9,
                            fontSize: '0.75rem',
                          }}
                        >
                          <span><strong>#{step.step} {step.name}</strong> ({step.area_ha} {t('common.ha')})</span>
                          <span style={{ fontFamily: 'var(--font-mono)', color: '#fbbf24' }}>{step.day_window}</span>
                        </div>
                      ))
                    )}
                    {(simulation.excluded_paddocks?.length ?? 0) > 0 && (
                      <div style={{ fontSize: '0.71rem', color: '#fca5a5', marginTop: 2 }}>
                        <strong>{t('sim.excludedTitle')}:</strong>{' '}
                        {simulation.excluded_paddocks!.map(ex => `${ex.name} (0d / ${ex.exact_hours}h)`).join(', ')}
                      </div>
                    )}
                  </div>
                </div>
              </details>
            )}

            <details className="map-disclosure">
              <summary>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Droplets size={13} color="#38bdf8" /> {t('map.liveSoilWeather')}
                </span>
                <span className="badge-live" style={{ fontSize: '0.6rem', padding: '1px 6px' }}>OPEN-METEO</span>
              </summary>
              <div className="map-disclosure-body">
                {soilLoading ? (
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>{t('map.loadingHydro')}</div>
                ) : slotErrors.soil ? (
                  <div className="status-banner caution" style={{ justifyContent: 'space-between' }}>
                    <span>{slotErrors.soil}</span>
                    <button type="button" className="btn-secondary" onClick={() => retrySlot('soil')}>
                      {t('common.retry')}
                    </button>
                  </div>
                ) : soilWeather?.ok ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
                    <span><Droplets size={12} color="#38bdf8" /> {soilWeather.soil_moisture_0_7cm_m3} m³/m³</span>
                    <span><ThermometerSun size={12} color="#fbbf24" /> ET0 {soilWeather.mean_et0_mm_day} mm/d</span>
                    <span><CloudRain size={12} color="#6ee7b7" /> {soilWeather.forecast_precip_5d_mm} mm</span>
                  </div>
                ) : (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.76rem', color: '#fca5a5' }}>
                    <span>{t('map.telemetryUnavail')}</span>
                    <button type="button" className="btn-secondary" onClick={() => retrySlot('soil')}>
                      {t('common.retry')}
                    </button>
                  </div>
                )}
              </div>
            </details>
          </>
        ) : (
          <>
            <div className="card-block">
              <div className="section-label">
                <span>{t('map.ministryLedger')}</span>
                <ShieldAlert size={14} color="#fbbf24" />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: 4 }}>
                <span>{t('map.degradationPressure')}</span>
                <strong style={{ fontFamily: 'var(--font-mono)' }}>{d.degradation_pressure}/100</strong>
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                <div><strong>{t('map.biome')}:</strong> {d.biome}</div>
                <div><strong>{t('map.flora')}:</strong> {d.dominant_flora}</div>
                <div><strong>{t('map.usableForage')}:</strong> {d.usable_forage_kg.toLocaleString()} kg DM</div>
              </div>
            </div>

            <div className="card-block">
              <div className="section-label">
                <span>{t('map.overgrazingAudit')}</span>
                <span>{t('map.zonesCount', { count: index.pastures.length })}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 148, overflowY: 'auto' }}>
                {[...index.pastures]
                  .sort((a, b) => b.degradation_pressure - a.degradation_pressure)
                  .slice(0, 6)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => selectPasture(p.id, true)}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '6px 8px',
                        borderRadius: 8,
                        border: '1px solid',
                        borderColor: p.id === selectedId ? '#34d399' : 'rgba(255,255,255,0.06)',
                        background: p.id === selectedId ? 'rgba(16,185,129,0.16)' : 'var(--bg-deep)',
                        color: 'var(--text-primary)',
                        fontSize: '0.73rem',
                        cursor: 'pointer',
                      }}
                    >
                      <span>{p.name.split(' ')[0]} · {p.province.split(' ')[0]}</span>
                      <span style={{ fontFamily: 'var(--font-mono)', color: p.degradation_pressure > 60 ? '#f87171' : '#fbbf24' }}>
                        {t('map.riskScore', { val: p.degradation_pressure })}
                      </span>
                    </button>
                  ))}
              </div>
            </div>

            <div className="card-block">
              <div className="section-label">
                <span>{t('map.seasonalPulse')}</span>
                <span>{activeMonthStr}</span>
              </div>
              <NdviSparkline values={d.ndvi_by_month} activeMonth={monthIndex} />
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn-primary"
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => exportPasturePassport('html', d, simulation, soilWeather)}
              >
                <Download size={14} /> {t('map.htmlPassport')}
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => exportPasturePassport('md', d, simulation, soilWeather)}
              >
                <Download size={14} /> MD
              </button>
            </div>
          </>
        )}
      </div>
    </motion.aside>
  )
}
