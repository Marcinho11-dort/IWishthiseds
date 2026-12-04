import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, BookOpen, TrendingDown } from 'lucide-react'
import { api, type PasturesIndexResponse } from '../lib/api'
import { formatWaterStatus } from '../lib/formatLabels'
import { useApp } from '../lib/store'
import { usePrefs } from '../lib/prefs'
import { FieldNotebook } from '../components/FieldNotebook'
import './conditions.css'
import { asset } from '../lib/asset'

interface Reading {
  month: number
  current: PasturesIndexResponse | null
  previous: PasturesIndexResponse | null
}

export function ConditionsPage() {
  const { index, monthIndex, setMonthIndex, selectedId, selectPasture, setPlayingSeason } = useApp()
  const { prefs, t, monthName } = usePrefs()
  const [reading, setReading] = useState<Reading | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [declinesOnly, setDeclinesOnly] = useState(false)
  const notebook = useRef<HTMLElement>(null)
  const previousMonth = (monthIndex + 11) % 12

  useEffect(() => {
    let active = true
    const load = (month: number) => api.pastures(month).then(r => r.ok && r.month_index === month ? r : null).catch(() => null)
    void Promise.all([load(monthIndex), load(previousMonth)]).then(([current, previous]) => {
      if (active) setReading({ month: monthIndex, current, previous: previous?.version === current?.version && previous?.status === current?.status ? previous : null })
    })
    return () => { active = false }
  }, [monthIndex, previousMonth, attempt])

  const result = reading?.month === monthIndex ? reading : null
  const current = result?.current
  const previous = new Map(result?.previous?.pastures.map(p => [p.id, p.ndvi]))
  const rows = (current?.pastures ?? []).map(p => {
    const before = previous.get(p.id)
    const delta = typeof before === 'number' && Number.isFinite(before) && Number.isFinite(p.ndvi) ? Math.round((p.ndvi - before) * 1000) / 1000 : null
    return { p, delta }
  }).sort((a, b) => (a.delta ?? Infinity) - (b.delta ?? Infinity) || a.p.name.localeCompare(b.p.name))
  const declining = rows.filter(r => r.delta !== null && r.delta < 0)
  const visible = declinesOnly ? declining : rows
  const catalog = current ?? index
  const selected = catalog?.pastures.find(p => p.id === selectedId)
  const incomplete = rows.some(r => r.delta === null)
  function retry() {
    setReading(null)
    setAttempt(n => n + 1)
  }
  function openNotebook(id: string) {
    selectPasture(id, false)
    notebook.current?.focus({ preventScroll: true })
    notebook.current?.scrollIntoView({ block: 'start' })
  }
  return <div className="condition-page">
    <header className="condition-mast">
      {selected?.panorama && <img src={asset(selected.panorama)} alt="" />}
      <div><h1>{t('conditions.title')}</h1><p>{t('conditions.lead')}</p></div>
    </header>
    <div className="condition-layout">
      <section className="condition-board" aria-labelledby="priority-heading">
        <div className="condition-section-title"><TrendingDown size={23} /><h2 id="priority-heading">{t('conditions.rank')}</h2></div>
        <p>{t('conditions.method')}</p>
        <div className="condition-tools">
          <label>{t('conditions.month')}<select value={monthIndex} onChange={e => { setPlayingSeason(false); setMonthIndex(Number(e.target.value)) }}>
            {Array.from({ length: 12 }, (_, m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </select></label>
          {current && <small>{t(current.status === 'demo' ? 'conditions.demo' : 'conditions.import')} · {current.version}</small>}
        </div>
        <div className="condition-tabs">
          <button type="button" aria-pressed={!declinesOnly} onClick={() => setDeclinesOnly(false)}>{t('conditions.all')}{current && ' · ' + rows.length}</button>
          <button type="button" aria-pressed={declinesOnly} onClick={() => setDeclinesOnly(true)}>{t('conditions.down')}{current && !incomplete && ' · ' + declining.length}</button>
        </div>
        {!result && <p role="status">{t('conditions.loading')}</p>}
        {result && (!current || incomplete) && <p role="status">{t(current ? 'conditions.missing' : 'conditions.failed')} <button type="button" className="btn-secondary" onClick={retry}>{t('conditions.retry')}</button></p>}
        {current && <table className="condition-table">
          <thead><tr><th scope="col">{t('conditions.zone')}</th><th scope="col">NDVI<br />{monthName(monthIndex)}</th>
            <th scope="col">{t('conditions.delta')}<br />{monthName(previousMonth)} → {monthName(monthIndex)}</th></tr></thead>
          <tbody>{visible.map(({ p, delta }) => <tr key={p.id} data-selected={p.id === selectedId}>
            <th scope="row"><button type="button" aria-label={t('conditions.choose', { name: p.name })} onClick={() => openNotebook(p.id)}>
              <strong>{p.name}</strong><small>{p.province}</small></button></th>
            <td>{p.ndvi.toFixed(3)}</td><td data-falling={delta !== null && delta < 0}>{delta === null ? '—' : (delta > 0 ? '+' : '') + delta.toFixed(3)}</td>
          </tr>)}</tbody>
        </table>}
        {current && !visible.length && !incomplete && <p role="status">{t('conditions.empty')}</p>}
      </section>
      <section className="condition-notebook" ref={notebook} tabIndex={-1} aria-labelledby="notebook-heading">
        <div className="condition-section-title"><BookOpen size={22} /><h2 id="notebook-heading">{t('conditions.diary')}</h2></div>
        {catalog && selected && <>
          <label>{t('conditions.zone')}<select value={selectedId} onChange={e => selectPasture(e.target.value, false)}>
            {catalog.pastures.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></label>
          <div
            role="note"
            className={`status-banner ${selected.nearest_water_km === null ? 'overgrazing_alert' : 'optimal'}`}
            style={{ margin: '8px 0 4px', padding: '7px 10px', fontSize: '0.76rem' }}
          >
            <span>
              {selected.nearest_water_km !== null
                ? `${t('map.waterDist')}: ${selected.nearest_water_km} km (${formatWaterStatus(selected.water_availability_status ?? 'available', prefs.lang)})`
                : selected.water_availability_status === 'only_dry_sources'
                  ? t('water.onlyDry')
                  : t('water.noPotable')}
              {selected.provenance?.ndvi_curve_is_synthesized ? ` · ${t('prov.syntheticCurve')}` : ''}
            </span>
          </div>
          <FieldNotebook key={JSON.stringify([catalog.version, selectedId])} zone={selectedId} name={selected.name} version={catalog.version} />
          <Link className="condition-plan" to="/planner">{t('conditions.planner')} <ArrowUpRight size={17} /></Link>
        </>}
      </section>
    </div>
  </div>
}
