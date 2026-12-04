import { useId } from 'react'

export function NdviSparkline({ values, activeMonth }: { values: number[]; activeMonth: number }) {
  const gradientId = useId()
  if (!values.length) return null
  const w = 320
  const h = 68
  const pad = 8
  const pts = values.map((v, i) => {
    const x = pad + (i * (w - pad * 2)) / Math.max(1, values.length - 1)
    const y = h - pad - ((Math.min(0.85, Math.max(0.05, v)) - 0.05) / 0.8) * (h - pad * 2)
    return { x, y }
  })
  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const area = `${d} L ${pts[pts.length - 1].x.toFixed(1)} ${h} L ${pts[0].x.toFixed(1)} ${h} Z`
  const cur = pts[activeMonth] ?? pts[0]

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 72, display: 'block' }}>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#34d399" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#34d399" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradientId})`} />
      <path d={d} fill="none" stroke="#6ee7b7" strokeWidth="2.2" strokeLinecap="round" />
      <line x1={cur.x} y1={4} x2={cur.x} y2={h} stroke="rgba(251, 191, 36, 0.45)" strokeDasharray="3 3" />
      <circle cx={cur.x} cy={cur.y} r="4.5" fill="#fbbf24" stroke="#0b0d10" strokeWidth="1.5" />
    </svg>
  )
}
