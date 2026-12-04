import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowRightLeft, Compass, FileSpreadsheet, Map as MapIcon } from 'lucide-react'
import { exportNationalPasturesCsv } from '../lib/exportCsv'
import { formatConditionLabel, formatSourceKind, formatWaterStatus } from '../lib/formatLabels'
import { usePrefs } from '../lib/prefs'
import { useApp } from '../lib/store'

export function ComparePage() {
  const navigate = useNavigate()
  const { prefs, t, monthName } = usePrefs()
  const { index, selectedId, selectPasture, compareTargetId, setCompareTargetId, compareResult: result, monthIndex, setFieldMode, slotErrors, retrySlot } = useApp()
  const [sortBy, setSortBy] = useState<'ndvi' | 'forage' | 'risk'>('ndvi')

  const compareResult = result?.a.pasture_id === selectedId && result.b.pasture_id === compareTargetId && result.month_index === monthIndex ? result : null

  const sorted = [...(index?.pastures ?? [])].sort((a, b) => {
    if (sortBy === 'forage') return b.usable_forage_kg - a.usable_forage_kg
    if (sortBy === 'risk') return b.degradation_pressure - a.degradation_pressure
    return b.ndvi - a.ndvi
  })

  return (
    <div className="page-shell" data-testid="compare-page">
      <div className="page-container">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <span className="badge-neutral">{monthName(monthIndex)}</span>
            <h1 className="serif-h2" style={{ fontSize: 'clamp(1.9rem, 3.2vw, 2.7rem)', marginTop: 8 }}>
              {t('extra.compareTitle')}
            </h1>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => index && exportNationalPasturesCsv(index.pastures, monthName(monthIndex), prefs.lang)}
          >
            <FileSpreadsheet size={15} /> {t('v10.csvAll')}
          </button>
        </motion.div>

        {/* Side-by-Side Comparison */}
        <section className="glass-surface" style={{ padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <ArrowRightLeft size={18} color="#6ee7b7" />
            <strong>{t('extra.compareTitle')} ({monthName(monthIndex)})</strong>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 12, marginBottom: 14 }}>
            <div>
              <label style={{ fontSize: '0.73rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('common.zone')} A</label>
              <select
                value={selectedId}
                onChange={e => selectPasture(e.target.value, false)}
                style={{ width: '100%', padding: 9, borderRadius: 10, background: 'var(--bg-deep)', border: '1px solid var(--border-strong)' }}
              >
                {index?.pastures.map(p => <option key={p.id} value={p.id}>{p.name} ({p.province})</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: '0.73rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('common.zone')} B</label>
              <select
                value={compareTargetId}
                onChange={e => setCompareTargetId(e.target.value)}
                style={{ width: '100%', padding: 9, borderRadius: 10, background: 'var(--bg-deep)', border: '1px solid var(--border-strong)' }}
              >
                {index?.pastures.map(p => <option key={p.id} value={p.id}>{p.name} ({p.province})</option>)}
              </select>
            </div>
          </div>

          {slotErrors.compare && (
            <div className="status-banner overgrazing_alert" style={{ marginBottom: 14, justifyContent: 'space-between' }}>
              <span>{slotErrors.compare}</span>
              <button type="button" className="btn-secondary" onClick={() => retrySlot('compare')}>
                {t('common.retry')}
              </button>
            </div>
          )}

          {compareResult && (
            <>
              <div className="status-banner optimal" style={{ marginBottom: 14 }}>
                <div>
                  {compareResult.ndvi_diff === 0 ? t('atlas.sameNdvi') : t('atlas.higherNdvi', { name: compareResult.healthier_pasture, delta: Math.abs(compareResult.ndvi_diff).toFixed(2) })}
                </div>
              </div>
              <div data-testid="compare-cards" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 14 }}>
                {[compareResult.a, compareResult.b].map(item => {
                  const nw = item.nearest_water
                  const dryW = item.nearest_dry_water
                  const waterDesc = nw
                    ? `${nw.name} (${nw.distance_km} km, ${formatWaterStatus(nw.seasonality ?? nw.status, prefs.lang)}${nw.observed_date ? `, ${nw.observed_date}` : ''})`
                    : item.water_availability_status === 'only_dry_sources' && dryW
                      ? t('compare.dryWater', { name: dryW.name, km: dryW.distance_km })
                      : t('compare.noWater')
                  return (
                  <div key={item.pasture_id} className="card-block">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <div style={{ fontSize: '0.73rem', color: '#6ee7b7', fontWeight: 700 }}>{item.province}</div>
                      <span className={item.dataset_status === 'demo' ? 'badge-demo' : 'badge-live'} style={{ fontSize: '0.66rem' }}>
                        {formatSourceKind(item.provenance?.source_kind || item.dataset_status, prefs.lang)}
                      </span>
                    </div>
                    <h3 style={{ margin: '4px 0 10px', fontSize: '1.15rem' }}>{item.name}</h3>
                    <div style={{ display: 'grid', gap: 6, fontSize: '0.82rem' }}>
                      <div>NDVI: <strong style={{ fontFamily: 'var(--font-mono)' }}>{item.ndvi.toFixed(2)}</strong> ({formatConditionLabel(item.condition, prefs.lang)})</div>
                      <div>{t('atlas.forage')}: <strong>{item.usable_forage_kg.toLocaleString()} kg DM</strong></div>
                      <div>{t('atlas.areaElev')}: <strong>{item.area_ha.toLocaleString()} ha · {item.elevation_m} m</strong></div>
                      <div>{t('atlas.risk')}: <strong>{item.degradation_pressure}/100</strong></div>
                      <div>{t('atlas.water')}: <strong>{waterDesc}</strong></div>
                    </div>
                  </div>
                  )
                })}
              </div>
            </>
          )}
        </section>

        {/* Full 24-Zone National Ranking Table */}
        <section className="glass-surface" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
            <strong>{t('compare.allZones').replace('{n}', String(sorted.length))}</strong>
            <div className="segmented">
              <button type="button" className={sortBy === 'ndvi' ? 'active' : ''} onClick={() => setSortBy('ndvi')}>{t('atlas.highNdvi')}</button>
              <button type="button" className={sortBy === 'forage' ? 'active' : ''} onClick={() => setSortBy('forage')}>{t('atlas.mostForage')}</button>
              <button type="button" className={sortBy === 'risk' ? 'active' : ''} onClick={() => setSortBy('risk')}>{t('atlas.highRisk')}</button>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '8px 6px' }}>{t('compare.zoneCol')}</th>
                  <th style={{ padding: '8px 6px' }}>{t('atlas.province')}</th>
                  <th style={{ padding: '8px 6px' }}>{t('atlas.elevation')}</th>
                  <th style={{ padding: '8px 6px' }}>NDVI</th>
                  <th style={{ padding: '8px 6px' }}>{t('atlas.forage')}</th>
                  <th style={{ padding: '8px 6px' }}>{t('atlas.risk')}</th>
                  <th style={{ padding: '8px 6px' }}>{t('atlas.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map(p => (
                  <tr key={p.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                    <td style={{ padding: '10px 6px', fontWeight: 600 }}>{p.name}</td>
                    <td style={{ padding: '10px 6px', color: 'var(--text-secondary)' }}>{p.province}</td>
                    <td style={{ padding: '10px 6px', fontFamily: 'var(--font-mono)' }}>{p.elevation_m}m</td>
                    <td style={{ padding: '10px 6px', fontFamily: 'var(--font-mono)', color: p.ndvi >= 0.45 ? '#34d399' : '#fbbf24' }}>
                      {p.ndvi.toFixed(2)}
                    </td>
                    <td style={{ padding: '10px 6px', fontFamily: 'var(--font-mono)' }}>{p.usable_forage_kg.toLocaleString()} kg</td>
                    <td style={{ padding: '10px 6px', fontFamily: 'var(--font-mono)', color: p.degradation_pressure > 60 ? '#f87171' : '#a7beb0' }}>
                      {p.degradation_pressure}/100
                    </td>
                    <td style={{ padding: '10px 6px', display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                        onClick={() => { selectPasture(p.id, true); navigate('/map') }}
                      >
                        <MapIcon size={12} /> {t('nav.map')}
                      </button>
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                        onClick={() => { selectPasture(p.id, false); setFieldMode('roam'); navigate('/field') }}
                      >
                        <Compass size={12} /> 360°
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}
