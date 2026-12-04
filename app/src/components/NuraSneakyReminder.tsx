import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Play, Sparkles, X } from 'lucide-react'
import { API } from '../lib/api'
import type { Lang } from '../lib/i18n'
import { usePrefs } from '../lib/prefs'
import { asset } from '../lib/asset'
import { tourSfx } from '../lib/tourSfx'
import { NuraRobot3D, preloadNuraModel } from './three/NuraRobot3D'

const REMINDER_SEEN_KEY = 'agropulse_nura_reminder_seen_v1'

const REMINDER_TEXT: Partial<Record<Lang, { line: string; cta: string }>> = {
  uz: {
    line: 'Salom! Sayt bo‘yicha qisqa ma’lumot kerak bo‘lsa, meni shu tugmadan ishga tushiring!',
    cta: 'Demo Turni boshlash',
  },
  ru: {
    line: 'Привет! Если нужен быстрый обзор сайта — запустите меня с этой кнопки!',
    cta: 'Запустить тур',
  },
  en: {
    line: 'Hi! Need a quick tour of the site? Launch me right from this button!',
    cta: 'Launch Demo Tour',
  },
  kaa: {
    line: 'Sálem! Sayt penen tanısıw ushın demo turdı usı túymeden baslań.',
    cta: 'Demo turdı baslaw',
  },
}

type ReminderPhase = 'idle' | 'peek' | 'dive' | 'bubble'

interface RectLike {
  left: number
  top: number
  width: number
  height: number
}

function readAnchorRect(): RectLike {
  const el = document.querySelector('[data-testid="btn-start-tour"]') as HTMLElement | null
  if (el) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) {
      return { left: r.left, top: r.top, width: r.width, height: r.height }
    }
  }
  const w = typeof window !== 'undefined' ? window.innerWidth : 1280
  return { left: Math.max(20, w - 210), top: 18, width: 108, height: 32 }
}

interface NuraSneakyReminderProps {
  introDone: boolean
  tourActive: boolean
  onLaunchTour: () => void
}

/**
 * Once-only 1-minute sneaky NURA reminder:
 * pre-loads GLB + TTS audio beforehand, peeks in from the edge after 60s,
 * flies into the top-right Demo Tour button with a portal shimmer,
 * and pops out a speech cloud anchored directly to the button.
 */
export function NuraSneakyReminder({ introDone, tourActive, onLaunchTour }: NuraSneakyReminderProps) {
  const { prefs, t } = usePrefs()
  const [phase, setPhase] = useState<ReminderPhase>('idle')
  const [peekStep, setPeekStep] = useState<'edge' | 'wave'>('edge')
  const [portalFlash, setPortalFlash] = useState(false)
  const [anchor, setAnchor] = useState<RectLike>(() => readAnchorRect())
  const [vp, setVp] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }))

  const audioUrlRef = useRef<string | null>(null)
  const audioElRef = useRef<HTMLAudioElement | null>(null)
  const seqTimersRef = useRef<number[]>([])
  const dismissedRef = useRef(false)
  const langRef = useRef(prefs.lang)
  const engineRef = useRef(prefs.ttsEngine)
  const sfxRef = useRef(prefs.sfxEnabled)
  useEffect(() => {
    langRef.current = prefs.lang
    engineRef.current = prefs.ttsEngine
    sfxRef.current = prefs.sfxEnabled
  }, [prefs.lang, prefs.ttsEngine, prefs.sfxEnabled])

  const cleanupMedia = useCallback(() => {
    seqTimersRef.current.forEach((id) => window.clearTimeout(id))
    seqTimersRef.current = []
    if (audioElRef.current) {
      audioElRef.current.pause()
      audioElRef.current = null
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
    }
  }, [])

  const dismissNow = useCallback(() => {
    dismissedRef.current = true
    try {
      localStorage.setItem(REMINDER_SEEN_KEY, '1')
    } catch {
      // ignore
    }
    cleanupMedia()
    setPortalFlash(false)
    setPhase('idle')
  }, [cleanupMedia])

  useEffect(() => {
    const onResize = () => {
      setVp({ w: window.innerWidth, h: window.innerHeight })
      setAnchor(readAnchorRect())
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // If user opens Tour manually before the 60s mark, mark seen & suppress reminder permanently
  useEffect(() => {
    if (tourActive) {
      dismissNow()
    }
  }, [tourActive, dismissNow])

  useEffect(() => {
    if (!introDone || tourActive) return
    let alreadySeen = false
    try {
      alreadySeen = localStorage.getItem(REMINDER_SEEN_KEY) === '1'
    } catch {
      alreadySeen = false
    }
    if (alreadySeen) return

    dismissedRef.current = false
    const qs = new URLSearchParams(window.location.search).get('nuraReminderMs')
    const rawMs = qs !== null && /^\d+$/.test(qs) ? Number(qs) : 60_000
    const delayMs = Math.max(400, Math.min(120_000, rawMs))
    const prepAtMs = delayMs <= 4000 ? 50 : Math.max(250, Math.round(delayMs * 0.52))

    const prepareReminderAssets = async () => {
      await preloadNuraModel().catch(() => {})
      if (dismissedRef.current) return
      const l = langRef.current || 'en'
      if (l === 'kaa') return
      const eng = engineRef.current || (l === 'uz' ? 'gemini' : l === 'ru' ? 'cheerful' : 'edge')
      const fallbackStatic = eng === 'cheerful' ? '/audio/nura/cheerful/' + l + '/reminder.mp3' : `/audio/nura/edge/${l}/reminder.mp3`
      for (const candidate of [asset(`/audio/nura/${eng}/${l}/reminder.mp3`), asset(fallbackStatic), asset(`/audio/nura/edge/${l}/reminder.mp3`)]) {
        try {
          const r = await fetch(candidate)
          const ct = (r.headers.get('content-type') || '').toLowerCase()
          if (r.ok && !ct.includes('html')) {
            const b = await r.blob()
            if (b.size > 1000 && !dismissedRef.current) {
              if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current)
              audioUrlRef.current = URL.createObjectURL(b)
              return
            }
          }
        } catch {
          // continue
        }
      }
      try {
        const line = (REMINDER_TEXT[l] ?? REMINDER_TEXT.en!).line
        const tr = await fetch(`${API}/api/tts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: line, lang: l, provider: eng, scope: 'static' }),
        })
        if (tr.ok && !dismissedRef.current) {
          const b = await tr.blob()
          if (b.size > 1000) {
            if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current)
            audioUrlRef.current = URL.createObjectURL(b)
          }
        }
      } catch {
        // non-blocking
      }
    }

    const schedule = (ms: number, fn: () => void) => {
      const id = window.setTimeout(fn, ms)
      seqTimersRef.current.push(id)
    }

    schedule(prepAtMs, () => {
      void prepareReminderAssets()
    })

    schedule(delayMs, () => {
      if (dismissedRef.current) return
      try {
        localStorage.setItem(REMINDER_SEEN_KEY, '1')
      } catch {
        // ignore
      }
      setAnchor(readAnchorRect())
      setPeekStep('edge')
      setPhase('peek')
      if (sfxRef.current) {
        tourSfx.setSfxMuted(false)
        tourSfx.playSneakyPeek()
      }

      // 1.1s: peek further out and wave playfully
      schedule(1050, () => {
        if (dismissedRef.current) return
        setPeekStep('wave')
        if (sfxRef.current) tourSfx.playHappyChirp()
      })

      // 2.2s: fly across top-right into the Demo Tour button
      schedule(2200, () => {
        if (dismissedRef.current) return
        setAnchor(readAnchorRect())
        setPhase('dive')
        if (sfxRef.current) tourSfx.playFlyWhoosh(0.65)
      })

      // 3.7s: portal shimmer inside Demo Tour button
      schedule(3750, () => {
        if (dismissedRef.current) return
        setPortalFlash(true)
        if (sfxRef.current) tourSfx.playPortalEnter()
      })

      // 4.15s: emerge speech cloud + play preloaded TTS with 0ms wait
      schedule(4150, () => {
        if (dismissedRef.current) return
        setPortalFlash(false)
        setAnchor(readAnchorRect())
        setPhase('bubble')
        if (sfxRef.current) tourSfx.playBubblePop()

        const src = audioUrlRef.current
        if (src) {
          const a = new Audio(src)
          audioElRef.current = a
          a.onended = () => {
            schedule(2600, () => {
              if (!dismissedRef.current) dismissNow()
            })
          }
          a.play().catch(() => {
            // Browser blocked unmuted autoplay without gesture -> keep bubble open cleanly for 6.5s
            schedule(6500, () => {
              if (!dismissedRef.current) dismissNow()
            })
          })
        } else {
          schedule(6500, () => {
            if (!dismissedRef.current) dismissNow()
          })
        }
      })
    })

    return cleanupMedia
  }, [cleanupMedia, dismissNow, introDone, tourActive])

  if (phase === 'idle') return null

  const copy = REMINDER_TEXT[prefs.lang] ?? REMINDER_TEXT.en!
  const actorW = vp.w < 640 ? 136 : 168
  const actorH = vp.w < 640 ? 156 : 192
  const anchorCx = anchor.left + anchor.width / 2
  const anchorCy = anchor.top + anchor.height / 2

  const peekX = peekStep === 'edge' ? vp.w - actorW * 0.56 : vp.w - actorW - 22
  const peekY = Math.max(96, vp.h * 0.28)
  const diveX = anchorCx - actorW / 2
  const diveY = anchorCy - actorH / 2

  const bubbleW = Math.min(316, vp.w - 20)
  const bubbleLeft = Math.max(10, Math.min(vp.w - bubbleW - 10, anchorCx - bubbleW * 0.72))
  const bubbleTop = anchor.top + anchor.height + 14
  const tailLeft = Math.max(24, Math.min(bubbleW - 30, anchorCx - bubbleLeft - 7))

  return (
    <div
      aria-live="polite"
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 62,
      }}
    >
      {/* Sneaky NURA emerging from right edge & flying into Demo Tur button */}
      {(phase === 'peek' || phase === 'dive') && (
        <motion.div
          data-testid="nura-sneaky-actor"
          initial={{ x: vp.w + 30, y: peekY, scale: 0.92, rotate: -14, opacity: 0.95 }}
          animate={
            phase === 'peek'
              ? {
                  x: peekX,
                  y: peekY,
                  scale: 1,
                  rotate: peekStep === 'edge' ? -10 : 0,
                  opacity: 1,
                }
              : {
                  x: diveX,
                  y: diveY,
                  scale: 0.14,
                  rotate: 12,
                  opacity: 0,
                }
          }
          transition={
            phase === 'peek'
              ? { type: 'spring', stiffness: 150, damping: 18 }
              : { duration: 1.55, ease: [0.32, 0.72, 0, 1] }
          }
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: actorW,
            height: actorH,
            pointerEvents: 'none',
            willChange: 'transform',
          }}
        >
          <NuraRobot3D
            emotion={phase === 'peek' && peekStep === 'edge' ? 'wink' : 'happy'}
            gesture={phase === 'dive' ? 'fly' : peekStep === 'edge' ? 'listening' : 'wave'}
            speaking={false}
            flightSpeed={phase === 'dive' ? 0.9 : 0.15}
            bankX={phase === 'dive' ? -0.45 : -0.2}
            bankY={phase === 'dive' ? -0.35 : 0}
            lookX={-0.35}
            lookY={phase === 'dive' ? 0.25 : 0}
            lowPower={prefs.nuraLowPower}
            reducedMotion={prefs.reduceMotion}
            width={actorW}
            height={actorH}
          />
        </motion.div>
      )}

      {/* Glowing Cyan Portal Ring around Demo Tur button on entry */}
      {portalFlash && (
        <motion.div
          aria-hidden="true"
          initial={{ scale: 0.65, opacity: 0.95 }}
          animate={{ scale: 1.75, opacity: 0 }}
          transition={{ duration: 0.52, ease: 'easeOut' }}
          style={{
            position: 'fixed',
            left: anchor.left - 8,
            top: anchor.top - 8,
            width: anchor.width + 16,
            height: anchor.height + 16,
            borderRadius: 12,
            border: '2px solid #38bdf8',
            boxShadow: '0 0 28px rgba(56, 189, 248, 0.75)',
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Speech Cloud Anchored Directly to Demo Tur Button */}
      {phase === 'bubble' && (
        <motion.div
          data-testid="nura-reminder-bubble"
          initial={{ opacity: 0, y: -8, scale: 0.88 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.92 }}
          transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
          style={{
            position: 'fixed',
            left: bubbleLeft,
            top: bubbleTop,
            width: bubbleW,
            pointerEvents: 'auto',
            borderRadius: 14,
            background: 'rgba(13, 21, 30, 0.97)',
            border: '1px solid rgba(56, 189, 248, 0.5)',
            boxShadow: '0 18px 44px rgba(0, 0, 0, 0.62)',
            backdropFilter: 'blur(14px)',
            padding: '12px 13px',
            color: 'var(--text-primary)',
          }}
        >
          {/* Pointer tail toward Demo Tur button */}
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: -7,
              left: tailLeft,
              width: 12,
              height: 12,
              background: 'rgba(13, 21, 30, 0.97)',
              borderTop: '1px solid rgba(56, 189, 248, 0.5)',
              borderLeft: '1px solid rgba(56, 189, 248, 0.5)',
              transform: 'rotate(45deg)',
            }}
          />

          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.7rem', fontFamily: 'var(--font-mono)', color: '#38bdf8' }}>
              <Sparkles size={12} /> NURA
            </div>
            <button
              type="button"
              onClick={dismissNow}
              aria-label={t('common.close')}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: 2,
              }}
            >
              <X size={14} />
            </button>
          </div>

          <p style={{ margin: '5px 0 10px', fontSize: '0.8rem', lineHeight: 1.42, color: 'var(--text-primary)' }}>
            {copy.line}
          </p>

          <button
            type="button"
            className="btn-primary"
            data-testid="nura-reminder-launch-btn"
            onClick={() => {
              dismissNow()
              onLaunchTour()
            }}
            style={{ width: '100%', justifyContent: 'center', fontSize: '0.76rem', padding: '7px 10px' }}
          >
            <Play size={12} /> {copy.cta}
          </button>
        </motion.div>
      )}
    </div>
  )
}
