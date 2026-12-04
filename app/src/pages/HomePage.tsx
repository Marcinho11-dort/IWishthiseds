import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bell,
  Bot,
  Box,
  Calculator,
  CalendarClock,
  Camera,
  Coins,
  Compass,
  FileText,
  Search,
  Flame,
  History,
  NotebookPen,
  ArrowUpRight,
  ArrowRightLeft,
  Radio,
  ScanLine,
  Smartphone,
  Umbrella,
  Wind,
} from 'lucide-react'
import { AtlasCover } from '../components/AtlasCover'
import './atlas.css'
import { AnimatedNumber } from '../components/KineticUI'
import { openOfficialAuditPdf } from '../lib/pdfReport'
import { usePrefs } from '../lib/prefs'
import { useApp } from '../lib/store'
import { asset } from '../lib/asset'

const EarthSatelliteHero3D = lazy(() =>
  import('../components/three/EarthSatelliteHero3D').then((m) => ({ default: m.EarthSatelliteHero3D })),
)

type BiomeFilter = 'all' | 'alpine' | 'steppe' | 'desert' | 'oasis'

const FEATURED_STATIONS = ['zaamin_alpine', 'nuratau_piedmont', 'boysun_mountains', 'aidar_arnasay', 'central_kyzylkum', 'ustyurt_muynak']

const MODULES = [
  { key: 'vision', icon: ScanLine, color: '#2fb880', to: '/vision', testId: 'bento-vision' },
  { key: 'vf', icon: Radio, color: '#4b9ce2', to: '/hub?tab=vf', testId: 'bento-vf' },
  { key: 'fire', icon: Flame, color: '#d95d4a', to: '/hub?tab=fire', testId: 'bento-fire' },
  { key: 'timemachine', icon: History, color: '#2fb880', to: '/hub?tab=timemachine', testId: 'bento-timemachine' },
  { key: 'offline', icon: Smartphone, color: '#d89b3c', to: '/hub?tab=offline', testId: 'bento-offline' },
  { key: 'roi', icon: Calculator, color: '#4b9ce2', to: '/hub?tab=roi', testId: 'bento-roi' },
  { key: 'carbon', icon: Coins, color: '#d89b3c', to: '/hub?tab=carbon', testId: 'bento-carbon' },
  { key: 'insurance', icon: Umbrella, color: '#4b9ce2', to: '/hub?tab=insurance', testId: 'bento-insurance' },
  { key: 'dust', icon: Wind, color: '#d95d4a', to: '/hub?tab=dust', testId: 'bento-dust' },
  { key: 'alerts', icon: Bell, color: '#2fb880', to: '/hub?tab=alerts', testId: 'bento-alerts' },
]

function classifyBiome(biome: string, elev: number): BiomeFilter {
  const b = biome.toLowerCase()
  if (elev >= 1400 || b.includes('alpine') || b.includes('montane') || b.includes('highland') || b.includes('juniper')) return 'alpine'
  if (b.includes('desert') || b.includes('salt') || b.includes('karakul') || b.includes('sand')) return 'desert'
  if (b.includes('lake') || b.includes('lacustrine') || b.includes('oasis') || b.includes('floodplain') || b.includes('riparian') || b.includes('alluvial')) return 'oasis'
  return 'steppe'
}

export function HomePage({ coverReady }: { coverReady: boolean }) {
  const navigate = useNavigate()
  const { index, geo, selectedId, setCompareTargetId, selectedDetail, simulation, soilWeather, selectPasture, setFieldMode, monthIndex } = useApp()
  const { prefs, t, monthName } = usePrefs()
  const [biomeFilter, setBiomeFilter] = useState<BiomeFilter>('all')

  const [query, setQuery] = useState('')
  const hero3dRef = useRef<HTMLDivElement>(null)
  const [hero3dVisible, setHero3dVisible] = useState(false)
  useEffect(() => {
    const el = hero3dRef.current
    if (!el || hero3dVisible) return
    if (typeof IntersectionObserver === 'undefined') {
      setHero3dVisible(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setHero3dVisible(true)
          io.disconnect()
        }
      },
      { rootMargin: '0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hero3dVisible])
  const pastures = useMemo(() => index?.pastures ?? [], [index])
  const active = pastures.find(p => p.id === selectedId)
  const totalHa = Math.round(pastures.reduce((s, p) => s + p.area_ha, 0))
  const avgNdvi = pastures.length ? pastures.reduce((s, p) => s + p.ndvi, 0) / pastures.length : 0

  const gallery = useMemo(() => {
    const featured = FEATURED_STATIONS.flatMap(id => pastures.filter(p => p.id === id))
    const images = new Set<string>()
    return [...featured, ...pastures].filter(p => {
      if (!p.panorama || images.has(p.panorama)) return false
      images.add(p.panorama)
      return true
    }).slice(0, 6)
  }, [pastures])

  const filteredZones = useMemo(() => {
    const sorted = [...pastures].sort((a, b) => b.ndvi - a.ndvi)
    const term = query.trim().toLocaleLowerCase()
    return sorted.filter(p =>
      (biomeFilter === 'all' || classifyBiome(p.biome, p.elevation_m) === biomeFilter) &&
      `${p.name} ${p.province}`.toLocaleLowerCase().includes(term)
    )
  }, [pastures, biomeFilter, query])

  const openZone360 = (id: string) => {
    selectPasture(id, false)
    setFieldMode('roam')
    navigate('/field')
  }

  return (
    <div className="atlas-home" data-testid="home-page">
      <AtlasCover ready={coverReady} />
      <div className="page-container atlas-content">
        {/* Asymmetric Hero Split: Left Precision Ledger | Right Orbital Landsat 8 Twin */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 18, alignItems: 'stretch' }}>
          <div
            className="spotlight-card"
            data-testid="home-kpi-ledger"
            style={{
              padding: 24,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 22,
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {t('home.balance')}
                </span>
                <span className="badge-neutral">
                  {t('home.cycle')}: {monthName(monthIndex)}
                </span>
              </div>

              {/* Raw hairline-divided editorial ledger (no rounded neon box spam) */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  borderTop: '1px solid var(--border-subtle)',
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ padding: '16px 14px 16px 0', borderRight: '1px solid var(--border-subtle)', borderBottom: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t('home.monitored')}</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.48rem', fontWeight: 600, marginTop: 4 }}>
                    {pastures.length ? <AnimatedNumber value={totalHa} suffix={` ${t('common.ha')}`} /> : '—'}
                  </div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                    {geo && t('home.monitoredSub', { count: pastures.length, paddocks: geo.paddocks.features.length, waters: geo.waters.features.length })}
                  </div>
                </div>

                <div style={{ padding: '16px 0 16px 16px', borderBottom: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t('home.ndvi')}</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.48rem', fontWeight: 600, color: 'var(--meadow-bright)', marginTop: 4 }}>
                    {pastures.length ? <AnimatedNumber value={avgNdvi} decimals={2} /> : '—'}
                  </div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                    {t('home.ndviSub')}
                  </div>
                </div>

                <div style={{ padding: '16px 14px 16px 0', borderRight: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t('home.moisture')}</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.36rem', fontWeight: 600, color: 'var(--river)', marginTop: 4 }}>
                    {soilWeather?.pasture_id === selectedId && soilWeather.soil_moisture_0_7cm_m3 !== undefined && soilWeather?.soil_moisture_0_7cm_m3 !== null
                      ? `${soilWeather.soil_moisture_0_7cm_m3.toFixed(2)} m³/m³`
                      : '—'}
                  </div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                    {t('home.moistureSub')}
                  </div>
                </div>

                <div style={{ padding: '16px 0 16px 16px' }}>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t('home.bot')}</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.16rem', fontWeight: 600, color: 'var(--wheat)', marginTop: 6 }}>
                    @chopon_alertbot
                  </div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                    {t('home.botSub')}
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div
                data-testid="home-pastoralist-questions"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: 6,
                }}
              >
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: '0.73rem', justifyContent: 'space-between', padding: '7px 10px', textAlign: 'left' }}
                  onClick={() => navigate('/conditions')}
                >
                  <span>1. {t('home.q1')}</span>
                  <ArrowUpRight size={13} />
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: '0.73rem', justifyContent: 'space-between', padding: '7px 10px', textAlign: 'left' }}
                  onClick={() => navigate('/map')}
                >
                  <span>2. {t('home.q2')}</span>
                  <ArrowUpRight size={13} />
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: '0.73rem', justifyContent: 'space-between', padding: '7px 10px', textAlign: 'left' }}
                  onClick={() => navigate('/planner')}
                >
                  <span>3. {t('home.q3')}</span>
                  <ArrowUpRight size={13} />
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button type="button" className="btn-secondary" onClick={() => navigate('/conditions')} data-testid="cta-open-conditions">
                  <NotebookPen size={15} /> {t('conditions.title')}
                </button>
                <button type="button" className="btn-secondary" onClick={() => navigate('/planner')} data-testid="cta-open-planner">
                  <CalendarClock size={15} /> {t('nav.planner')}
                </button>
                {selectedDetail?.pasture_id === selectedId && <button type="button" className="btn-secondary" data-testid="cta-official-pdf"
                  onClick={() => openOfficialAuditPdf(selectedDetail, simulation, soilWeather, prefs.uzsPerUsd, prefs.lang)}>
                  <FileText size={15} /> {t('home.ctaPdf')}
                </button>}
                <button type="button" className="btn-primary" onClick={() => navigate('/vision')} data-testid="cta-open-vision">
                  <ScanLine size={15} /> {t('home.inspectPhoto')}
                </button>
                <button type="button" className="btn-secondary" onClick={() => navigate('/hub?tab=fire')} data-testid="cta-open-hub">
                  <Radio size={15} /> {t('home.vfClimate')}
                </button>
                <button type="button" className="btn-secondary" onClick={() => navigate('/lab')} data-testid="cta-open-lab">
                  <Box size={15} /> {t('home.openLab')}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  data-testid="cta-open-nura"
                  onClick={() => window.dispatchEvent(new CustomEvent('agropulse:start-tour'))}
                >
                  <Bot size={15} /> {t('nav.tour')}
                </button>
              </div>
            </div>
          </div>

          <div
            ref={hero3dRef}
            className="spotlight-card"
            data-testid="hero-satellite-3d"
            style={{ minHeight: 356, position: 'relative', background: '#090b0f' }}
          >
            {hero3dVisible ? (
              <Suspense fallback={null}>
                <EarthSatelliteHero3D />
              </Suspense>
            ) : (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'radial-gradient(circle at 50% 45%, rgba(47,184,128,0.16), rgba(9,11,15,0.96) 70%)',
                }}
              />
            )}
            <div
              style={{
                position: 'absolute',
                top: 14,
                left: 14,
                right: 14,
                display: 'flex',
                justifyContent: 'space-between',
                pointerEvents: 'none',
              }}
            >
              <span className="badge-neutral" style={{ background: 'rgba(11,13,17,0.85)' }}>
                41.38°N, 64.58°E
              </span>
              <span className="badge-neutral" style={{ background: 'rgba(11,13,17,0.85)' }}>
                Landsat 8 OLI/TIRS
              </span>
            </div>
            <div
              style={{
                position: 'absolute',
                bottom: 14,
                left: 14,
                right: 14,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                pointerEvents: 'none',
              }}
            >
              <span className="badge-live" style={{ background: 'rgba(11,13,17,0.88)' }}>
                {t('home.activeStation')}: {active?.name ?? '—'}
              </span>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '6px 11px', fontSize: '0.75rem', background: 'rgba(11,13,17,0.9)', pointerEvents: 'auto' }}
                onClick={() => navigate('/lab?scene=satellite')}
              >
                {t('home.openSpectral')}
              </button>
            </div>
          </div>
        </div>

        {/* Section 2: Real 360° Uzbekistan Biome Panorama Strip (Click to enter live 360° Photo Sphere) */}
        {gallery.length > 0 && <section className="atlas-gallery" data-testid="biome-photo-strip">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 className="serif-h2">{t('home.panosTitle')}</h2>
              <p style={{ margin: '5px 0 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                {t('home.panosSub')}
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setFieldMode('challenge')
                navigate('/field')
              }}
            >
              <Compass size={14} /> {t('home.geoguessr')}
            </button>
          </div>

          <div className="atlas-frames">
            {gallery.map(item => (
              <button key={item.id} type="button" className="atlas-frame" data-testid={`photo-biome-${item.id}`}
                onClick={() => openZone360(item.id)}>
                <img src={asset(item.panorama)} alt="" loading="lazy" />
                <span className="atlas-frame-tag"><Compass size={14} /> 360°</span>
                <span className="atlas-frame-label"><small>{item.province}</small><strong>{item.name}</strong></span>
                <ArrowUpRight className="atlas-frame-arrow" size={20} />
              </button>
            ))}
          </div>
        </section>}

        {/* Section 3: Unified Hairline Architectural Workspace Grid */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="home-modules-grid">
          <h2 className="serif-h2">{t('home.modulesTitle')}</h2>

          <div className="atlas-tools">
            {MODULES.map(item => {
              const Icon = item.icon
              return <button key={item.key} type="button" data-testid={item.testId} onClick={() => navigate(item.to)}>
                <Icon size={23} strokeWidth={1.4} color={item.color} />
                <span><strong>{t(`home.mod.${item.key}.title`)}</strong><small>{t(`home.mod.${item.key}.desc`)}</small></span>
                <ArrowUpRight size={17} />
              </button>
            })}
          </div>
        </section>

        {/* Section 4: Interactive 24-Zone National Station Directory */}
        <section
          className="spotlight-card"
          style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}
          data-testid="national-24-directory"
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2 className="serif-h2" style={{ fontSize: '1.45rem' }}>
                {t('home.allStations', { count: pastures.length, month: monthName(monthIndex) })}
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                {active ? t('atlas.compareHint', { name: active.name }) : t('home.allStationsSub')}
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div className="atlas-filter" role="search"><Search size={16} aria-hidden="true" />
                <input type="search" value={query} onChange={e => setQuery(e.target.value)}
                  aria-label={t('atlas.search')} placeholder={t('atlas.search')} />
              </div>
              <div className="segmented">
                {(
                  [
                    ['all', t('home.filterAll', { count: pastures.length })],
                    ['alpine', t('home.filterAlpine')],
                    ['steppe', t('home.filterSteppe')],
                    ['desert', t('home.filterDesert')],
                    ['oasis', t('home.filterOasis')],
                  ] as [BiomeFilter, string][]
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    className={biomeFilter === k ? 'active' : ''}
                    aria-pressed={biomeFilter === k}
                    onClick={() => setBiomeFilter(k)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <button type="button" className="btn-secondary" onClick={() => navigate('/hub?tab=data')} style={{ fontSize: '0.78rem' }}>
                {t('home.importBtn')}
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(215px, 1fr))', gap: 10 }}>
            {!filteredZones.length && <span role="status">{t('atlas.noMatches')}</span>}
            {filteredZones.map((p) => {
              const ndviCol = p.ndvi >= 0.48 ? '#2fb880' : p.ndvi >= 0.28 ? '#d89b3c' : '#d95d4a'
              return (
                <div
                  key={p.id}
                  className="card-block"
                  style={{
                    padding: '11px 13px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      selectPasture(p.id, true)
                      navigate('/map')
                    }}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ fontSize: '0.84rem', color: 'var(--text-primary)', lineHeight: 1.2 }}>
                        {p.name}
                      </strong>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', fontWeight: 600, color: ndviCol, flexShrink: 0 }}>
                        {p.ndvi.toFixed(2)}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {p.province} · {p.elevation_m.toLocaleString()}m
                    </div>
                    <div style={{ height: 3, borderRadius: 99, background: 'rgba(242,240,234,0.08)', overflow: 'hidden', marginTop: 3 }}>
                      <div style={{ width: `${Math.min(100, Math.round(p.ndvi * 130))}%`, height: '100%', background: ndviCol }} />
                    </div>
                  </button>

                  <div className="atlas-directory-actions">
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                      {Math.round(p.area_ha).toLocaleString()} {t('common.ha')}
                    </span>
                    {active && active.id !== p.id && <button type="button" className="btn-secondary"
                      data-testid={`compare-with-${p.id}`}
                      aria-label={t('atlas.comparePair', { a: active.name, b: p.name })}
                      onClick={() => { setCompareTargetId(p.id); navigate('/compare') }}>
                      <ArrowRightLeft size={12} /> {t('atlas.compare')}
                    </button>}
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '3px 8px', fontSize: '0.7rem', borderRadius: 6 }}
                      onClick={() => openZone360(p.id)}
                    >
                      <Camera size={11} /> {t('home.view360')}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </div>
  )
}
