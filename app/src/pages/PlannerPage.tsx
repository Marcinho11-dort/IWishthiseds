import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  AlertTriangle,
  CheckCircle2,
  CloudRain,
  Compass,
  DollarSign,
  Download,
  Droplets,
  FileSpreadsheet,
  FileText,
  Navigation,
  Route,
  ThermometerSun,
  Waves,
} from 'lucide-react'
import { api, type LivestockType, type RiverDischargeResult, type SimulationResult } from '../lib/api'
import { exportPaddockScheduleCsv } from '../lib/exportCsv'
import { exportPasturePassport } from '../lib/passport'
import { openOfficialAuditPdf } from '../lib/pdfReport'
import { usePrefs } from '../lib/prefs'
import { useApp } from '../lib/store'

export function PlannerPage() {
  const navigate = useNavigate()
  const { prefs, t, monthName } = usePrefs()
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
    hayPrice,
    setHayPrice,
    simulation,
    previousSimulation,
    economics,
    soilWeather,
    slotErrors,
    retrySlot,
    setFieldMode,
  } = useApp()

  const [rainDelta, setRainDelta] = useState(0)
  const [tempDelta, setTempDelta] = useState(0)
  const [stressedSim, setStressedSim] = useState<SimulationResult | null>(null)
  const [glofas, setGlofas] = useState<RiverDischargeResult | null>(null)

  useEffect(() => {
    if (!selectedId) {
      setGlofas(null)
      return
    }
    const ctrl = new AbortController()
    void api
      .riverDischarge(selectedId)
      .then((res) => {
        if (!ctrl.signal.aborted) setGlofas(res)
      })
      .catch(() => {})
    return () => ctrl.abort()
  }, [selectedId])

  useEffect(() => {
    if (!selectedId || (rainDelta === 0 && tempDelta === 0)) {
      setStressedSim(null)
      return
    }
    const ctrl = new AbortController()
    void api
      .simulate(selectedId, livestockType, headCount, monthIndex, ctrl.signal, rainDelta, tempDelta)
      .then((res) => {
        if (!ctrl.signal.aborted) setStressedSim(res)
      })
      .catch(() => {})
    return () => ctrl.abort()
  }, [selectedId, monthIndex, livestockType, headCount, rainDelta, tempDelta])

  const activeSim = rainDelta === 0 && tempDelta === 0 ? simulation : (stressedSim ?? simulation)
  const usableHours = simulation ? (simulation.total_usable_exact_hours ?? simulation.total_sustainable_days * 24) : 0
  const safe30Heads = simulation && usableHours > 0
    ? Math.max(50, Math.min(25000, Math.floor((simulation.head_count * usableHours) / (30 * 24))))
    : 50

  return (
    <div className="page-shell" data-testid="planner-page">
      <div className="page-container">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 14 }}
        >
          <div>
            <span className="badge-live">{t('planner.badge')}</span>
            <h1 className="serif-h2" style={{ fontSize: 'clamp(1.9rem, 3.2vw, 2.7rem)', marginTop: 8 }}>
              {t('extra.plannerTitle')}
            </h1>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select
              aria-label={t('field.selectStation')}
              value={selectedId}
              onChange={e => selectPasture(e.target.value, false)}
              style={{ background: 'var(--bg-deep)', border: '1px solid var(--border-strong)', borderRadius: 10, padding: '8px 12px', fontSize: '0.84rem' }}
            >
              {index?.pastures.map(p => (
                <option key={p.id} value={p.id}>{p.name} ({p.province})</option>
              ))}
            </select>
            <select
              aria-label={t('home.cycle')}
              value={monthIndex}
              onChange={e => setMonthIndex(Number(e.target.value))}
              style={{ background: 'var(--bg-deep)', border: '1px solid var(--border-strong)', borderRadius: 10, padding: '8px 12px', fontSize: '0.84rem' }}
            >
              {Array.from({ length: 12 }, (_, idx) => (
                <option key={idx} value={idx}>{monthName(idx)}</option>
              ))}
            </select>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => { setFieldMode('roam'); navigate('/field') }}
            >
              <Compass size={15} /> {t('map.walk360')}
            </button>
          </div>
        </motion.div>

        {/* Main 2-column Simulator + Economics Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18 }}>
          {/* Left: Herd & Paddock Rotation */}
          <motion.section className="glass-surface" style={{ padding: 20 }} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
            <div className="section-label">
              <span>{t('planner.stockTitle')}</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: '#6ee7b7' }}>
                {simulation ? `${simulation.total_sustainable_days} ${t('planner.daysWindow')}` : '—'}
              </span>
            </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 14 }}>
              {(['sheep_goat', 'cattle', 'horse'] as LivestockType[]).map(lt => (
                <button
                  key={lt}
                  type="button"
                  onClick={() => setLivestockType(lt)}
                  className={livestockType === lt ? 'btn-primary' : 'btn-secondary'}
                  style={{ justifyContent: 'center' }}
                >
                  {lt === 'sheep_goat' ? t('common.sheepGoat') : lt === 'cattle' ? t('common.cattle') : t('common.horses')}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem', marginBottom: 6, gap: 8, flexWrap: 'wrap' }}>
              <span>{t('map.herdSize')}</span>
              <strong style={{ fontFamily: 'var(--font-mono)', color: '#fbbf24' }}>{headCount.toLocaleString()} {t('common.head')}</strong>
            </div>
            <input
              type="range"
              className="ag-slider"
              data-testid="planner-head-slider"
              min={50}
              max={2500}
              step={25}
              value={Math.min(2500, headCount)}
              onChange={e => setHeadCount(Number(e.target.value))}
            />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                <span>{t('planner.exactHeads')}</span>
                <input
                  type="number"
                  data-testid="planner-head-input"
                  min={50}
                  max={25000}
                  step={25}
                  value={headCount}
                  onChange={e => {
                    const val = Number(e.target.value)
                    if (Number.isFinite(val)) setHeadCount(Math.max(50, Math.min(25000, Math.round(val))))
                  }}
                  style={{ width: 96, padding: '5px 8px', borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg-deep)', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}
                />
              </label>
              <button
                type="button"
                className="btn-secondary"
                data-testid="btn-planner-safe30"
                onClick={() => setHeadCount(safe30Heads)}
                style={{ fontSize: '0.75rem', padding: '5px 10px' }}
              >
                {t('planner.safe30Btn').replace('{heads}', safe30Heads.toLocaleString())}
              </button>
            </div>

            {slotErrors.simulation && (
              <div className="status-banner overgrazing_alert" style={{ marginTop: 14, justifyContent: 'space-between' }}>
                <span>{slotErrors.simulation}</span>
                <button type="button" className="btn-secondary" onClick={() => retrySlot('simulation')}>
                  {t('common.retry')}
                </button>
              </div>
            )}

            {simulation && (
              <>
                <div className={`status-banner ${simulation.risk_level}`} data-testid="planner-summary" style={{ marginTop: 14 }}>
                  {simulation.risk_level === 'optimal' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
                  <div>
                    {simulation.total_sustainable_days === 0 ? (
                      <strong>
                        0 {t('planner.daysWindow')} ({simulation.total_usable_exact_hours ?? 0} h exact margin) — {simulation.recommendation}
                      </strong>
                    ) : (
                      t(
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
                      )
                    )}
                  </div>
                </div>

                {previousSimulation && previousSimulation.value.result_id !== simulation.result_id && (
                  <div
                    className="card-block"
                    data-testid="planner-comparison"
                    style={{ marginTop: 12, padding: '10px 12px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}
                  >
                    <div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('planner.previousScenario')}</div>
                      <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                        {previousSimulation.headCount.toLocaleString()} head · {previousSimulation.monthLabel}
                      </div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem', color: '#93c5fd' }}>
                        {previousSimulation.value.total_sustainable_days} full d ({previousSimulation.value.total_usable_exact_hours ?? 0} h)
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('planner.currentScenario')}</div>
                      <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                        {simulation.head_count.toLocaleString()} head · {simulation.month_label}
                      </div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem', color: '#6ee7b7' }}>
                        {simulation.total_sustainable_days} full d ({simulation.total_usable_exact_hours ?? 0} h)
                      </div>
                    </div>
                  </div>
                )}

                {(simulation.total_sustainable_days < 30 || (selectedDetail && selectedDetail.water_availability_status !== 'available')) && (
                  <div
                    className="status-banner caution"
                    data-testid="planner-migration-alert"
                    style={{ marginTop: 12, justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}
                  >
                    <span style={{ fontSize: '0.8rem' }}>{t('planner.migBannerTitle')}</span>
                    <button
                      type="button"
                      className="btn-secondary"
                      data-testid="btn-planner-migrate"
                      onClick={() => navigate('/map?migrate=1')}
                      style={{ fontSize: '0.76rem', padding: '5px 10px' }}
                    >
                      <Route size={13} /> {t('planner.migBannerCta')}
                    </button>
                  </div>
                )}

                <div
                  className="card-block"
                  data-testid="planner-climate-stress"
                  style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6, color: '#fcd34d' }}>
                      <ThermometerSun size={14} /> {t('planner.stressTitle')}
                    </span>
                    <span style={{ fontSize: '0.74rem', fontFamily: 'var(--font-mono)', color: rainDelta < 0 || tempDelta > 0 ? '#fda4af' : '#6ee7b7' }}>
                      {(() => {
                        const baseD = activeSim?.baseline_sustainable_days ?? simulation.total_sustainable_days
                        const curD = activeSim?.total_sustainable_days ?? simulation.total_sustainable_days
                        const pct = baseD > 0 ? Math.round(((curD - baseD) / baseD) * 100) : 0
                        return t('planner.baselineVsStress')
                          .replace('{base}', String(baseD))
                          .replace('{cur}', String(curD))
                          .replace('{pct}', (pct > 0 ? '+' : '') + String(pct))
                      })()}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: '0.72rem', padding: '4px 8px' }}
                      onClick={() => { setRainDelta(0); setTempDelta(0) }}
                    >
                      {t('planner.stressPresetNormal')}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      data-testid="btn-stress-mild"
                      style={{ fontSize: '0.72rem', padding: '4px 8px' }}
                      onClick={() => { setRainDelta(-30); setTempDelta(2) }}
                    >
                      {t('planner.stressPresetMild')}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      data-testid="btn-stress-severe"
                      style={{ fontSize: '0.72rem', padding: '4px 8px' }}
                      onClick={() => { setRainDelta(-50); setTempDelta(3.5) }}
                    >
                      {t('planner.stressPresetSevere')}
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                    <label style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span>{t('planner.stressRain')}</span>
                        <strong style={{ fontFamily: 'var(--font-mono)' }}>{rainDelta > 0 ? `+${rainDelta}` : rainDelta}%</strong>
                      </div>
                      <input type="range" className="ag-slider" min={-60} max={20} step={5} value={rainDelta} onChange={e => setRainDelta(Number(e.target.value))} />
                    </label>
                    <label style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span>{t('planner.stressTemp')}</span>
                        <strong style={{ fontFamily: 'var(--font-mono)' }}>+{tempDelta.toFixed(1)}°C</strong>
                      </div>
                      <input type="range" className="ag-slider" min={0} max={5} step={0.5} value={tempDelta} onChange={e => setTempDelta(Number(e.target.value))} />
                    </label>
                  </div>
                </div>

                <div className="metric-grid" style={{ marginTop: 14 }}>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('planner.animalUnits')}</div>
                    <div className="metric-chip-val">{simulation.animal_units_ae} AU</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('planner.dailyDemand')}</div>
                    <div className="metric-chip-val">{simulation.daily_forage_demand_kg.toLocaleString()} kg</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('planner.waterDay')}</div>
                    <div className="metric-chip-val" style={{ color: '#38bdf8' }}>{simulation.daily_water_demand_liters.toLocaleString()} L</div>
                  </div>
                </div>

                <div style={{ marginTop: 16 }} data-testid="planner-schedule">
                  <div className="section-label">
                    <span>{t('planner.sequence')}</span>
                    <Navigation size={14} color="#fbbf24" />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {simulation.rotation_schedule.length === 0 ? (
                      <div className="card-block" style={{ fontSize: '0.82rem', color: '#fca5a5' }}>
                        No paddock provides 1 full grazing day under current stocking load (total zone reserve: {simulation.total_usable_exact_hours ?? 0} hours).
                      </div>
                    ) : (
                      simulation.rotation_schedule.map(step => (
                        <div
                          key={step.paddock_id}
                          className="card-block"
                          style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                        >
                          <div>
                            <strong>#{step.step} {step.name}</strong>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              {step.area_ha} {t('vf.ha')} · {step.usable_forage_kg.toLocaleString()} {t('planner.kgDm')} · {t('planner.restAfter').replace('{n}', String(step.rest_days_after))}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                            <div style={{ color: '#fbbf24', fontWeight: 700 }}>{step.day_window.replace(/^Day/, t('planner.day'))}</div>
                            <div style={{ fontSize: '0.72rem', color: '#6ee7b7' }}>{step.sustainable_days} {t('planner.days')}</div>
                          </div>
                        </div>
                      ))
                    )}

                    {(simulation.excluded_paddocks?.length ?? 0) > 0 && (
                      <div className="card-block" style={{ padding: '10px 12px', borderColor: 'rgba(248, 113, 113, 0.35)' }}>
                        <div style={{ fontSize: '0.73rem', color: '#fca5a5', fontWeight: 700, marginBottom: 4 }}>
                          Excluded from Multi-Day Rotation (&lt; 1 full grazing day)
                        </div>
                        {simulation.excluded_paddocks!.map((ex) => (
                          <div key={ex.paddock_id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--text-secondary)', paddingTop: 3 }}>
                            <span>{ex.name} ({Math.round(ex.usable_forage_kg).toLocaleString()} kg)</span>
                            <span style={{ fontFamily: 'var(--font-mono)', color: '#fca5a5' }}>0d ({ex.exact_hours} h)</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </motion.section>

          {/* Right: Economics & Feed Cost Savings Calculator */}
          <motion.section className="glass-surface" style={{ padding: 20 }} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
            <div className="section-label">
              <span>{t('planner.econTitle')}</span>
              <DollarSign size={14} color="#34d399" />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: 6 }}>
              <span>{t('planner.hayBench')}</span>
              <strong style={{ fontFamily: 'var(--font-mono)', color: '#6ee7b7' }}>${hayPrice}/ton DM</strong>
            </div>
            <input
              type="range"
              className="ag-slider"
              data-testid="hay-price-slider"
              min={80}
              max={280}
              step={5}
              value={hayPrice}
              onChange={e => setHayPrice(Number(e.target.value))}
            />

            {slotErrors.economics && (
              <div className="status-banner overgrazing_alert" style={{ marginTop: 12, justifyContent: 'space-between' }}>
                <span>{slotErrors.economics}</span>
                <button type="button" className="btn-secondary" onClick={() => retrySlot('economics')}>
                  {t('common.retry')}
                </button>
              </div>
            )}

            {economics && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 14 }} data-testid="economics-results">
                <div className="card-block" style={{ background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.16), rgba(11, 18, 14, 0.72))' }}>
                  <div className="metric-chip-lbl">{t('planner.fodderSavings')}</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.9rem', fontWeight: 700, color: '#6ee7b7', margin: '4px 0' }}>
                    ${economics.monthly_hay_saved_usd.toLocaleString()} USD
                  </div>
                  <div style={{ fontSize: '0.82rem', color: '#d1fae5' }}>
                    ≈ {economics.monthly_hay_saved_uzs.toLocaleString()} {t('planner.savedVsHay')}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('planner.dailyFeedValue')}</div>
                    <div className="metric-chip-val">${economics.daily_feed_replacement_usd}/day</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('planner.regrowth')}</div>
                    <div className="metric-chip-val" style={{ color: '#fbbf24' }}>
                      +${economics.rotational_regrowth_dividend_usd.toLocaleString()}
                    </div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('planner.usableAsset')}</div>
                    <div className="metric-chip-val">${economics.total_usable_forage_value_usd.toLocaleString()}</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('planner.riskPenalty')}</div>
                    <div className="metric-chip-val" style={{ color: economics.avoidable_degradation_risk_usd > 0 ? '#f87171' : '#34d399' }}>
                      ${economics.avoidable_degradation_risk_usd.toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Live Open-Meteo Hydrology Table */}
            <div style={{ marginTop: 18 }}>
              <div className="section-label">
                <span>{t('planner.etTitle')}</span>
                <span className="badge-live">{t('common.liveApi')}</span>
              </div>
              {soilWeather?.ok ? (
                <>
                  <div style={{ display: 'flex', gap: 14, fontSize: '0.8rem', marginBottom: 10 }}>
                    <span><Droplets size={13} color="#38bdf8" /> {t('planner.soilDepth')}: <strong>{soilWeather.soil_moisture_0_7cm_m3} m³/m³</strong></span>
                    <span><ThermometerSun size={13} color="#fbbf24" /> {t('planner.et0')}: <strong>{soilWeather.mean_et0_mm_day} mm/d</strong></span>
                    <span><CloudRain size={13} color="#6ee7b7" /> {t('planner.rain5d')}: <strong>{soilWeather.forecast_precip_5d_mm} mm</strong></span>
                  </div>
                  <div style={{ maxHeight: 160, overflowY: 'auto', display: 'grid', gap: 5 }}>
                    {soilWeather.series.slice(-6).map(day => (
                      <div
                        key={day.date}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 1fr 1fr 1fr',
                          fontSize: '0.74rem',
                          fontFamily: 'var(--font-mono)',
                          background: 'rgba(11,18,14,0.6)',
                          padding: '6px 10px',
                          borderRadius: 8,
                        }}
                      >
                        <span>{day.date}</span>
                        <span style={{ color: '#fbbf24' }}>ET0 {day.et0_mm ?? '—'}</span>
                        <span style={{ color: '#38bdf8' }}>{day.precip_mm ?? 0} mm</span>
                        <span>{day.temp_max_c ?? '—'}°C</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : slotErrors.soil ? (
                <div className="status-banner caution" style={{ justifyContent: 'space-between' }}>
                  <span>{slotErrors.soil}</span>
                  <button type="button" className="btn-secondary" onClick={() => retrySlot('soil')}>
                    {t('common.retry')}
                  </button>
                </div>
              ) : (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{t('planner.noSoil')}</div>
              )}
            </div>

            {glofas && (
              <div className="glass-surface" data-testid="planner-glofas-card" style={{ padding: 20 }}>
                <div className="section-label">
                  <span>{t('planner.glofasTitle')}</span>
                  <Waves size={15} color="#38bdf8" />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10, marginTop: 12 }}>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('planner.glofasCurrent')}</div>
                    <div className="metric-chip-val" style={{ color: '#38bdf8' }}>
                      {glofas.current_m3s.toFixed(1)} m³/s
                    </div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('planner.glofasPeak')}</div>
                    <div className="metric-chip-val" style={{ color: glofas.status === 'flood_watch' ? '#fbbf24' : '#e2e8f0' }}>
                      {glofas.peak_10d_m3s.toFixed(1)} m³/s
                    </div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('planner.glofasAnomaly')}</div>
                    <div className="metric-chip-val" style={{ color: glofas.anomaly_pct < -25 ? '#f87171' : '#6ee7b7' }}>
                      {glofas.anomaly_pct > 0 ? `+${glofas.anomaly_pct}%` : `${glofas.anomaly_pct}%`}
                    </div>
                  </div>
                </div>
                <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                  <span>{glofas.source}</span>
                  <span style={{ color: glofas.status === 'flood_watch' ? '#fbbf24' : '#38bdf8', fontWeight: 600, textTransform: 'uppercase' }}>
                    {glofas.status.replace('_', ' ')}
                  </span>
                </div>
              </div>
            )}

            {selectedDetail && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ flex: 1, justifyContent: 'center', minWidth: 140 }}
                  onClick={() => openOfficialAuditPdf(selectedDetail, simulation, soilWeather, prefs.uzsPerUsd, prefs.lang)}
                >
                  <FileText size={15} /> {t('v10.pdfBtn')}
                </button>
                {simulation && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ justifyContent: 'center' }}
                    onClick={() => exportPaddockScheduleCsv(selectedDetail, simulation, prefs.lang)}
                  >
                    <FileSpreadsheet size={15} color="#6ee7b7" /> CSV
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ flex: 1, justifyContent: 'center', minWidth: 120 }}
                  onClick={() => exportPasturePassport('html', selectedDetail, simulation, soilWeather)}
                >
                  <Download size={15} /> {t('planner.dlHtml')}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ flex: 1, justifyContent: 'center', minWidth: 100 }}
                  onClick={() => exportPasturePassport('md', selectedDetail, simulation, soilWeather)}
                >
                  <Download size={15} /> {t('planner.dlMd')}
                </button>
              </div>
            )}
          </motion.section>
        </div>
      </div>
    </div>
  )
}
