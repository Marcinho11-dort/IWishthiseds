import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Bell,
  Calculator,
  Flame,
  History,
  Send,
  SignalZero,
  Smartphone,
  Wind,
} from 'lucide-react'
import { api, type PastureSnapshot, type UssdSmsResult, type WildfireRadarResult } from '../lib/api'
import { usePrefs } from '../lib/prefs'

/* ---- 1. LIVE STEPPE WILDFIRE & DRY-FUEL EARLY WARNING RADAR ---- */
export function WildfireRadarPanel({
  pastureId,
  pastureName,
  onSendTelegram,
}: {
  pastureId: string
  pastureName: string
  onSendTelegram?: (msg: string) => void
}) {
  const { prefs, t } = usePrefs()
  const [data, setData] = useState<WildfireRadarResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [dispatching, setDispatching] = useState(false)
  const [dispatchStatus, setDispatchStatus] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void api.wildfire(pastureId)
      .then((r) => {
        if (alive) {
          setData(r)
          setLoading(false)
        }
      })
      .catch(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [pastureId])

  const series = data?.series_72h ?? []
  const maxFwi = Math.max(40, ...series.map((s) => s.fwi))

  const riskColor =
    data?.risk_tier === 'EXTREME_STEPPE_FIRE'
      ? '#d95d4a'
      : data?.risk_tier === 'HIGH_IGNITION_RISK'
        ? '#d89b3c'
        : data?.risk_tier === 'MODERATE_DRY_FUEL'
          ? '#4b9ce2'
          : '#2fb880'

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 18 }} data-testid="hub-panel-fire">
      <div className="spotlight-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Flame size={17} color={riskColor} />
            <h2 className="serif-h2" style={{ fontSize: '1.22rem' }}>
              {t('hub.fire.title')}
            </h2>
          </div>
          <span className={data?.live ? 'badge-live' : 'badge-demo'}>
            {data?.live ? t('hub.fire.liveFwi') : loading ? t('common.loading') : t('hub.fire.baseline')}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          <div className="metric-chip">
            <div className="metric-chip-lbl">{t('hub.fire.peakFwi')}</div>
            <div className="metric-chip-val" style={{ color: riskColor }}>{data?.peak_72h_fwi ?? '—'}</div>
          </div>
          <div className="metric-chip">
            <div className="metric-chip-lbl">{t('hub.fire.dryFuel')}</div>
            <div className="metric-chip-val">{data ? `${data.dry_fuel_kg_ha} kg/ha` : '—'}</div>
          </div>
          <div className="metric-chip">
            <div className="metric-chip-lbl">{t('hub.fire.peakGust')}</div>
            <div className="metric-chip-val" style={{ color: 'var(--river)' }}>
              {data ? `${data.peak_wind_kmh} km/h` : '—'}
            </div>
          </div>
        </div>

        {/* Accessible 72-Hour FWI Bar Chart (zero baseline, direct labels per data-visualization skill) */}
        <div className="card-block" style={{ padding: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.73rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
            <span>{t('hub.fire.scale')}</span>
            <span style={{ fontFamily: 'var(--font-mono)', color: riskColor }}>
              {data?.risk_tier.replace(/_/g, ' ') ?? '—'}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 112, borderBottom: '1px solid var(--border-subtle)', paddingBottom: 4 }}>
            {series.slice(0, 24).map((pt) => {
              const pct = Math.max(4, Math.round((pt.fwi / maxFwi) * 100))
              const col = pt.fwi >= 42 ? '#d95d4a' : pt.fwi >= 26 ? '#d89b3c' : pt.fwi >= 14 ? '#4b9ce2' : '#2fb880'
              return (
                <div
                  key={pt.time}
                  title={`${pt.time}: FWI ${pt.fwi} · ${pt.temp_c}°C · RH ${pt.rh_pct}% · Wind ${pt.wind_kmh} km/h`}
                  style={{
                    flex: 1,
                    height: `${pct}%`,
                    background: col,
                    borderRadius: '3px 3px 0 0',
                    minWidth: 4,
                  }}
                />
              )
            })}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: 4 }}>
            <span>{t('hub.fire.now')}</span>
            <span>+24h</span>
            <span>+48h</span>
            <span>+72h</span>
          </div>
        </div>

        {data && (
          <div className={`status-banner ${data.peak_72h_fwi >= 26 ? 'overgrazing_alert' : 'optimal'}`}>
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>{t('hub.fire.protocol')}:</strong> {data.recommended_action}
            </div>
          </div>
        )}
      </div>

      {/* Wind Spread Compass Rose + LIVE NASA FIRMS NOAA-20 VIIRS Satellite Thermal Feed */}
      <div className="spotlight-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Wind size={16} color="var(--wheat)" />
              <strong style={{ fontSize: '0.96rem' }}>{t('hub.fire.windTitle')}</strong>
            </div>
            <span className={data?.firms_live ? 'badge-live' : 'badge-neutral'} data-testid="firms-live-badge">
              {data?.firms_live ? `${t('hub.fire.firmsLive')} (${data.firms_national_count ?? data.firms_hotspots.length})` : t('hub.fire.firmsReady')}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
            <svg viewBox="0 0 150 150" style={{ width: 132, height: 132, flexShrink: 0 }}>
              <circle cx={75} cy={75} r={62} fill="var(--bg-deep)" stroke="var(--border-strong)" strokeWidth={1.2} />
              <circle cx={75} cy={75} r={38} fill="none" stroke="var(--border-subtle)" strokeDasharray="3 3" />
              <text x={75} y={24} textAnchor="middle" fontSize="10" fill="#d89b3c" fontFamily="IBM Plex Mono">N</text>
              <text x={130} y={79} textAnchor="middle" fontSize="10" fill="#a1a9b5" fontFamily="IBM Plex Mono">E</text>
              <text x={75} y={136} textAnchor="middle" fontSize="10" fill="#a1a9b5" fontFamily="IBM Plex Mono">S</text>
              <text x={20} y={79} textAnchor="middle" fontSize="10" fill="#a1a9b5" fontFamily="IBM Plex Mono">W</text>
              <g transform={`translate(75,75) rotate(${data?.spread_toward_deg ?? 105})`}>
                <path d="M 0 0 L -16 -52 A 54 54 0 0 1 16 -52 Z" fill="rgba(217, 93, 74, 0.3)" stroke="#d95d4a" strokeWidth={1.3} />
                <line x1={0} y1={0} x2={0} y2={-54} stroke="#d95d4a" strokeWidth={2} />
              </g>
              <circle cx={75} cy={75} r={4.5} fill="#f2f0ea" />
            </svg>

            <div style={{ flex: 1, minWidth: 160, fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div>{t('hub.fire.windDesc', { from: data?.wind_from_deg ?? 285, to: data?.spread_toward_deg ?? 105 })}</div>
              <div style={{ color: 'var(--wheat)', fontWeight: 600 }}>
                {t('hub.fire.curing', { pct: data?.dry_cure_pct ?? 55 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: data?.firms_live ? 'var(--meadow-bright)' : 'var(--text-muted)' }}>
                {data?.firms_live
                  ? (data.firms_hotspots.length > 0
                    ? t('hub.fire.firmsCount', { nat: data.firms_national_count ?? data.firms_hotspots.length, near: data.firms_hotspots.length })
                    : t('hub.fire.firmsZero'))
                  : t('common.loading')}
              </div>
            </div>
          </div>

          {/* Live NASA FIRMS NOAA-20 VIIRS Nearest Thermal Detections Table */}
          {data?.firms_live && data.firms_hotspots.length > 0 && (
            <div className="ai-md-table-wrap" data-testid="firms-hotspots-table" style={{ maxHeight: 156, overflowY: 'auto' }}>
              <table className="ai-md-table">
                <thead>
                  <tr>
                    <th>{t('hub.fire.colDate')}</th>
                    <th>{t('hub.fire.colDist')}</th>
                    <th>{t('hub.fire.colFrp')}</th>
                    <th>{t('hub.fire.colCoords')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.firms_hotspots.slice(0, 5).map((h, i) => (
                    <tr key={`${h.lat}-${h.lon}-${i}`}>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>{h.date}</td>
                      <td style={{ fontFamily: 'var(--font-mono)', color: h.distance_km < 50 ? '#fb923c' : 'var(--text-primary)' }}>
                        {h.distance_km} km
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', color: '#fbbf24' }}>{h.frp_mw} MW</td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                        {h.lat.toFixed(3)}°N, {h.lon.toFixed(3)}°E
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="button"
            className="btn-primary"
            data-testid="btn-hub-firms-broadcast"
            disabled={dispatching}
            onClick={async () => {
              setDispatching(true)
              setDispatchStatus(null)
              try {
                const res = await api.firmsAlertDispatch({
                  radius_km: 60,
                  min_frp_mw: 5,
                  lang: prefs.lang,
                  pasture_id: pastureId,
                })
                setDispatchStatus(
                  res.ok
                    ? t('v10.firmsSentOk', { sent: res.sent_count, threats: res.threat_count })
                    : (res.error || 'Dispatch error'),
                )
              } catch (e) {
                setDispatchStatus(String(e))
              } finally {
                setDispatching(false)
              }
            }}
          >
            <Send size={14} /> {dispatching ? t('v10.firmsDispatching') : t('v10.firmsBroadcastThis')}
          </button>

          {dispatchStatus && (
            <div className="status-banner optimal" style={{ fontSize: '0.75rem' }}>
              {dispatchStatus}
            </div>
          )}

          {onSendTelegram && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                onSendTelegram(
                  `🔥 WILDFIRE WATCH [${pastureName}]: Peak 72h FWI ${data?.peak_72h_fwi ?? 28} (${data?.risk_tier ?? 'HIGH'}). Wind gusts ${data?.peak_wind_kmh ?? 22} km/h spreading toward ${data?.spread_toward_deg ?? 105}°. ${data?.firms_live ? `NASA FIRMS VIIRS: ${data.firms_national_count ?? data.firms_hotspots.length} UZ hotspots. ` : ''}${data?.recommended_action ?? ''}`,
                )
              }
            >
              <Bell size={14} /> {t('hub.fire.dispatchTg')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/* ---- 2. NASA GIBS SATELLITE TIME-MACHINE (2018 <-> 2025 BEFORE/AFTER WIPE) ---- */
export function SatelliteTimeMachinePanel({ detail }: { detail: PastureSnapshot | null }) {
  const { t } = usePrefs()
  const [yearBefore, setYearBefore] = useState(2018)
  const [yearAfter, setYearAfter] = useState(2025)
  const [wipe, setWipe] = useState(50)
  const [layerKind, setLayerKind] = useState<'truecolor' | 'ndvi'>('truecolor')

  const lon = detail?.center[0] ?? 68.41
  const lat = detail?.center[1] ?? 39.74
  const padLon = 0.42
  const padLat = 0.28
  const bbox = `${(lon - padLon).toFixed(3)},${(lat - padLat).toFixed(3)},${(lon + padLon).toFixed(3)},${(lat + padLat).toFixed(3)}`

  const gibsLayer =
    layerKind === 'truecolor'
      ? 'MODIS_Terra_CorrectedReflectance_TrueColor'
      : 'MODIS_Terra_NDVI_8Day'

  const buildGibsUrl = (yr: number) =>
    `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=${gibsLayer}&FORMAT=image/jpeg&SRS=EPSG:4326&BBOX=${bbox}&WIDTH=900&HEIGHT=540&TIME=${yr}-07-18`

  const degPressure = detail?.degradation_pressure ?? 42
  const ndviNow = detail?.ndvi ?? 0.52
  const deltaPerYr = degPressure > 58 ? -0.011 : degPressure < 32 ? 0.008 : -0.003
  const ndviBefore = Math.max(0.08, Math.min(0.84, ndviNow - deltaPerYr * (yearAfter - yearBefore)))
  const pctChange = Math.round(((ndviNow - ndviBefore) / Math.max(0.08, ndviBefore)) * 100)

  return (
    <div className="spotlight-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="hub-panel-timemachine">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <History size={17} color="var(--meadow)" />
          <div>
            <h2 className="serif-h2" style={{ fontSize: '1.24rem' }}>
              {t('hub.tm.title', { a: yearBefore, b: yearAfter })}
            </h2>
            <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
              {t('hub.tm.sub', { name: detail?.name ?? 'Zaamin Sub-Alpine Yaylov' })} ({lat.toFixed(2)}°N, {lon.toFixed(2)}°E)
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="segmented">
            <button type="button" className={layerKind === 'truecolor' ? 'active' : ''} onClick={() => setLayerKind('truecolor')}>
              {t('hub.tm.trueColor')}
            </button>
            <button type="button" className={layerKind === 'ndvi' ? 'active' : ''} onClick={() => setLayerKind('ndvi')}>
              {t('hub.tm.ndvi')}
            </button>
          </div>
          <select value={yearBefore} onChange={(e) => setYearBefore(Number(e.target.value))} className="studio-input" style={{ width: 92 }}>
            {[2016, 2018, 2020, 2022].map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>vs</span>
          <select value={yearAfter} onChange={(e) => setYearAfter(Number(e.target.value))} className="studio-input" style={{ width: 92 }}>
            {[2023, 2024, 2025].map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Interactive Before / After Satellite Wipe Comparator */}
      <div style={{ position: 'relative', width: '100%', height: 340, borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border-strong)', background: '#090b0f' }}>
        <img
          src={buildGibsUrl(yearAfter)}
          alt={`NASA GIBS ${yearAfter}`}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        />
        <img
          src={buildGibsUrl(yearBefore)}
          alt={`NASA GIBS ${yearBefore}`}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            clipPath: `inset(0 ${100 - wipe}% 0 0)`,
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: `${wipe}%`,
            width: 2,
            background: '#f2f0ea',
            boxShadow: '0 0 14px rgba(0,0,0,0.8)',
            pointerEvents: 'none',
          }}
        />
        <span className="badge-neutral" style={{ position: 'absolute', top: 12, left: 12, background: 'rgba(11,13,17,0.88)', color: '#f2f0ea' }}>
          {t('hub.tm.july')} {yearBefore} · NDVI {ndviBefore.toFixed(2)}
        </span>
        <span className="badge-live" style={{ position: 'absolute', top: 12, right: 12, background: 'rgba(11,13,17,0.88)' }}>
          {t('hub.tm.july')} {yearAfter} · NDVI {ndviNow.toFixed(2)} ({pctChange >= 0 ? `+${pctChange}%` : `${pctChange}%`})
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{yearBefore}</span>
        <input
          type="range"
          min={5}
          max={95}
          value={wipe}
          onChange={(e) => setWipe(Number(e.target.value))}
          className="ag-slider"
          aria-label="Compare historical satellite year"
        />
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.74rem', color: 'var(--meadow-bright)' }}>{yearAfter}</span>
      </div>
    </div>
  )
}

/* ---- 3. OFFLINE-FIRST PWA & NOKIA-STYLE SMS / *777# USSD SIMULATOR ---- */
export function OfflineUssdSimulatorPanel({ pastureId }: { pastureId: string }) {
  const { t } = usePrefs()
  const [input, setInput] = useState('*777#')
  const [screen, setScreen] = useState<string>(
    'AgroPulse *777# (24 ZONA)\n1. Yaylov ko‘chish rejasi\n2. Eng yaqin quduq/suv\n3. Issiq/Yong‘in ogohlantirish\nYoki SMS: ZOMIN 350 QOY',
  )
  const [lastMeta, setLastMeta] = useState<UssdSmsResult | null>(null)
  const [busy, setBusy] = useState(false)

  const sendCommand = async (cmd: string) => {
    setBusy(true)
    try {
      const res = await api.ussdSms(cmd, pastureId)
      setScreen(res.reply)
      setLastMeta(res)
    } catch {
      setScreen('OFFLINE CACHE: Shift herd every 25-30d (45% root cover). Water < 3km.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18, alignItems: 'center' }} data-testid="hub-panel-offline">
      {/* Classic Feature Phone Simulator */}
      <div className="spotlight-card" style={{ padding: 22, display: 'flex', justifyContent: 'center' }}>
        <div
          style={{
            width: 288,
            borderRadius: 28,
            background: '#1a1f28',
            border: '2px solid #2e3543',
            padding: '18px 16px',
            boxShadow: '0 22px 48px rgba(0,0,0,0.65)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.66rem', fontFamily: 'var(--font-mono)', color: '#9da5b1' }}>
            <span>UZMOBILE GSM 2G</span>
            <span>NO DATA · SMS/USSD</span>
          </div>

          <div
            data-testid="ussd-lcd-screen"
            style={{
              background: '#9ab886',
              color: '#111d0f',
              borderRadius: 8,
              padding: 11,
              minHeight: 132,
              fontFamily: 'var(--font-mono)',
              fontSize: '0.73rem',
              lineHeight: 1.45,
              whiteSpace: 'pre-wrap',
              boxShadow: 'inset 0 2px 8px rgba(0,0,0,0.28)',
              fontWeight: 600,
            }}
          >
            {busy ? 'USSD *777#…' : screen}
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void sendCommand(input)
              }}
              placeholder="ZOMIN 350 QOY"
              className="studio-input"
              style={{ fontSize: '0.76rem', fontFamily: 'var(--font-mono)' }}
              data-testid="ussd-input"
            />
            <button type="button" className="btn-primary" style={{ padding: '7px 10px' }} onClick={() => void sendCommand(input)} data-testid="ussd-send-btn">
              <Send size={13} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            {['*777#', '1', '2', '3', 'ZOMIN 400 QOY', 'QIZILQUM SUV'].map((cmd) => (
              <button
                key={cmd}
                type="button"
                className="btn-secondary"
                style={{ fontSize: '0.67rem', padding: '6px 4px', fontFamily: 'var(--font-mono)' }}
                onClick={() => {
                  setInput(cmd)
                  void sendCommand(cmd)
                }}
              >
                {cmd}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Offline Steppe Architecture Explainer */}
      <div className="spotlight-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <SignalZero size={18} color="var(--wheat)" />
          <h2 className="serif-h2" style={{ fontSize: '1.28rem' }}>{t('hub.ussd.title')}</h2>
        </div>
        <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.58 }}>
          {t('hub.ussd.sub')}
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div className="card-block" style={{ padding: 12 }}>
            <strong style={{ fontSize: '0.84rem', color: 'var(--meadow-bright)' }}>{t('hub.ussd.layer1Title')}</strong>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 3 }}>
              {t('hub.ussd.layer1Body', { chars: lastMeta ? lastMeta.chars : '≤160' })}
            </div>
          </div>
          <div className="card-block" style={{ padding: 12 }}>
            <strong style={{ fontSize: '0.84rem', color: 'var(--river)' }}>{t('hub.ussd.layer2Title')}</strong>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 3 }}>
              {t('hub.ussd.layer2Body')}
            </div>
          </div>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: '0.77rem', color: 'var(--text-muted)' }}>
          <Smartphone size={14} /> {t('hub.ussd.tryHint')}
        </div>
      </div>
    </div>
  )
}

/* ---- 4. UZBEKISTAN LIVESTOCK ROI & FEED-PRICE PROFIT CALCULATOR (UZS / USD) ---- */
export function LivestockRoiPanel({ detail, headCount }: { detail: PastureSnapshot | null; headCount: number }) {
  const { prefs, t, formatMoney } = usePrefs()
  const [sheepCount, setSheepCount] = useState(Math.max(100, headCount))
  const [meatUzsKg, setMeatUzsKg] = useState(prefs.meatPriceUzsKg)
  const [hayUsdTon, setHayUsdTon] = useState(prefs.hayPriceUsdTon)

  const calc = useMemo(() => {
    const ndvi = detail?.ndvi ?? 0.52
    const continuousGainKg = sheepCount * 14.5 * (0.75 + ndvi * 0.4)
    const rotationalGainKg = continuousGainKg * 1.24
    const extraMeatKg = Math.round((rotationalGainKg - continuousGainKg) * 0.52)
    const meatGainUsd = (extraMeatKg * meatUzsKg) / prefs.uzsPerUsd
    const haySavedTons = Number((sheepCount * 0.145 * (0.8 + ndvi * 0.45)).toFixed(1))
    const haySavedUsd = haySavedTons * hayUsdTon
    const continuousProfitUsd = Math.round((continuousGainKg * 0.52 * meatUzsKg) / prefs.uzsPerUsd - sheepCount * 18)
    const rotationalProfitUsd = Math.round(continuousProfitUsd + meatGainUsd + haySavedUsd)
    const netGainUsd = Math.round(meatGainUsd + haySavedUsd)
    return { extraMeatKg, haySavedTons, continuousProfitUsd, rotationalProfitUsd, netGainUsd }
  }, [detail, sheepCount, meatUzsKg, hayUsdTon, prefs.uzsPerUsd])

  const maxBar = Math.max(1, calc.rotationalProfitUsd)

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 18 }} data-testid="hub-panel-roi">
      <div className="spotlight-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Calculator size={17} color="var(--meadow)" />
          <h2 className="serif-h2" style={{ fontSize: '1.22rem' }}>{t('hub.roi.title')}</h2>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: '0.8rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-secondary)' }}>{t('hub.roi.flock')}</span>
            <strong style={{ fontFamily: 'var(--font-mono)' }}>{sheepCount} {t('common.head')}</strong>
          </div>
          <input type="range" min={50} max={3000} step={50} value={sheepCount} onChange={(e) => setSheepCount(Number(e.target.value))} className="ag-slider" />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: '0.8rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-secondary)' }}>{t('hub.roi.meatPrice')}</span>
            <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--wheat)' }}>{meatUzsKg.toLocaleString()} UZS/kg</strong>
          </div>
          <input type="range" min={65000} max={140000} step={2000} value={meatUzsKg} onChange={(e) => setMeatUzsKg(Number(e.target.value))} className="ag-slider" />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: '0.8rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-secondary)' }}>{t('hub.roi.hayPrice')}</span>
            <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--river)' }}>${hayUsdTon}/t</strong>
          </div>
          <input type="range" min={80} max={260} step={5} value={hayUsdTon} onChange={(e) => setHayUsdTon(Number(e.target.value))} className="ag-slider" />
        </label>

        <div className="metric-grid">
          <div className="metric-chip">
            <div className="metric-chip-lbl">{t('hub.roi.extraMeat')}</div>
            <div className="metric-chip-val" style={{ color: 'var(--meadow-bright)' }}>+{calc.extraMeatKg} kg</div>
          </div>
          <div className="metric-chip">
            <div className="metric-chip-lbl">{t('hub.roi.haySaved')}</div>
            <div className="metric-chip-val" style={{ color: 'var(--river)' }}>{calc.haySavedTons} t</div>
          </div>
          <div className="metric-chip">
            <div className="metric-chip-lbl">{t('hub.roi.annualGain')}</div>
            <div className="metric-chip-val" style={{ color: 'var(--wheat)' }}>+{formatMoney(calc.netGainUsd)}</div>
          </div>
        </div>
      </div>

      {/* Zero-Baseline Comparison Chart (per data-visualization skill) */}
      <div className="spotlight-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
        <div>
          <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.1rem' }}>
            {t('hub.roi.headline', { gain: formatMoney(calc.netGainUsd) })}
          </h3>
          <p style={{ margin: '4px 0 14px', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            {t('hub.roi.sub', { name: detail?.name ?? 'Uzbekistan' })}
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: 5 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('hub.roi.continuous')}</span>
                <strong style={{ fontFamily: 'var(--font-mono)' }}>{formatMoney(calc.continuousProfitUsd)}</strong>
              </div>
              <div style={{ height: 26, borderRadius: 6, background: 'var(--bg-deep)', overflow: 'hidden' }}>
                <div style={{ width: `${Math.round((calc.continuousProfitUsd / maxBar) * 100)}%`, height: '100%', background: '#4b9ce2' }} />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: 5 }}>
                <span style={{ color: 'var(--meadow-bright)', fontWeight: 600 }}>{t('hub.roi.rotational')}</span>
                <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--meadow-bright)' }}>{formatMoney(calc.rotationalProfitUsd)}</strong>
              </div>
              <div style={{ height: 26, borderRadius: 6, background: 'var(--bg-deep)', overflow: 'hidden' }}>
                <div style={{ width: '100%', height: '100%', background: '#2fb880' }} />
              </div>
            </div>
          </div>
        </div>

        <div className="status-banner optimal" style={{ fontSize: '0.79rem' }}>
          <div>{t('hub.roi.uzsSummary', { uzs: ((calc.netGainUsd * prefs.uzsPerUsd) / 1_000_000).toFixed(1) })}</div>
        </div>
      </div>
    </div>
  )
}
