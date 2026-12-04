import { useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { BookOpen, Bot, CheckCircle2, Cpu, KeyRound, Sprout } from 'lucide-react'
import { usePrefs } from '../lib/prefs'
import { useApp } from '../lib/store'

export function AboutPage() {
  const navigate = useNavigate()
  const { t } = usePrefs()
  const { index, health } = useApp()
  const aiLive = Boolean(health && health.llm.configured)

  return (
    <div className="page-shell" data-testid="about-page">
      <div className="page-container">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <span className="badge-live">{t('about.badge')}</span>
          <h1 className="serif-h2" style={{ fontSize: 'clamp(1.9rem, 3.2vw, 2.7rem)', marginTop: 8 }}>
            {t('extra.aboutTitle')}
          </h1>
        </motion.div>

        {/* AgroPulse AI & Satellite Telemetry Status Card (strict persona compliance) */}
        <section className="glass-surface" data-testid="about-ai-status" style={{ padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <KeyRound size={18} color={aiLive ? '#34d399' : '#fbbf24'} />
              <strong>{t('about.aiStatus')}</strong>
            </div>
            <span className={aiLive ? 'badge-live' : 'badge-demo'}>
              {aiLive ? t('about.aiLive') : t('about.localEngine')}
            </span>
          </div>

          <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: 10 }}>
            <CheckCircle2 size={14} color="#34d399" style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />
            AgroPulse AI (Chat · Vision · STT · TTS) · NASA FIRMS NOAA-20 VIIRS ({health?.firms_configured ? 'LIVE' : 'READY'}) · AWS Terrarium 3D DEM · NASA GIBS · Open-Meteo · 2-Way <code>@{health?.telegram_bot ?? 'chopon_alertbot'}</code>.
          </div>
        </section>

        {/* Core Agronomic Equations */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 16 }}>
          <div className="glass-surface" data-testid="about-formulas" style={{ padding: 20 }}>
            <div className="section-label">
              <span>{t('about.carrying')}</span>
              <Sprout size={14} color="#34d399" />
            </div>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              {index?.method.version === 'ap-uz-2026.1' ? t('about.formula') : index?.method.carrying_capacity_formula}
            </p>
            <div style={{ fontSize: '0.78rem', fontFamily: 'var(--font-mono)', color: '#6ee7b7', marginTop: 10 }}>
              {t('about.unitsLine')}
            </div>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 8, lineHeight: 1.5 }}>
              {t('about.methodHonesty')}
            </div>
          </div>

          <div className="glass-surface" style={{ padding: 20 }}>
            <div className="section-label">
              <span>{t('about.navMap')}</span>
              <Bot size={14} color="#38bdf8" />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              <div>• <strong>/</strong> — {t('nav.overview')} · {t('about.n.home')}</div>
              <div>• <strong>/conditions</strong> &amp; <strong>/planner</strong> — {t('conditions.title')} &amp; {t('nav.planner')}</div>
              <div>• <strong>/map</strong> — {t('nav.map')} {t('about.n.map')}</div>
              <div>• <strong>/field</strong> — {t('nav.field')} + {t('about.n.field')}</div>
              <div>• <strong>/vision</strong> — {t('nav.vision')} {t('about.n.vision')}</div>
              <div>• <strong>/hub</strong> — {t('nav.hub')} {t('about.n.hub')}</div>
              <div>• <strong>/lab</strong> — {t('nav.lab')} {t('about.n.lab')}</div>
              <div>• <strong>/sources</strong>, <strong>/admin</strong> &amp; <strong>/settings</strong> — {t('nav.sources')}, {t('nav.admin')} &amp; {t('nav.settings')}</div>
            </div>
          </div>

          <div className="glass-surface" style={{ padding: 20 }}>
            <div className="section-label">
              <span>{t('about.arch')}</span>
              <Cpu size={14} color="#fbbf24" />
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              {t('about.front')}
              <br />
              {t('about.back')}
            </div>
            <button type="button" className="btn-primary" style={{ marginTop: 12 }} onClick={() => navigate('/map')}>
              <BookOpen size={14} /> {t('home.ctaMap')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
