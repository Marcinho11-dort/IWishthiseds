import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { motion } from 'motion/react'

/** Architectural studio surface panel with subtle pointer reflection and tactile click feedback. */
export function SpotlightCard({
  children,
  className = '',
  style,
  delay = 0,
  testId,
  accent = 'rgba(242, 240, 234, 0.055)',
  onClick,
}: {
  children: ReactNode
  className?: string
  style?: CSSProperties
  delay?: number
  testId?: string
  accent?: string
  onClick?: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)

  const handleMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`)
    el.style.setProperty('--my', `${e.clientY - rect.top}px`)
  }

  return (
    <motion.div
      ref={ref}
      data-testid={testId}
      className={`spotlight-card ${className}`}
      style={{ '--spot-accent': accent, ...style } as CSSProperties}
      onMouseMove={handleMove}
      onClick={onClick}
      initial={{ opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.34, delay: Math.min(delay, 0.18), ease: [0.23, 1, 0.32, 1] }}
      whileTap={onClick ? { scale: 0.985 } : undefined}
    >
      {children}
    </motion.div>
  )
}

/** Editorial Survey Page Intro with crisp horizontal hairline reveal (zero AI all-caps badge spam). */
export function CinematicPageIntro({
  eyebrow,
  title,
  subtitle,
  rightSlot,
}: {
  eyebrow: string
  title: string
  subtitle?: string
  rightSlot?: ReactNode
}) {
  return (
    <motion.div
      className="cinematic-intro-header"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: [0.23, 1, 0.32, 1] }}
    >
      <motion.div
        className="intro-scanline"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: 0.65, ease: [0.23, 1, 0.32, 1] }}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16 }}>
        <div style={{ maxWidth: 760 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontSize: '0.8rem',
              color: 'var(--text-secondary)',
              fontWeight: 500,
              marginBottom: 8,
            }}
          >
            <span className="pulse-micro-dot" />
            <span>{eyebrow}</span>
          </div>
          <h1
            className="serif-h2"
            style={{ fontSize: 'clamp(1.9rem, 3.6vw, 2.95rem)', lineHeight: 1.05, letterSpacing: '-0.032em' }}
          >
            {title}
          </h1>
          {subtitle && (
            <p
              style={{
                margin: '10px 0 0',
                fontSize: '0.94rem',
                color: 'var(--text-secondary)',
                maxWidth: 680,
                lineHeight: 1.6,
              }}
            >
              {subtitle}
            </p>
          )}
        </div>
        {rightSlot && (
          <div style={{ maxWidth: '100%', minWidth: 0 }}>
            {rightSlot}
          </div>
        )}
      </div>
    </motion.div>
  )
}

/** Tabular kinetic counter for telemetry readouts. */
export function AnimatedNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
}: {
  value: number
  decimals?: number
  prefix?: string
  suffix?: string
}) {
  const [display, setDisplay] = useState(value)
  const prevRef = useRef(value)

  useEffect(() => {
    const from = prevRef.current
    const to = value
    if (Math.abs(to - from) < 0.0001) return
    let raf = 0
    const t0 = performance.now()
    const dur = 420
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / dur)
      const eased = 1 - Math.pow(1 - p, 3)
      const cur = from + (to - from) * eased
      setDisplay(cur)
      if (p < 1) {
        raf = requestAnimationFrame(step)
      } else {
        prevRef.current = to
      }
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value])

  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString()

  return (
    <span style={{ fontVariantNumeric: 'tabular-nums' }}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  )
}
