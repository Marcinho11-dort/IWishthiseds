import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { CheckCircle2, Compass } from 'lucide-react'
import { asset } from '../lib/asset'
import { usePrefs } from '../lib/prefs'
import { fitBoundaryToSvg, type BoundaryRings, type LonLat } from '../lib/uzbekistanMap'

const TELEMETRY_NODES = [
  { lon: 58.48, lat: 43.52, label: 'Ustyurt' },
  { lon: 59.82, lat: 43.95, label: 'Aralkum' },
  { lon: 61.22, lat: 41.32, label: 'Khorezm' },
  { lon: 63.84, lat: 39.56, label: 'Bukhara' },
  { lon: 64.61, lat: 41.73, label: 'Kyzylkum' },
  { lon: 66.68, lat: 40.54, label: 'Nuratau' },
  { lon: 68.41, lat: 39.74, label: 'Zaamin' },
  { lon: 67.21, lat: 38.22, label: 'Boysun' },
  { lon: 70.02, lat: 41.54, label: 'Chimgan' },
  { lon: 72.94, lat: 40.82, label: 'Andijan' },
]

const LOCK_CHECKS = [
  { min: 22, label: 'Terrarium 3D DEM' },
  { min: 48, label: '24 Pasture Zones' },
  { min: 74, label: '360° Photo Spheres' },
  { min: 92, label: '@chopon_alertbot' },
]

export function AgroPreloader({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const { t, prefs } = usePrefs()
  const systemReduced = useReducedMotion()
  const reduced = prefs.reduceMotion || systemReduced
  const [progress, setProgress] = useState(16)
  const [boundaryRings, setBoundaryRings] = useState<BoundaryRings>([])
  const startRef = useRef<number>(0)

  useEffect(() => {
    const controller = new AbortController()
    void fetch(asset('/data/uzbekistan_boundary.geojson'), { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Boundary request failed: HTTP ${response.status}`)
        const collection = await response.json() as GeoJSON.FeatureCollection
        const feature = collection.features.find((item) => item.geometry?.type === 'MultiPolygon')
        const geometry = feature?.geometry
        if (!geometry || geometry.type !== 'MultiPolygon') {
          throw new Error('Boundary GeoJSON does not contain a MultiPolygon')
        }
        const rings: BoundaryRings = geometry.coordinates.map((polygon) => {
          const ring = polygon[0]
          if (!ring || ring.length < 4) throw new Error('Boundary polygon has no valid exterior ring')
          return ring.map(([lon, lat]): LonLat => {
            if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
              throw new Error('Boundary contains an invalid coordinate')
            }
            return [lon, lat]
          })
        })
        if (!rings.length) throw new Error('Boundary GeoJSON has no exterior rings')
        setBoundaryRings(rings)
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) console.error('Unable to load Uzbekistan boundary for the startup screen.', error)
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (ready) {
      onDone()
      return
    }
    if (!startRef.current) startRef.current = performance.now()
    const tmr = window.setInterval(() => {
      const elapsed = performance.now() - startRef.current
      setProgress((prev) => {
        const timeTarget = Math.min(88, Math.round(16 + (elapsed / 900) * 72))
        return Math.max(prev, timeTarget)
      })
    }, 80)
    return () => window.clearInterval(tmr)
  }, [ready, onDone])

  const statusMsg =
    progress < 36 ? t('loader.step1') : progress < 68 ? t('loader.step2') : t('loader.step3')
  const boundary = useMemo(() => fitBoundaryToSvg(boundaryRings, 360, 220, 15), [boundaryRings])

  return (
      <motion.div
        className="preloader-overlay"
        data-testid="agro-preloader"
        initial={{ opacity: 1, clipPath: 'inset(0% 0% 0% 0%)' }}
        exit={{
          opacity: 0,
          clipPath: 'inset(0% 0% 100% 0%)',
          transition: { duration: reduced ? 0 : 0.48, ease: [0.77, 0, 0.175, 1] },
        }}
      >
        <div className="preloader-grid" />

        <div className="preloader-content">
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '5px 12px',
              borderRadius: 8,
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              color: 'var(--text-secondary)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.73rem',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <Compass size={13} color="var(--meadow)" />
            <span>{t('loader.collectingTitle')}</span>
            <span style={{ color: 'var(--meadow-bright)', fontWeight: 600 }}>{progress}%</span>
          </motion.div>

          <svg viewBox="0 0 360 220" style={{ width: '100%', maxWidth: 380, marginTop: 14, overflow: 'visible' }}>
            <defs>
              <linearGradient id="uzStrokeStudio" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#4b9ce2" />
                <stop offset="55%" stopColor="#2fb880" />
                <stop offset="100%" stopColor="#d89b3c" />
              </linearGradient>
              <radialGradient id="uzFillStudio" cx="55%" cy="50%" r="60%">
                <stop offset="0%" stopColor="rgba(47, 184, 128, 0.14)" />
                <stop offset="100%" stopColor="rgba(47, 184, 128, 0.02)" />
              </radialGradient>
            </defs>

            <motion.path
              d={boundary.path}
              fill="url(#uzFillStudio)"
              fillRule="evenodd"
              stroke="url(#uzStrokeStudio)"
              strokeWidth={1.8}
              strokeLinejoin="round"
              initial={{ pathLength: 0, fillOpacity: 0 }}
              animate={{ pathLength: 1, fillOpacity: 1 }}
              transition={{ duration: 1.05, ease: [0.23, 1, 0.32, 1] }}
            />

            {TELEMETRY_NODES.map((n, idx) => (
              <motion.g
                key={n.label}
                transform={`translate(${boundary.project([n.lon, n.lat]).join(' ')})`}
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.14 + idx * 0.06, duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
              >
                <circle r={3.2} fill="#f2f0ea" stroke="#090b0e" strokeWidth={1.2} />
                <text x={6} y={3} fontSize="7.6" fill="#a1a9b5" fontFamily="IBM Plex Mono, monospace">
                  {n.label}
                </text>
              </motion.g>
            ))}
          </svg>

          <motion.h1
            className="preloader-title"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.12, duration: 0.38, ease: [0.23, 1, 0.32, 1] }}
          >
            AgroPulse Uzbekistan
          </motion.h1>
          <p className="preloader-sub">{statusMsg}</p>

          <div className="preloader-bar">
            <motion.div
              className="preloader-bar-fill"
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginBottom: 16 }}>
            {LOCK_CHECKS.map((chk) => {
              const ok = progress >= chk.min
              return (
                <span
                  key={chk.label}
                  className={ok ? 'badge-live' : 'badge-neutral'}
                  style={{
                    opacity: ok ? 1 : 0.45,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    transition: 'opacity 200ms ease',
                  }}
                >
                  {ok && <CheckCircle2 size={11} />} {chk.label}
                </span>
              )
            })}
          </div>

          <button type="button" className="btn-primary" onClick={onDone}>
            {t('loader.enterBtn')}
          </button>
        </div>
      </motion.div>
  )
}
