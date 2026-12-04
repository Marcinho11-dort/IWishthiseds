import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Camera, ChevronDown, ChevronLeft, ChevronRight, Crosshair, MapPin } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { NdviSparkline } from './NdviSparkline'
import { useApp } from '../lib/store'
import { usePrefs } from '../lib/prefs'
import { asset } from '../lib/asset'
import { fitBoundaryToSvg } from '../lib/uzbekistanMap'

const formatCoordinate = (n: number, positive: string, negative: string) =>
  `${Math.abs(n).toFixed(2)}°${n >= 0 ? positive : negative}`

export function AtlasCover({ ready }: { ready: boolean }) {
  const { index, selectedId, selectedDetail, selectPasture, setFieldMode, monthIndex, setMonthIndex } = useApp()
  const { t, monthName, prefs } = usePrefs()
  const navigate = useNavigate()
  const stations = index?.pastures ?? []
  const position = stations.findIndex(p => p.id === selectedId)
  const station = stations[position]
  const [failedPhoto, setFailedPhoto] = useState('')
  const photo = asset(station?.panorama)
  const changingMonth = Boolean(index && index.month_index !== monthIndex)
  const [photoVisible, setPhotoVisible] = useState(true)
  const [cover, setCover] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!cover) return
    const observer = new IntersectionObserver(([entry]) => setPhotoVisible(entry.isIntersecting))
    observer.observe(cover)
    return () => observer.disconnect()
  }, [cover])

  function step(direction: number) {
    const next = stations[(position + direction + stations.length) % stations.length]
    if (next) selectPasture(next.id, false)
  }
  function open(route: '/map' | '/field') {
    if (!station) return
    selectPasture(station.id, route === '/map')
    if (route === '/field') setFieldMode('roam')
    navigate(route)
  }

  const boundary = useMemo(() => {
    const rings = index?.country.border_rings?.length
      ? index.country.border_rings
      : index?.country.border_ring?.length ? [index.country.border_ring] : []
    return fitBoundaryToSvg(rings, 254, 173, 9)
  }, [index?.country.border_ring, index?.country.border_rings])
  const pin = station && boundary.project(station.center)
  const outline = boundary.path
  return (
    <section ref={setCover} className="atlas-cover" data-ready={ready} data-visible={photoVisible} data-testid="atlas-cover">
      <div className="atlas-landscape" aria-hidden="true">
        {photo && failedPhoto !== photo && <img key={photo} src={photo} alt="" fetchPriority="high" onError={() => setFailedPhoto(photo)} />}
      </div>
      <div className="atlas-haze" aria-hidden="true" />
      <div className="atlas-cover-inside">
        <div className="atlas-cover-top">
          <div className="atlas-imprint"><i /> {t('atlas.eyebrow')}</div>
          <span className="atlas-position">{station && <><Crosshair size={14} /> {formatCoordinate(station.center[1], 'N', 'S')} &nbsp; {formatCoordinate(station.center[0], 'E', 'W')}</>}</span>
        </div>
        <div className="atlas-composition">
          <div className="atlas-type">
            <h1><span><b>{t('atlas.title1')}</b></span><span><em>{t('atlas.title2')}</em></span></h1>
            <p>{t('atlas.lead')}</p>
            <div className="atlas-actions">
              <button type="button" disabled={!station} onClick={() => open('/map')} data-testid="cta-open-map">{t('home.ctaMap')} <ArrowUpRight size={18} /></button>
              <button type="button" disabled={!station?.panorama} onClick={() => open('/field')} data-testid="cta-open-field"><Camera size={16} /> {t('home.cta360')}</button>
            </div>
          </div>
          {outline && <div className="atlas-locator" aria-hidden="true">
            <svg viewBox="0 0 254 173" fill="none">
              <defs><pattern id="atlas-crosses" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M8 10h4m-2-2v4" stroke="currentColor" opacity=".34" strokeWidth=".6" /></pattern>
                <clipPath id="atlas-country"><path d={outline} clipRule="evenodd" /></clipPath>
                <linearGradient id="atlas-swath"><stop stopColor="#d6f6a5" stopOpacity="0" /><stop offset="1" stopColor="#d6f6a5" stopOpacity=".32" /></linearGradient>
              </defs>
              <rect width="254" height="173" fill="url(#atlas-crosses)" />
              <path d={outline} fill="#cdebc6" fillOpacity=".08" fillRule="evenodd" stroke="currentColor" strokeWidth="1.2" />
              <g clipPath="url(#atlas-country)"><g className="atlas-map-sweep"><rect x="-52" width="52" height="173" fill="url(#atlas-swath)" /><path d="M0 0v173" stroke="#d6f6a5" strokeWidth=".8" /></g></g>
              {stations.map(p => { const [x, y] = boundary.project(p.center); return <circle key={p.id} cx={x} cy={y} r="1.6" fill="currentColor" /> })}
              {pin && <g key={station.id} transform={`translate(${pin[0]} ${pin[1]})`}>
                <path d="M-22 0h15m14 0h15M0-22v15m0 14v15" stroke="#d2ff85" strokeWidth=".7" />
                <circle className="atlas-pin-ring" r="7" stroke="#d2ff85" /><circle r="3.5" fill="#d2ff85" />
              </g>}
            </svg>
          </div>}
        </div>
        <div className="atlas-console">
          <div className="atlas-station">
            <label htmlFor="atlas-zone"><MapPin size={12} /> {t('atlas.station')}</label>
            <div className="atlas-zone-row">
              <div className="atlas-select-wrap"><select id="atlas-zone" value={station?.id ?? ''} disabled={!station} onChange={e => selectPasture(e.target.value, false)}>
                {!station && <option value="">—</option>}
                {stations.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select><ChevronDown size={15} /></div>
              <div className="atlas-arrows">
                <button aria-label={t('atlas.previous')} disabled={stations.length < 2} onClick={() => step(-1)}><ChevronLeft size={17} /></button>
                <button aria-label={t('atlas.next')} disabled={stations.length < 2} onClick={() => step(1)}><ChevronRight size={17} /></button>
              </div>
            </div>
            <small>{station?.province ?? '—'}</small>
          </div>
          <div className="atlas-reading"><span>NDVI</span><strong>{station && !changingMonth ? station.ndvi.toFixed(2) : '—'}</strong>
            {selectedDetail?.pasture_id === selectedId && <div className="atlas-curve" role="img" aria-label={t('atlas.curve')}>
              <NdviSparkline values={selectedDetail.ndvi_by_month} activeMonth={monthIndex} />
            </div>}
          </div>
          <div className="atlas-reading"><span>{t('atlas.elevation')}</span><strong>{station ? station.elevation_m.toLocaleString(prefs.lang) : '—'} <small>m</small></strong></div>
          <div className="atlas-month"><label htmlFor="atlas-month">{t('atlas.month')}</label>
            <div className="atlas-select-wrap"><select id="atlas-month" value={monthIndex} disabled={!index} onChange={e => setMonthIndex(Number(e.target.value))}>
              {index?.months.map((_, i) => <option value={i} key={i}>{monthName(i)}</option>)}
            </select><ChevronDown size={14} /></div>
            {index && <small>{t(index.status === 'demo' ? 'atlas.baseline' : 'atlas.imported')}</small>}
          </div>
        </div>
      </div>
      {ready && <div className="atlas-aperture" aria-hidden="true"><i /><i /><i /></div>}
    </section>
  )
}
