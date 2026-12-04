import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { CheckCircle2, Compass } from 'lucide-react'
import { usePrefs } from '../lib/prefs'

const UZ_SVG_PATH =
  'M 22 36 L 78 35 L 130 48 L 168 68 L 195 82 L 234 102 L 266 118 L 281 138 L 298 135 ' +
  'L 317 120 L 336 128 L 344 142 L 352 152 L 346 168 L 328 175 L 308 168 L 292 162 L 282 174 ' +
  'L 268 188 L 252 198 L 240 205 L 222 204 L 200 198 L 181 182 L 160 162 L 136 146 L 114 134 ' +
  'L 92 126 L 68 112 L 42 120 L 22 114 Z'

const TELEMETRY_NODES = [
  { x: 64, y: 74, label: 'Ustyurt' },
  { x: 96, y: 66, label: 'Aralkum' },
  { x: 118, y: 118, label: 'Khorezm' },
  { x: 170, y: 152, label: 'Bukhara' },
  { x: 186, y: 116, label: 'Kyzylkum' },
  { x: 224, y: 140, label: 'Nuratau' },
  { x: 254, y: 158, label: 'Zaamin' },
  { x: 244, y: 186, label: 'Boysun' },
  { x: 298, y: 132, label: 'Chimgan' },
  { x: 332, y: 152, label: 'Andijan' },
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
  const startRef = useRef<number>(0)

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
              d={UZ_SVG_PATH}
              fill="url(#uzFillStudio)"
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
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.14 + idx * 0.06, duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
              >
                <circle cx={n.x} cy={n.y} r={3.2} fill="#f2f0ea" stroke="#090b0e" strokeWidth={1.2} />
                <text x={n.x + 6} y={n.y + 3} fontSize="7.6" fill="#a1a9b5" fontFamily="IBM Plex Mono, monospace">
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
