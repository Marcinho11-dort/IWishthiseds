import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  Bell,
  Calculator,
  CheckCircle2,
  Coins,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  Flame,
  History,
  Leaf,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Sprout,
  ThermometerSun,
  Umbrella,
  Upload,
  Volume2,
  Wind,
} from 'lucide-react'
import {
  LivestockRoiPanel,
  OfflineUssdSimulatorPanel,
  SatelliteTimeMachinePanel,
  WildfireRadarPanel,
} from '../components/HubV8Panels'
import { CinematicPageIntro, SpotlightCard } from '../components/KineticUI'
import { VirtualFenceCanvas } from '../components/VirtualFenceCanvas'
import {
  API,
  api,
  type CarbonResult,
  type DustRestorationResult,
  type IngestPreviewResult,
  type InsuranceResult,
  type LivestockType,
  type RationResult,
  type TelegramStatusResult,
  type ThiGddResult,
} from '../lib/api'
import { formatSourceKind } from '../lib/formatLabels'
import { usePrefs } from '../lib/prefs'
import { useApp } from '../lib/store'

type HubTab = 'vf' | 'fire' | 'timemachine' | 'offline' | 'roi' | 'carbon' | 'insurance' | 'nutrition' | 'dust' | 'alerts' | 'data'

const HUB_TABS: { id: HubTab; icon: typeof Leaf }[] = [
  { id: 'vf', icon: Radio },
  { id: 'fire', icon: Flame },
  { id: 'timemachine', icon: History },
  { id: 'offline', icon: Smartphone },
  { id: 'roi', icon: Calculator },
  { id: 'carbon', icon: Coins },
  { id: 'insurance', icon: Umbrella },
  { id: 'nutrition', icon: Sprout },
  { id: 'dust', icon: Wind },
  { id: 'alerts', icon: Bell },
  { id: 'data', icon: Database },
]

const CORE_HUB_IDS = new Set<HubTab>(['vf', 'offline', 'carbon', 'insurance', 'nutrition', 'dust', 'alerts', 'timemachine'])

function localizeWindow(raw: string, t: (k: string) => string): string {
  if (raw.startsWith('Full daylight')) return t('hub.win.full')
  const range = raw.split(' (')[0]
  if (raw.startsWith('04:30')) return `${range} ${t('hub.win.night')}`
  if (raw.startsWith('05:30')) return `${range} ${t('hub.win.rest')}`
  return raw
}

export function InnovationHubPage() {
  const { prefs, t, monthName, formatMoney } = usePrefs()
  const [searchParams, setSearchParams] = useSearchParams()
  const {
    index,
    selectedId,
    selectPasture,
    selectedDetail,
    monthIndex,
    setMonthIndex,
    livestockType,
    setLivestockType,
    headCount,
    setHeadCount,
    simulation,
    soilWeather,
    refreshAll,
  } = useApp()

  const rawTab = searchParams.get('tab') as HubTab | null
  const activeTab: HubTab = rawTab && HUB_TABS.some((t) => t.id === rawTab) ? rawTab : 'vf'
  const setActiveTab = (t: HubTab) => setSearchParams({ tab: t }, { replace: true })

  // 0. Virtual Fencing + Live THI & GDD State
  const [thiData, setThiData] = useState<ThiGddResult | null>(null)

  // 1. Carbon Credits State
  const [carbonAreaHa, setCarbonAreaHa] = useState(2500)
  const [carbonYears, setCarbonYears] = useState(10)
  const [carbonPrice, setCarbonPrice] = useState(26)
  const [carbonMgmt, setCarbonMgmt] = useState<'rotational_4paddock' | 'regenerative_holistic' | 'saxaul_silvopasture'>('saxaul_silvopasture')
  const [carbonData, setCarbonData] = useState<CarbonResult | null>(null)

  // 2. IBLI Drought Insurance State
  const [strikeDrop, setStrikeDrop] = useState(22)
  const [droughtShock, setDroughtShock] = useState(0)
  const [insuranceData, setInsuranceData] = useState<InsuranceResult | null>(null)

  // 3. Herd Ration & Methane State
  const [ewes, setEwes] = useState(240)
  const [lambs, setLambs] = useState(130)
  const [cattle, setCattle] = useState(25)
  const [rationData, setRationData] = useState<RationResult | null>(null)

  // 4. Dust Shield & Restoration State
  const [degradedHa, setDegradedHa] = useState(200)
  const [dustData, setDustData] = useState<DustRestorationResult | null>(null)

  // 5. Telegram Shepherd Alert Studio State
  const [tgStatus, setTgStatus] = useState<TelegramStatusResult | null>(null)
  const [chatId, setChatId] = useState('')
  const [includeVoice, setIncludeVoice] = useState(true)
  const [customBrief, setCustomBrief] = useState('')
  const [sendingTg, setSendingTg] = useState(false)
  const [tgFeedback, setTgFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [playingVoice, setPlayingVoice] = useState(false)
  const [copiedSms, setCopiedSms] = useState(false)

  // 6. Dataset Import State
  const fileRef = useRef<HTMLInputElement>(null)
  const [importMsg, setImportMsg] = useState<string | null>(null)
  const [importErr, setImportErr] = useState<string | null>(null)
  const [pendingUpload, setPendingUpload] = useState<{ name: string; content: string } | null>(null)
  const [uploadPreview, setUploadPreview] = useState<IngestPreviewResult | null>(null)
  const [uploadBusy, setUploadBusy] = useState(false)

  // Load Live THI & GDD
  useEffect(() => {
    if (!selectedId || activeTab !== 'vf') return
    let alive = true
    void api.thiGdd(selectedId)
      .then((res) => { if (alive) setThiData(res) })
      .catch(() => {})
    return () => { alive = false }
  }, [selectedId, activeTab])

  // Load Carbon Credits
  useEffect(() => {
    if (!selectedId || activeTab !== 'carbon') return
    let alive = true
    void api.carbonCredits(selectedId, carbonAreaHa, carbonYears, carbonPrice, carbonMgmt)
      .then((res) => { if (alive) setCarbonData(res) })
      .catch(() => {})
    return () => { alive = false }
  }, [selectedId, carbonAreaHa, carbonYears, carbonPrice, carbonMgmt, activeTab])

  // Load IBLI Insurance
  useEffect(() => {
    if (!selectedId || activeTab !== 'insurance') return
    let alive = true
    void api.droughtInsurance(selectedId, livestockType, headCount, monthIndex, strikeDrop, droughtShock)
      .then((res) => { if (alive) setInsuranceData(res) })
      .catch(() => {})
    return () => { alive = false }
  }, [selectedId, livestockType, headCount, monthIndex, strikeDrop, droughtShock, activeTab])

  // Load Herd Ration & Methane
  useEffect(() => {
    if (!selectedId || activeTab !== 'nutrition') return
    let alive = true
    void api.herdRation(selectedId, ewes, lambs, cattle, monthIndex)
      .then((res) => { if (alive) setRationData(res) })
      .catch(() => {})
    return () => { alive = false }
  }, [selectedId, ewes, lambs, cattle, monthIndex, activeTab])

  // Load Dust Shield & Restoration
  useEffect(() => {
    if (!selectedId || activeTab !== 'dust') return
    let alive = true
    void api.dustRestoration(selectedId, degradedHa)
      .then((res) => { if (alive) setDustData(res) })
      .catch(() => {})
    return () => { alive = false }
  }, [selectedId, degradedHa, activeTab])

  const refreshTelegram = useCallback(async () => {
    try {
      const st = await api.telegramStatus()
      setTgStatus(st)
      if (!chatId && st.subscribers.length > 0) {
        setChatId(st.subscribers[0].chat_id)
      }
    } catch {
      // handled gracefully
    }
  }, [chatId])

  useEffect(() => {
    if (activeTab !== 'alerts') return
    let alive = true
    void api.telegramStatus()
      .then((st) => {
        if (!alive) return
        setTgStatus(st)
        setChatId((prev) => (!prev && st.subscribers.length > 0 ? st.subscribers[0].chat_id : prev))
      })
      .catch(() => {})
    return () => { alive = false }
  }, [activeTab])

  const defaultAlertMessage = (() => {
    const pName = selectedDetail?.name ?? selectedId
    const month = index?.months[monthIndex] ?? 'May'
    const days = simulation?.first_paddock_move_days ?? 28
    const water = selectedDetail?.nearest_water
      ? `${selectedDetail.nearest_water.name} (${selectedDetail.nearest_water.distance_km ?? 2.1} km)`
      : 'Nearest borehole (< 3 km)'
    const sm = soilWeather?.soil_moisture_0_7cm_m3
    return `Month: ${month} | Zone: ${pName}\n`
      + `• Rotation Move: Shift herd (${headCount} head) to next resting paddock within ${days} days (45% proper-use cap).\n`
      + `• Hydrology: ${water}${sm !== undefined && sm !== null ? ` | Live Topsoil Moisture: ${sm} m³/m³` : ''}.\n`
      + `• Supplement Tip: Provide mineral salt blocks + cottonseed cake if afternoon temp exceeds 35°C.\n`
      + `Sent by AgroPulse Uzbekistan AI.`
  })()

  const activeMessage = customBrief.trim() ? customBrief : defaultAlertMessage

  const exportCarbonCert = () => {
    if (!carbonData) return
    const md = [
      `# Verra VM0032 Carbon Credit Eligibility Summary`,
      `Generated by AgroPulse Uzbekistan AI · ${new Date().toISOString()}`,
      '',
      `- **Pasture Zone**: ${carbonData.pasture_name} (${carbonData.province})`,
      `- **Enrolled Area**: ${carbonData.area_ha.toLocaleString()} ha`,
      `- **Management Regime**: ${carbonData.management_label}`,
      `- **Project Horizon**: ${carbonData.years} years`,
      `- **Net Sequestration Rate (after ${carbonData.buffer_pool_pct}% buffer)**: ${carbonData.net_vcu_rate_tco2e_ha_yr} tCO2e/ha/yr`,
      `- **Total Verified Carbon Units (VCU)**: ${carbonData.total_vcu_tco2e.toLocaleString()} tCO2e`,
      `- **Net Cooperative Revenue (@ $${carbonData.carbon_price_usd}/t)**: $${carbonData.net_revenue_usd.toLocaleString()}`,
      `- **Herder Cooperative Share (72%)**: $${carbonData.herder_cooperative_share_usd.toLocaleString()}`,
      `- **Pasture Water-Well Fund (28%)**: $${carbonData.water_well_reinvestment_usd.toLocaleString()}`,
    ].join('\n')
    const blob = new Blob([md], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `agropulse-carbon-vm0032-${carbonData.pasture_id}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  const previewVoiceAlert = async () => {
    setPlayingVoice(true)
    try {
      const r = await fetch(`${API}/api/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: activeMessage.slice(0, 480), lang: prefs.lang, provider: prefs.ttsEngine, scope: 'data' }),
      })
      if (!r.ok) return
      const blob = await r.blob()
      const url = URL.createObjectURL(blob)
      const audio = new Audio(url)
      audio.onended = () => {
        URL.revokeObjectURL(url)
        setPlayingVoice(false)
      }
      audio.onerror = () => setPlayingVoice(false)
      await audio.play()
    } catch {
      setPlayingVoice(false)
    }
  }

  const handleSendTelegram = async () => {
    setSendingTg(true)
    setTgFeedback(null)
    try {
      const res = await api.telegramSend(chatId, selectedId, activeMessage, includeVoice)
      if (res.ok) {
        setTgFeedback({
          ok: true,
          text: `Delivered to Telegram Chat ${res.chat_id} via @${res.bot_username}${res.voice_sent ? ' (+ MP3 voice advisory!)' : ''}.`,
        })
      } else {
        setTgFeedback({ ok: false, text: res.error || 'Delivery failed' })
      }
    } catch (e) {
      setTgFeedback({ ok: false, text: e instanceof Error ? e.message : 'Network error' })
    } finally {
      setSendingTg(false)
    }
  }

  const handleDatasetSelect = async (file: File) => {
    setUploadBusy(true)
    setImportMsg(null)
    setImportErr(null)
    try {
      const txt = await file.text()
      setPendingUpload({ name: file.name, content: txt })
      const prev = await api.previewDataset(file.name, txt, `Official Upload: ${file.name}`)
      setUploadPreview(prev)
    } catch (e) {
      setUploadPreview(null)
      setImportErr(e instanceof Error ? e.message : 'Preview failed')
    } finally {
      setUploadBusy(false)
    }
  }

  const handleDatasetConfirm = async () => {
    if (!pendingUpload) return
    setUploadBusy(true)
    setImportErr(null)
    try {
      const res = await api.uploadDataset(pendingUpload.name, pendingUpload.content, `Official Upload: ${pendingUpload.name}`)
      await refreshAll()
      setUploadPreview(null)
      setPendingUpload(null)
      setImportMsg(t('sources.activated', { title: res.title, count: res.pasture_count }))
    } catch (e) {
      setImportErr(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setUploadBusy(false)
    }
  }

  return (
    <div className="page-shell" data-testid="innovation-hub-page">
      <div className="page-container">
        <CinematicPageIntro
          eyebrow={t('hub.eyebrow')}
          title={t('hub.title')}
          rightSlot={
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', maxWidth: '100%' }}>
              <select
                aria-label={t('field.selectStation')}
                value={selectedId}
                onChange={(e) => selectPasture(e.target.value, false)}
                style={{ background: 'var(--bg-deep)', border: '1px solid var(--border-strong)', borderRadius: 9, padding: '8px 12px', fontSize: '0.83rem', maxWidth: '100%' }}
              >
                {index?.pastures.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.province})</option>
                ))}
              </select>
              <select
                aria-label={t('home.cycle')}
                value={monthIndex}
                onChange={(e) => setMonthIndex(Number(e.target.value))}
                style={{ background: 'var(--bg-deep)', border: '1px solid var(--border-strong)', borderRadius: 9, padding: '8px 12px', fontSize: '0.83rem', maxWidth: '100%' }}
              >
                {Array.from({ length: 12 }, (_, idx) => (
                  <option key={idx} value={idx}>{monthName(idx)}</option>
                ))}
              </select>
            </div>
          }
        />

        {/* 11 Climate & Herd Operation Tabs grouped into Core vs Linked */}
        <div data-testid="hub-tabs" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-muted)', fontWeight: 700 }}>
              {t('hub.coreGroupTitle')}
            </span>
            <div className="segmented" style={{ flexWrap: 'wrap', alignSelf: 'flex-start' }}>
              {HUB_TABS.filter((tab) => CORE_HUB_IDS.has(tab.id)).map(({ id, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={activeTab === id ? 'active' : ''}
                  data-testid={`hub-tab-${id}`}
                  onClick={() => setActiveTab(id)}
                >
                  <Icon size={14} /> {t(`hub.tab.${id}`)}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-muted)', fontWeight: 700 }}>
              {t('hub.linkedGroupTitle')}
            </span>
            <div className="segmented" style={{ flexWrap: 'wrap', alignSelf: 'flex-start' }}>
              {HUB_TABS.filter((tab) => !CORE_HUB_IDS.has(tab.id)).map(({ id, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={activeTab === id ? 'active' : ''}
                  data-testid={`hub-tab-${id}`}
                  onClick={() => setActiveTab(id)}
                >
                  <Icon size={14} /> {t(`hub.tab.${id}`)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* TAB 0: VIRTUAL FENCING SOLAR COLLARS + LIVE THI HEAT STRESS + 7-DAY GDD GROWTH */}
        {activeTab === 'vf' && (
          <div data-testid="hub-panel-vf" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 18 }}>
            <SpotlightCard delay={0.05} style={{ padding: 20 }}>
              <VirtualFenceCanvas pastureName={selectedDetail?.name ?? 'Uzbekistan Pasture'} />
            </SpotlightCard>

            <SpotlightCard delay={0.1} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 13 }}>
              <div className="section-label">
                <span>{t('hub.vf.thiTitle')}</span>
                <span className="badge-live">{thiData?.live ? t('hub.vf.liveBadge') : t('hub.vf.baselineBadge')}</span>
              </div>

              {thiData ? (
                <>
                  <div className="status-banner optimal">
                    <ThermometerSun size={18} style={{ flexShrink: 0 }} />
                    <div style={{ fontSize: '0.81rem', lineHeight: 1.48 }}>
                      <strong>{t('hub.vf.optimalWindow')}:</strong> {localizeWindow(thiData.recommended_grazing_window, t)}
                    </div>
                  </div>

                  <div className="metric-grid">
                    <div className="metric-chip">
                      <div className="metric-chip-lbl">{t('hub.vf.peakThi')}</div>
                      <div className="metric-chip-val" style={{ color: thiData.peak_24h_thi >= 78 ? '#f87171' : '#34d399' }}>
                        {thiData.current_thi} / {thiData.peak_24h_thi}
                      </div>
                    </div>
                    <div className="metric-chip">
                      <div className="metric-chip-lbl">{t('hub.vf.dailyRegrowth')}</div>
                      <div className="metric-chip-val" style={{ color: '#6ee7b7' }}>+{thiData.daily_grass_growth_kg_ha_day} kg/ha/d</div>
                    </div>
                    <div className="metric-chip">
                      <div className="metric-chip-lbl">{t('hub.vf.weeklyGain')}</div>
                      <div className="metric-chip-val" style={{ color: '#fbbf24' }}>+{thiData.weekly_forage_gain_kg_ha} kg/ha</div>
                    </div>
                  </div>

                  {/* 7-Day GDD Grass Growth Bar Chart SVG */}
                  <div className="card-block" style={{ padding: 12 }}>
                    <div style={{ fontSize: '0.72rem', color: '#6ee7b7', fontWeight: 700, marginBottom: 6 }}>
                      {t('hub.vf.gddTitle')}
                    </div>
                    <svg viewBox="0 0 360 112" style={{ width: '100%', height: 112 }}>
                      {(() => {
                        const arr = thiData.daily_gdd
                        const maxG = Math.max(15, ...arr.map((x) => x.growth_kg_ha_day))
                        const bw = 324 / Math.max(1, arr.length)
                        return arr.map((pt, i) => {
                          const h = Math.max(6, (pt.growth_kg_ha_day / maxG) * 74)
                          const x = 18 + i * bw
                          return (
                            <g key={pt.date}>
                              <rect x={x + 6} y={90 - h} width={Math.max(14, bw - 12)} height={h} rx={4} fill="#34d399" />
                              <text x={x + bw / 2} y={84 - h} textAnchor="middle" fontSize="8.5" fill="#fef3c7" fontFamily="monospace">
                                {pt.growth_kg_ha_day}
                              </text>
                              <text x={x + bw / 2} y={106} textAnchor="middle" fontSize="8.5" fill="#9ab0a3">
                                {pt.date}
                              </text>
                            </g>
                          )
                        })
                      })()}
                    </svg>
                  </div>

                  {/* 24-Hour THI Thermal Stress Sparkline */}
                  <div className="card-block" style={{ padding: 12 }}>
                    <div style={{ fontSize: '0.72rem', color: '#38bdf8', fontWeight: 700, marginBottom: 4 }}>
                      {t('hub.vf.thiCurveTitle')}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, fontSize: '0.72rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
                      {thiData.hourly_thi.slice(0, 6).map((h) => (
                        <span key={h.hour} style={{ color: h.thi >= 72 ? '#fbbf24' : '#7dd3fc' }}>
                          {h.hour}: <strong>{h.thi}</strong> ({h.temp_c}°C)
                        </span>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>{t('hub.vf.syncing')}</div>
              )}
            </SpotlightCard>
          </div>
        )}

        {/* TAB 1: VERRA VM0032 CARBON CREDITS */}
        {activeTab === 'carbon' && (
          <div data-testid="hub-panel-carbon" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 18 }}>
            <SpotlightCard delay={0.05} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="section-label">
                <span>{t('hub.carbon.title')}</span>
                <Coins size={15} color="#fbbf24" />
              </div>
              <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                Quantify bankable Soil Organic Carbon (SOC) removals on Central Asian steppes after applying a 15% Verra non-permanence buffer and 8% MRV audit reserve.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 7 }}>
                {(
                  [
                    ['rotational_4paddock', '4-Paddock Rotation'],
                    ['regenerative_holistic', 'Holistic Adaptive'],
                    ['saxaul_silvopasture', 'Saxaul + Izen Strips'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCarbonMgmt(id)}
                    className={carbonMgmt === id ? 'btn-primary' : 'btn-secondary'}
                    style={{ justifyContent: 'center', fontSize: '0.75rem' }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.81rem', marginBottom: 4 }}>
                  <span>{t('hub.carbon.area')}</span>
                  <strong style={{ fontFamily: 'var(--font-mono)', color: '#6ee7b7' }}>{carbonAreaHa.toLocaleString()} {t('common.ha')}</strong>
                </div>
                <input type="range" className="ag-slider" min={200} max={25000} step={100} value={carbonAreaHa} onChange={(e) => setCarbonAreaHa(Number(e.target.value))} />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.81rem', marginBottom: 4 }}>
                  <span>{t('hub.carbon.horizon')}</span>
                  <strong style={{ fontFamily: 'var(--font-mono)', color: '#38bdf8' }}>{carbonYears} {t('common.years')}</strong>
                </div>
                <input type="range" className="ag-slider" min={3} max={20} step={1} value={carbonYears} onChange={(e) => setCarbonYears(Number(e.target.value))} />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.81rem', marginBottom: 4 }}>
                  <span>{t('hub.carbon.price')}</span>
                  <strong style={{ fontFamily: 'var(--font-mono)', color: '#fbbf24' }}>${carbonPrice} / tCO₂e</strong>
                </div>
                <input type="range" className="ag-slider" min={10} max={60} step={2} value={carbonPrice} onChange={(e) => setCarbonPrice(Number(e.target.value))} />
              </div>

              <button type="button" className="btn-primary" onClick={exportCarbonCert} style={{ alignSelf: 'flex-start' }}>
                <Download size={15} /> {t('hub.carbon.export')}
              </button>
            </SpotlightCard>

            {carbonData && (
              <SpotlightCard delay={0.1} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="section-label">
                  <span>{carbonData.pasture_name} ({carbonData.years} {t('common.years')})</span>
                  <span className="badge-live">{carbonData.net_vcu_rate_tco2e_ha_yr} tCO₂e/ha/yr</span>
                </div>

                <div className="metric-grid">
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('hub.carbon.netRev')}</div>
                    <div className="metric-chip-val" style={{ color: '#34d399' }}>{formatMoney(carbonData.net_revenue_usd)}</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('hub.carbon.vcu')}</div>
                    <div className="metric-chip-val" style={{ color: '#38bdf8' }}>{carbonData.total_vcu_tco2e.toLocaleString()} t</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('hub.carbon.herderShare')}</div>
                    <div className="metric-chip-val" style={{ color: '#fbbf24' }}>{formatMoney(carbonData.herder_cooperative_share_usd)}</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('hub.carbon.waterFund')}</div>
                    <div className="metric-chip-val">{formatMoney(carbonData.water_well_reinvestment_usd)}</div>
                  </div>
                </div>

                <div className="card-block" style={{ padding: 12 }}>
                  <div style={{ fontSize: '0.73rem', color: '#6ee7b7', fontWeight: 700, marginBottom: 6 }}>
                    CUMULATIVE VERIFIED CARBON UNITS (tCO₂e) &amp; SOC GROWTH
                  </div>
                  <svg viewBox="0 0 380 135" style={{ width: '100%', height: 135 }}>
                    <defs>
                      <linearGradient id="vcuGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#34d399" stopOpacity="0.45" />
                        <stop offset="100%" stopColor="#34d399" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>
                    {(() => {
                      const pts = carbonData.trajectory
                      const maxV = Math.max(100, pts[pts.length - 1]?.cumulative_vcu_tco2e ?? 100)
                      const coords = pts.map((pt, i) => {
                        const x = 18 + (i / Math.max(1, pts.length - 1)) * 344
                        const y = 110 - (pt.cumulative_vcu_tco2e / maxV) * 90
                        return { x, y, pt }
                      })
                      return (
                        <>
                          <polygon
                            fill="url(#vcuGrad)"
                            points={`18,110 ${coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')} 362,110`}
                          />
                          <polyline
                            fill="none"
                            stroke="#34d399"
                            strokeWidth={2.5}
                            points={coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')}
                          />
                          {coords.map(({ x, y, pt }) => (
                            <g key={pt.year}>
                              <circle cx={x} cy={y} r={3.5} fill="#fbbf24" />
                              {(pt.year === 1 || pt.year === pts.length || pt.year % 2 === 0) && (
                                <text x={x} y={128} textAnchor="middle" fontSize="9" fill="#9ab0a3">Y{pt.year}</text>
                              )}
                            </g>
                          ))}
                        </>
                      )
                    })()}
                  </svg>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>
                    Climate equivalence: removing <strong>{carbonData.cars_off_road_equiv.toLocaleString()} passenger cars</strong> for 1 year · Final Topsoil SOC: <strong>{carbonData.trajectory[carbonData.trajectory.length - 1]?.soc_pct}%</strong>
                  </div>
                </div>
              </SpotlightCard>
            )}
          </div>
        )}

        {/* TAB 2: UZBEKISTAN IBLI PARAMETRIC DROUGHT INSURANCE */}
        {activeTab === 'insurance' && (
          <div data-testid="hub-panel-insurance" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 18 }}>
            <SpotlightCard delay={0.05} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="section-label">
                <span>{t('hub.ins.title')}</span>
                <Umbrella size={15} color="#38bdf8" />
              </div>
              <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                ILRI Index-Based Livestock Insurance — NDVI ≤ -{strikeDrop}%.
              </p>

              <div className="segmented" style={{ alignSelf: 'flex-start' }}>
                {(['sheep_goat', 'cattle', 'horse'] as LivestockType[]).map((lt) => (
                  <button key={lt} type="button" className={livestockType === lt ? 'active' : ''} onClick={() => setLivestockType(lt)}>
                    {lt === 'sheep_goat' ? t('common.sheepGoat') : lt === 'cattle' ? t('common.cattle') : t('common.horses')}
                  </button>
                ))}
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.81rem', marginBottom: 4 }}>
                  <span>{t('hub.ins.herd')}</span>
                  <strong style={{ fontFamily: 'var(--font-mono)', color: '#fbbf24' }}>{headCount} {t('common.head')}</strong>
                </div>
                <input type="range" className="ag-slider" min={50} max={3000} step={50} value={headCount} onChange={(e) => setHeadCount(Number(e.target.value))} />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.81rem', marginBottom: 4 }}>
                  <span>{t('hub.ins.strike')}</span>
                  <strong style={{ fontFamily: 'var(--font-mono)', color: '#38bdf8' }}>-{strikeDrop}%</strong>
                </div>
                <input type="range" className="ag-slider" min={10} max={45} step={1} value={strikeDrop} onChange={(e) => setStrikeDrop(Number(e.target.value))} />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.81rem', marginBottom: 4 }}>
                  <span>{t('hub.ins.shock')}</span>
                  <strong style={{ fontFamily: 'var(--font-mono)', color: droughtShock > 15 ? '#f87171' : '#6ee7b7' }}>
                    {droughtShock === 0 ? '0%' : `+${droughtShock}%`}
                  </strong>
                </div>
                <input
                  type="range"
                  className="ag-slider"
                  data-testid="ibli-shock-slider"
                  min={0}
                  max={45}
                  step={5}
                  value={droughtShock}
                  onChange={(e) => setDroughtShock(Number(e.target.value))}
                />
              </div>
            </SpotlightCard>

            {insuranceData && (
              <SpotlightCard delay={0.1} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="section-label">
                  <span>{t('hub.ins.status')}</span>
                  <span className={insuranceData.trigger_status === 'PAYOUT_TRIGGERED' ? 'badge-demo' : 'badge-live'}>
                    {insuranceData.trigger_status === 'PAYOUT_TRIGGERED' ? t('hub.ins.triggered') : t('hub.ins.safe')}
                  </span>
                </div>

                <div className={`status-banner ${insuranceData.trigger_status === 'PAYOUT_TRIGGERED' ? 'caution' : 'optimal'}`}>
                  <ShieldCheck size={18} style={{ flexShrink: 0 }} />
                  <div style={{ fontSize: '0.83rem', lineHeight: 1.5 }}>{insuranceData.verdict}</div>
                </div>

                <div className="metric-grid">
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('hub.ins.sumInsured')}</div>
                    <div className="metric-chip-val">{formatMoney(insuranceData.sum_insured_usd)}</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('hub.ins.netPremium')}</div>
                    <div className="metric-chip-val" style={{ color: '#38bdf8' }}>{formatMoney(insuranceData.herder_net_premium_usd)}</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('hub.ins.autoPayout')}</div>
                    <div className="metric-chip-val" style={{ color: insuranceData.automatic_payout_usd > 0 ? '#fbbf24' : '#9ab0a3' }}>
                      {formatMoney(insuranceData.automatic_payout_usd)}
                    </div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('hub.ins.hayFunded')}</div>
                    <div className="metric-chip-val" style={{ color: '#34d399' }}>
                      {insuranceData.emergency_hay_tonnes} t ({insuranceData.estimated_heads_rescued})
                    </div>
                  </div>
                </div>

                <div className="card-block" style={{ padding: 12, fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'grid', gap: 4 }}>
                  <div style={{ color: '#6ee7b7', fontWeight: 700 }}>{t('hub.liveNasaAnchor')}</div>
                  <div>{t('hub.annualPrecipNorm')}: <strong>{insuranceData.nasa_power.annual_precip_mm} mm</strong> · {t('hub.meanTemp')}: <strong>{insuranceData.nasa_power.mean_temp_c}°C</strong> · {t('hub.rootWetness')}: <strong>{Math.round(insuranceData.nasa_power.root_zone_wetness_0_1 * 100)}%</strong></div>
                </div>
              </SpotlightCard>
            )}
          </div>
        )}

        {/* TAB 3: HERD NUTRITION, UZBEK RATION & METHANE LAB */}
        {activeTab === 'nutrition' && (
          <div data-testid="hub-panel-nutrition" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 18 }}>
            <SpotlightCard delay={0.05} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 13 }}>
              <div className="section-label">
                <span>{t('hub.nut.title')}</span>
                <Flame size={15} color="#fbbf24" />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.81rem' }}>
                  <span>{t('hub.nut.ewes')}</span><strong style={{ fontFamily: 'var(--font-mono)' }}>{ewes}</strong>
                </div>
                <input type="range" className="ag-slider" min={0} max={1500} step={20} value={ewes} onChange={(e) => setEwes(Number(e.target.value))} />
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.81rem' }}>
                  <span>{t('hub.nut.lambs')}</span><strong style={{ fontFamily: 'var(--font-mono)' }}>{lambs}</strong>
                </div>
                <input type="range" className="ag-slider" min={0} max={1200} step={20} value={lambs} onChange={(e) => setLambs(Number(e.target.value))} />
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.81rem' }}>
                  <span>{t('hub.nut.cattle')}</span><strong style={{ fontFamily: 'var(--font-mono)' }}>{cattle}</strong>
                </div>
                <input type="range" className="ag-slider" min={0} max={400} step={5} value={cattle} onChange={(e) => setCattle(Number(e.target.value))} />
              </div>

              {rationData && (
                <>
                  <div className="card-block" style={{ padding: 12, display: 'grid', gap: 8 }}>
                    <div style={{ fontSize: '0.74rem', color: '#6ee7b7', fontWeight: 700 }}>
                      PASTURE SUPPLY VS HERD DEMAND ({rationData.month_label.toUpperCase()})
                    </div>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', marginBottom: 3 }}>
                        <span>Crude Protein ({rationData.pasture_quality.crude_protein_pct}% CP in grass)</span>
                        <span style={{ fontFamily: 'var(--font-mono)' }}>{rationData.pasture_quality.protein_coverage_pct}% met</span>
                      </div>
                      <div style={{ height: 8, borderRadius: 99, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                        <div style={{ width: `${rationData.pasture_quality.protein_coverage_pct}%`, height: '100%', background: '#34d399' }} />
                      </div>
                    </div>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', marginBottom: 3 }}>
                        <span>Energy ({rationData.pasture_quality.metabolizable_energy_mj_kg} MJ/kg DM)</span>
                        <span style={{ fontFamily: 'var(--font-mono)' }}>{rationData.pasture_quality.energy_coverage_pct}% met</span>
                      </div>
                      <div style={{ height: 8, borderRadius: 99, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                        <div style={{ width: `${rationData.pasture_quality.energy_coverage_pct}%`, height: '100%', background: '#38bdf8' }} />
                      </div>
                    </div>
                  </div>

                  <div className="status-banner optimal">
                    <Sprout size={17} style={{ flexShrink: 0 }} />
                    <div style={{ fontSize: '0.81rem', lineHeight: 1.5 }}>
                      <strong>Enteric Methane (CH₄) Cut: -{rationData.methane.intensity_reduction_pct}% intensity</strong> — saves <strong>{rationData.methane.saved_tco2e_yr} tCO₂e/yr</strong> via balanced protein digestibility.
                    </div>
                  </div>
                </>
              )}
            </SpotlightCard>

            {rationData && (
              <SpotlightCard delay={0.1} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 13 }}>
                <div className="section-label">
                  <span>{t('hub.nut.rationTitle')}</span>
                  <span className="badge-live">{formatMoney(rationData.daily_cost_usd)}/d</span>
                </div>

                <div style={{ display: 'grid', gap: 8 }}>
                  {rationData.supplements.map((s) => (
                    <div key={s.name} className="card-block" style={{ padding: 11, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div>
                        <strong style={{ fontSize: '0.84rem', color: '#ecfdf5' }}>{s.name}</strong>
                        <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{s.role}</div>
                      </div>
                      <div style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', flexShrink: 0 }}>
                        <div style={{ color: '#6ee7b7', fontWeight: 700 }}>{s.daily_kg} kg/d</div>
                        <div style={{ fontSize: '0.74rem', color: '#fbbf24' }}>{formatMoney(s.daily_usd)}/d</div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="metric-grid">
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('hub.nut.budget30')}</div>
                    <div className="metric-chip-val" style={{ color: '#fbbf24' }}>{formatMoney(rationData.monthly_cost_usd)}</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('hub.nut.dailyCost')}</div>
                    <div className="metric-chip-val">{rationData.daily_cost_uzs.toLocaleString()} UZS</div>
                  </div>
                </div>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{rationData.advisory}</p>
              </SpotlightCard>
            )}
          </div>
        )}

        {/* TAB 4: LIVE DUST STORM SHIELD & SAXAUL/IZEN RESTORATION */}
        {activeTab === 'dust' && (
          <div data-testid="hub-panel-dust" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 18 }}>
            <SpotlightCard delay={0.05} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 13 }}>
              <div className="section-label">
                <span>{t('hub.dust.title')}</span>
                <span className={dustData?.dust_radar.risk_level === 'LOW_CLEAR_AIR' ? 'badge-live' : 'badge-demo'}>
                  {dustData?.dust_radar.live ? t('hub.dust.liveBadge') : t('hub.vf.baselineBadge')}
                </span>
              </div>

              {dustData && (
                <>
                  <div className="metric-grid">
                    <div className="metric-chip">
                      <div className="metric-chip-lbl">{t('hub.dust.current')}</div>
                      <div className="metric-chip-val" style={{ color: '#fbbf24' }}>{dustData.dust_radar.current_dust_ug_m3} µg/m³</div>
                    </div>
                    <div className="metric-chip">
                      <div className="metric-chip-lbl">PM10 / PM2.5</div>
                      <div className="metric-chip-val">{dustData.dust_radar.current_pm10_ug_m3} / {dustData.dust_radar.current_pm2_5_ug_m3}</div>
                    </div>
                    <div className="metric-chip">
                      <div className="metric-chip-lbl">{t('hub.dust.peak')}</div>
                      <div className="metric-chip-val" style={{ color: dustData.dust_radar.peak_72h_dust_ug_m3 >= 45 ? '#f87171' : '#6ee7b7' }}>
                        {dustData.dust_radar.peak_72h_dust_ug_m3} µg/m³
                      </div>
                    </div>
                    <div className="metric-chip">
                      <div className="metric-chip-lbl">{t('hub.dust.wind')}</div>
                      <div className="metric-chip-val" style={{ color: '#38bdf8' }}>{dustData.nasa_power.wind_2m_ms} m/s</div>
                    </div>
                  </div>

                  <div className="card-block" style={{ padding: 12 }}>
                    <div style={{ fontSize: '0.73rem', color: '#fbbf24', fontWeight: 700, marginBottom: 6 }}>
                      72-HOUR ATMOSPHERIC DUST PLUME FORECAST (µg/m³)
                    </div>
                    <svg viewBox="0 0 360 115" style={{ width: '100%', height: 115 }}>
                      {(() => {
                        const arr = dustData.dust_radar.series_72h
                        const maxD = Math.max(40, ...arr.map((s) => s.dust_ug_m3))
                        const bw = 320 / Math.max(1, arr.length)
                        return arr.map((pt, i) => {
                          const h = Math.max(4, (pt.dust_ug_m3 / maxD) * 78)
                          const x = 18 + i * bw
                          return (
                            <g key={`${pt.date}-${pt.time}-${i}`}>
                              <rect
                                x={x + 2}
                                y={92 - h}
                                width={Math.max(8, bw - 6)}
                                height={h}
                                rx={3}
                                fill={pt.dust_ug_m3 >= 60 ? '#f87171' : pt.dust_ug_m3 >= 30 ? '#fbbf24' : '#34d399'}
                              />
                              {i % 2 === 0 && (
                                <text x={x + bw / 2} y={108} textAnchor="middle" fontSize="8.5" fill="#9ab0a3">{pt.time}</text>
                              )}
                            </g>
                          )
                        })
                      })()}
                    </svg>
                  </div>

                  <div className="card-block" style={{ padding: 12 }}>
                    <div style={{ fontSize: '0.73rem', color: '#6ee7b7', fontWeight: 700, marginBottom: 6 }}>
                      5-YEAR PHYTOMELIORATION RECOVERY (FAO / ICARDA MODEL)
                    </div>
                    <div style={{ display: 'grid', gap: 6 }}>
                      {dustData.restoration.recovery_curve.map((yr) => (
                        <div key={yr.year} style={{ fontSize: '0.75rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                            <span><strong>Year {yr.year}:</strong> {yr.stage}</span>
                            <span style={{ color: '#34d399', fontFamily: 'var(--font-mono)' }}>+{yr.biomass_gain_pct}% forage</span>
                          </div>
                          <div style={{ height: 6, borderRadius: 99, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                            <div style={{ width: `${yr.sand_capture_pct}%`, height: '100%', background: 'linear-gradient(90deg, #10b981, #fbbf24)' }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </SpotlightCard>

            {dustData && (
              <SpotlightCard delay={0.1} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 13 }}>
                <div className="section-label">
                  <span>{t('hub.dust.seedTitle')}</span>
                  <Leaf size={15} color="#34d399" />
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.81rem', marginBottom: 4 }}>
                    <span>{t('hub.dust.area')}</span>
                    <strong style={{ fontFamily: 'var(--font-mono)', color: '#6ee7b7' }}>{degradedHa} {t('common.ha')}</strong>
                  </div>
                  <input type="range" className="ag-slider" min={20} max={5000} step={20} value={degradedHa} onChange={(e) => setDegradedHa(Number(e.target.value))} />
                </div>

                <div className="metric-grid">
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('hub.dust.spacing')}</div>
                    <div className="metric-chip-val">{dustData.restoration.windbreak_strip_spacing_m} m</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('hub.dust.erosionCut')}</div>
                    <div className="metric-chip-val" style={{ color: '#34d399' }}>-{dustData.restoration.wind_erosion_reduction_pct}%</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('hub.dust.budget')}</div>
                    <div className="metric-chip-val" style={{ color: '#fbbf24' }}>{formatMoney(dustData.restoration.est_cost_usd)}</div>
                  </div>
                </div>

                <div style={{ display: 'grid', gap: 8 }}>
                  {dustData.restoration.seed_mix.map((sp) => (
                    <div key={sp.species} className="card-block" style={{ padding: 11, display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <div>
                        <strong style={{ fontSize: '0.83rem', color: '#ecfdf5' }}>{sp.species}</strong>{' '}
                        <span style={{ fontSize: '0.73rem', color: '#fbbf24' }}>({sp.local_name})</span>
                        <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: 2 }}>{sp.role}</div>
                      </div>
                      <div style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', flexShrink: 0 }}>
                        <div style={{ color: '#6ee7b7', fontWeight: 700 }}>{sp.total_kg.toLocaleString()} kg</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{sp.kg_per_ha} kg/ha</div>
                      </div>
                    </div>
                  ))}
                </div>
              </SpotlightCard>
            )}
          </div>
        )}

        {/* TAB 5: LIVE 2-WAY TELEGRAM & VOICE SHEPHERD ALERT STUDIO */}
        {activeTab === 'alerts' && (
          <div data-testid="hub-panel-alerts" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 18 }}>
            <SpotlightCard delay={0.05} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 13 }}>
              <div className="section-label">
                <span>{t('hub.tg.title', { bot: tgStatus?.bot_username ?? 'chopon_alertbot' })}</span>
                <span className={tgStatus?.configured ? 'badge-live' : 'badge-demo'}>
                  {tgStatus?.configured ? t('hub.tg.live') : t('hub.tg.checking')}
                </span>
              </div>

              <div className="card-block" style={{ padding: 12, fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                <a
                  href={tgStatus?.bot_url || 'https://t.me/chopon_alertbot'}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: '#6ee7b7', fontWeight: 700, textDecoration: 'underline' }}
                >
                  @{tgStatus?.bot_username ?? 'chopon_alertbot'} <ExternalLink size={12} style={{ display: 'inline' }} />
                </a>{' '}
                — <code>/start</code> · UZ / EN / RU · Vision AI.
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <button type="button" className="btn-secondary" onClick={() => void refreshTelegram()}>
                  <RefreshCw size={14} /> {t('hub.tg.refresh', { count: tgStatus?.subscribers.length ?? 0 })}
                </button>
                {tgStatus?.subscribers.map((sub) => (
                  <button
                    key={sub.chat_id}
                    type="button"
                    className={chatId === sub.chat_id ? 'btn-primary' : 'btn-secondary'}
                    style={{ fontSize: '0.75rem', padding: '5px 10px' }}
                    onClick={() => setChatId(sub.chat_id)}
                  >
                    {sub.username ? `@${sub.username}` : sub.name} ({sub.chat_id})
                  </button>
                ))}
              </div>

              <div>
                <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                  {t('hub.tg.targetLabel')}
                </label>
                <input
                  type="text"
                  value={chatId}
                  onChange={(e) => setChatId(e.target.value)}
                  placeholder="@chopon_alertbot / Chat ID"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 10, background: 'var(--bg-deep)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)' }}
                />
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={includeVoice} onChange={(e) => setIncludeVoice(e.target.checked)} />
                <span>{t('hub.tg.attachVoice')}</span>
              </label>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-primary"
                  data-testid="btn-send-telegram"
                  disabled={sendingTg || !chatId.trim()}
                  onClick={() => void handleSendTelegram()}
                >
                  <Send size={14} /> {sendingTg ? t('hub.tg.sending') : t('hub.tg.sendBtn')}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={playingVoice}
                  onClick={() => void previewVoiceAlert()}
                >
                  <Volume2 size={14} /> {playingVoice ? t('hub.tg.playing') : t('hub.tg.previewVoice')}
                </button>
              </div>

              {tgFeedback && (
                <div className={`status-banner ${tgFeedback.ok ? 'optimal' : 'overgrazing_alert'}`}>
                  <CheckCircle2 size={16} />
                  <span>{tgFeedback.text}</span>
                </div>
              )}
            </SpotlightCard>

            <SpotlightCard delay={0.1} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="section-label">
                <span>{t('hub.tg.briefTitle')}</span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '4px 10px', fontSize: '0.73rem' }}
                  onClick={() => {
                    void navigator.clipboard.writeText(activeMessage)
                    setCopiedSms(true)
                    window.setTimeout(() => setCopiedSms(false), 1800)
                  }}
                >
                  <Copy size={12} /> {copiedSms ? t('common.copied') : t('hub.tg.copySms')}
                </button>
              </div>
              <textarea
                aria-label={t('hub.tg.briefTitle')}
                rows={8}
                value={activeMessage}
                onChange={(e) => setCustomBrief(e.target.value)}
                style={{
                  width: '100%',
                  background: 'var(--bg-deep)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  padding: 12,
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.8rem',
                  lineHeight: 1.55,
                  resize: 'vertical',
                }}
              />
              {customBrief && (
                <button type="button" className="btn-secondary" style={{ alignSelf: 'flex-start', fontSize: '0.76rem' }} onClick={() => setCustomBrief('')}>
                  {t('hub.resetAutoDraft')}
                </button>
              )}
            </SpotlightCard>
          </div>
        )}

        {/* TAB V8-A: LIVE WILDFIRE & DRY-FUEL EARLY WARNING RADAR */}
        {activeTab === 'fire' && (
          <WildfireRadarPanel
            pastureId={selectedId}
            pastureName={selectedDetail?.name ?? selectedId}
            onSendTelegram={(msg) => {
              setCustomBrief(msg)
              setActiveTab('alerts')
            }}
          />
        )}

        {/* TAB V8-B: NASA GIBS 2018-2025 SATELLITE TIME-MACHINE */}
        {activeTab === 'timemachine' && <SatelliteTimeMachinePanel detail={selectedDetail} />}

        {/* TAB V8-C: OFFLINE-FIRST PWA & NOKIA SMS / *777# USSD SIMULATOR */}
        {activeTab === 'offline' && <OfflineUssdSimulatorPanel pastureId={selectedId} />}

        {/* TAB V8-D: UZBEKISTAN LIVESTOCK PROFIT & ROI CALCULATOR */}
        {activeTab === 'roi' && <LivestockRoiPanel detail={selectedDetail} headCount={headCount} />}

        {/* TAB 6: 1-CLICK HACKATHON DATASET IMPORTER */}
        {activeTab === 'data' && (
          <SpotlightCard delay={0.05} testId="hub-panel-data" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="section-label">
              <span>{t('hub.data.title')}</span>
              <span className="badge-live">{index?.status === 'real' ? t('map.official') : t('map.baselineLive')}</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', maxWidth: 740, lineHeight: 1.58 }}>
              GeoJSON / CSV / JSON → 3D Atlas, Carrying Capacity, Carbon VCU &amp; AgroPulse AI.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn-primary" disabled={uploadBusy} onClick={() => fileRef.current?.click()} data-testid="btn-hub-select-file">
                <Eye size={15} /> {t('hub.data.upload')}
              </button>
              {pendingUpload && (
                <button
                  type="button"
                  className="btn-primary"
                  disabled={uploadBusy || (uploadPreview !== null && !uploadPreview.valid)}
                  onClick={() => void handleDatasetConfirm()}
                  data-testid="btn-hub-confirm-upload"
                >
                  <Upload size={15} /> {t('sources.activate')}
                </button>
              )}
              <button
                type="button"
                className="btn-secondary"
                disabled={uploadBusy}
                onClick={() =>
                  void api
                    .resetDataset()
                    .then(() => refreshAll())
                    .then(() => {
                      setPendingUpload(null)
                      setUploadPreview(null)
                      setImportErr(null)
                      setImportMsg(t('hub.data.restored'))
                    })
                    .catch((e) => setImportErr(e instanceof Error ? e.message : 'Reset failed'))
                }
              >
                <RefreshCw size={14} /> {t('hub.data.reset')}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".geojson,.json,.csv"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void handleDatasetSelect(f)
                }}
              />
            </div>
            {uploadPreview && (
              <div
                className="card-block"
                data-testid="hub-ingest-preview"
                style={{
                  borderColor: uploadPreview.valid ? 'rgba(52, 211, 153, 0.35)' : 'rgba(248, 113, 113, 0.45)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ color: uploadPreview.valid ? '#6ee7b7' : '#fca5a5' }}>
                    {uploadPreview.valid
                      ? t('ingest.previewReady', { count: uploadPreview.pasture_count, name: uploadPreview.filename })
                      : t('ingest.previewInvalid')}
                  </strong>
                  <span className="badge-neutral">{formatSourceKind(uploadPreview.source_kind, prefs.lang)}</span>
                </div>
                {uploadPreview.errors.length > 0 && (
                  <ul style={{ margin: '0 0 4px 18px', padding: 0, color: '#fca5a5', fontSize: '0.78rem' }}>
                    {uploadPreview.errors.map((err, i) => <li key={i}>{err}</li>)}
                  </ul>
                )}
                {uploadPreview.warnings.length > 0 && (
                  <div style={{ fontSize: '0.76rem', color: '#fde68a' }}>
                    <AlertTriangle size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                    {uploadPreview.warnings.join(' · ')}
                  </div>
                )}
                {uploadPreview.provenance_summary && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8, fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                    <div><strong style={{ color: '#6ee7b7' }}>{t('ingest.fromUser')}:</strong> {uploadPreview.provenance_summary.from_user.join(', ') || '—'}</div>
                    <div><strong style={{ color: '#7dd3fc' }}>{t('ingest.computed')}:</strong> {uploadPreview.provenance_summary.computed.join(', ') || '—'}</div>
                    <div><strong style={{ color: '#fde68a' }}>{t('ingest.synthesized')}:</strong> {uploadPreview.provenance_summary.synthesized.join(', ') || '—'}</div>
                    <div><strong style={{ color: '#fca5a5' }}>{t('ingest.missing')}:</strong> {uploadPreview.provenance_summary.missing.join(', ') || '—'}</div>
                  </div>
                )}
              </div>
            )}
            {importErr && (
              <div className="status-banner overgrazing_alert">
                <AlertTriangle size={16} /> <span>{importErr}</span>
              </div>
            )}
            {importMsg && (
              <div className="status-banner optimal">
                <CheckCircle2 size={16} /> <span>{importMsg}</span>
              </div>
            )}
          </SpotlightCard>
        )}
      </div>
    </div>
  )
}
