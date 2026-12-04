import { useEffect, useRef, useState } from 'react'
import { Radio, ShieldCheck, Volume2 } from 'lucide-react'
import { usePrefs } from '../lib/prefs'

interface AnimalAgent {
  x: number
  y: number
  vx: number
  vy: number
  beepCooldown: number
}

interface Ripple {
  x: number
  y: number
  r: number
  alpha: number
}

interface ExclusionZone {
  id: 'riparian' | 'saxaul' | 'slope'
  label: string
  x: number
  y: number
  w: number
  h: number
  color: string
  ha: number
}

const ZONES: ExclusionZone[] = [
  { id: 'riparian', label: 'Riparian Spring Buffer', x: 0.08, y: 0.12, w: 0.28, h: 0.34, color: '#38bdf8', ha: 38 },
  { id: 'saxaul', label: 'Reseeded Saxaul/Izen Strip', x: 0.62, y: 0.14, w: 0.3, h: 0.36, color: '#34d399', ha: 64 },
  { id: 'slope', label: 'Steep Erosion Ridge', x: 0.54, y: 0.62, w: 0.36, h: 0.28, color: '#fbbf24', ha: 45 },
]

export function VirtualFenceCanvas({ pastureName }: { pastureName: string }) {
  const { t } = usePrefs()
  const labelsRef = useRef({
    lock: 'GPS LOCK',
    open: 'OPEN',
    zones: { riparian: '', saxaul: '', slope: '' } as Record<ExclusionZone['id'], string>,
  })
  const tLock = t('vf.locked')
  const tOpen = t('vf.unlock')
  const tRiparian = t('vf.zone.riparian')
  const tSaxaul = t('vf.zone.saxaul')
  const tSlope = t('vf.zone.slope')
  useEffect(() => {
    labelsRef.current = {
      lock: `GPS ${tLock.toUpperCase()}`,
      open: tOpen.toUpperCase(),
      zones: { riparian: tRiparian, saxaul: tSaxaul, slope: tSlope },
    }
  }, [tLock, tOpen, tRiparian, tSaxaul, tSlope])
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [activeZones, setActiveZones] = useState<Record<ExclusionZone['id'], boolean>>({
    riparian: true,
    saxaul: true,
    slope: false,
  })
  const [alertsCount, setAlertsCount] = useState(0)
  const activeRef = useRef(activeZones)
  useEffect(() => { activeRef.current = activeZones }, [activeZones])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const W = 540
    const H = 290
    canvas.width = W
    canvas.height = H

    const herd: AnimalAgent[] = Array.from({ length: 36 }, (_, i) => ({
      x: 110 + ((i * 37) % 300),
      y: 90 + ((i * 53) % 150),
      vx: (Math.sin(i * 1.7) * 0.75) || 0.4,
      vy: (Math.cos(i * 2.3) * 0.75) || -0.35,
      beepCooldown: 0,
    }))
    const ripples: Ripple[] = []
    let raf = 0
    let localBeeps = 0
    let lastSync = performance.now()

    const tick = (now: number) => {
      // Rich dark steppe satellite grid backdrop
      ctx.fillStyle = '#07120d'
      ctx.fillRect(0, 0, W, H)

      // Subtle topographic contour grid
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.08)'
      ctx.lineWidth = 1
      for (let gx = 0; gx < W; gx += 36) {
        ctx.beginPath()
        ctx.moveTo(gx, 0)
        ctx.lineTo(gx, H)
        ctx.stroke()
      }
      for (let gy = 0; gy < H; gy += 36) {
        ctx.beginPath()
        ctx.moveTo(0, gy)
        ctx.lineTo(W, gy)
        ctx.stroke()
      }

      // Draw active GPS Virtual Fence exclusion zones
      const curZones = activeRef.current
      for (const z of ZONES) {
        const zx = z.x * W
        const zy = z.y * H
        const zw = z.w * W
        const zh = z.h * H
        const on = curZones[z.id]
        ctx.save()
        ctx.fillStyle = on ? `${z.color}22` : 'rgba(255,255,255,0.03)'
        ctx.strokeStyle = on ? z.color : 'rgba(255,255,255,0.12)'
        ctx.lineWidth = on ? 1.8 : 1
        ctx.setLineDash(on ? [6, 4] : [2, 4])
        ctx.beginPath()
        ctx.roundRect(zx, zy, zw, zh, 10)
        ctx.fill()
        ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = on ? z.color : '#64748b'
        ctx.font = '600 10px monospace'
        ctx.fillText(on ? `${labelsRef.current.lock} · ${labelsRef.current.zones[z.id].toUpperCase()}` : `${labelsRef.current.open} · ${labelsRef.current.zones[z.id]}`, zx + 8, zy + 16)
        ctx.restore()
      }

      // Update & draw autonomous livestock dots with acoustic virtual collar deterrence
      for (const a of herd) {
        a.vx += (Math.random() - 0.5) * 0.09
        a.vy += (Math.random() - 0.5) * 0.09
        const spd = Math.hypot(a.vx, a.vy)
        if (spd > 1.15) {
          a.vx = (a.vx / spd) * 1.15
          a.vy = (a.vy / spd) * 1.15
        }
        a.x += a.vx
        a.y += a.vy
        if (a.beepCooldown > 0) a.beepCooldown -= 1

        // Outer pasture perimeter bounce
        if (a.x < 14) { a.x = 14; a.vx = Math.abs(a.vx) }
        if (a.x > W - 14) { a.x = W - 14; a.vx = -Math.abs(a.vx) }
        if (a.y < 14) { a.y = 14; a.vy = Math.abs(a.vy) }
        if (a.y > H - 14) { a.y = H - 14; a.vy = -Math.abs(a.vy) }

        // Check Virtual Fence exclusion zones -> emit acoustic tone ripple & steer away
        for (const z of ZONES) {
          if (!curZones[z.id]) continue
          const zx = z.x * W - 8
          const zy = z.y * H - 8
          const zw = z.w * W + 16
          const zh = z.h * H + 16
          if (a.x > zx && a.x < zx + zw && a.y > zy && a.y < zy + zh) {
            const cx = zx + zw / 2
            const cy = zy + zh / 2
            const dx = a.x - cx
            const dy = a.y - cy
            const dist = Math.hypot(dx, dy) || 1
            a.vx = (dx / dist) * 1.35
            a.vy = (dy / dist) * 1.35
            a.x += a.vx * 3
            a.y += a.vy * 3
            if (a.beepCooldown === 0) {
              ripples.push({ x: a.x, y: a.y, r: 4, alpha: 0.92 })
              a.beepCooldown = 45
              localBeeps += 1
            }
          }
        }

        // Draw animal solar-collar marker
        ctx.beginPath()
        ctx.arc(a.x, a.y, 4.1, 0, Math.PI * 2)
        ctx.fillStyle = a.beepCooldown > 25 ? '#38bdf8' : '#fef3c7'
        ctx.fill()
        ctx.strokeStyle = '#07120d'
        ctx.lineWidth = 1.2
        ctx.stroke()
      }

      // Draw acoustic collar deterrence waves
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i]
        rp.r += 0.9
        rp.alpha -= 0.028
        if (rp.alpha <= 0) {
          ripples.splice(i, 1)
          continue
        }
        ctx.beginPath()
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(56, 189, 248, ${rp.alpha.toFixed(2)})`
        ctx.lineWidth = 1.6
        ctx.stroke()
      }

      if (now - lastSync > 700 && localBeeps > 0) {
        const add = localBeeps
        localBeeps = 0
        lastSync = now
        setAlertsCount((c) => c + add)
      }

      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  const protectedHa = ZONES.filter((z) => activeZones[z.id]).reduce((s, z) => s + z.ha, 0)
  const fenceKmReplaced = (protectedHa * 0.042).toFixed(1)
  const capexSavedUsd = Math.round(Number(fenceKmReplaced) * 4200)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="virtual-fence-sim">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#6ee7b7', letterSpacing: '0.06em' }}>
          <Radio size={13} style={{ display: 'inline', verticalAlign: 'middle' }} /> {t('vf.title').toUpperCase()} · {pastureName.toUpperCase()}
        </span>
        <span className="badge-live">
          <Volume2 size={11} style={{ display: 'inline' }} /> {alertsCount} {t('vf.redirects').toUpperCase()}
        </span>
      </div>

      <div style={{ borderRadius: 14, overflow: 'hidden', border: '1px solid rgba(52,211,153,0.28)', background: '#07120d' }}>
        <canvas ref={canvasRef} style={{ width: '100%', height: 'auto', display: 'block' }} />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
        {ZONES.map((z) => {
          const on = activeZones[z.id]
          return (
            <button
              key={z.id}
              type="button"
              data-testid={`vf-zone-${z.id}`}
              className={on ? 'btn-primary' : 'btn-secondary'}
              style={{ fontSize: '0.75rem', padding: '6px 11px' }}
              onClick={() => setActiveZones((prev) => ({ ...prev, [z.id]: !prev[z.id] }))}
            >
              <ShieldCheck size={13} /> {on ? t('vf.locked') : t('vf.unlock')}: {t(`vf.zone.${z.id}`)} ({z.ha} {t('vf.ha')})
            </button>
          )
        })}
      </div>

      <div className="metric-grid">
        <div className="metric-chip">
          <div className="metric-chip-lbl">{t('vf.protected')}</div>
          <div className="metric-chip-val" style={{ color: '#34d399' }}>{protectedHa} {t('vf.ha')}</div>
        </div>
        <div className="metric-chip">
          <div className="metric-chip-lbl">{t('vf.fenceSaved')}</div>
          <div className="metric-chip-val" style={{ color: '#38bdf8' }}>{fenceKmReplaced} {t('vf.km')}</div>
        </div>
        <div className="metric-chip">
          <div className="metric-chip-lbl">{t('vf.capex')}</div>
          <div className="metric-chip-val" style={{ color: '#fbbf24' }}>${capexSavedUsd.toLocaleString()}</div>
        </div>
      </div>
    </div>
  )
}
