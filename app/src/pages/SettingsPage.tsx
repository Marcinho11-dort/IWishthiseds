import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import {
  CheckCircle2,
  Cpu,
  Download,
  Globe,
  HardDrive,
  Music2,
  Play,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react'
import { CinematicPageIntro } from '../components/KineticUI'
import { API, api, type CbuFxResult } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useAssistant } from '../lib/chat'
import { getFriendlyVoiceName } from '../lib/formatLabels'
import type { Lang } from '../lib/i18n'
import { defaultTtsEngineForLang, usePrefs, type TtsEngine } from '../lib/prefs'
import { asset } from '../lib/asset'
import { speech } from '../lib/speech'
import { useApp } from '../lib/store'

export function SettingsPage() {
  const { prefs, setLang, updatePrefs, resetPrefs, t } = usePrefs()
  const { threads, clearAllThreads } = useAssistant()
  const { user, setModalOpen, logout, logAudit } = useAuth()
  const { terrain3d, setTerrain3d, index } = useApp()

  const [cacheMsg, setCacheMsg] = useState<string | null>(null)
  const [cacheOk, setCacheOk] = useState<boolean | null>(null)
  const [caching, setCaching] = useState(false)
  const [ttsTestState, setTtsTestState] = useState<'idle' | 'loading' | 'playing' | 'error'>('idle')
  const [ttsTestInfo, setTtsTestInfo] = useState('')
  const [fxLoading, setFxLoading] = useState(false)
  const [fxInfo, setFxInfo] = useState<CbuFxResult | null>(null)
  const testAudioRef = useRef<HTMLAudioElement | null>(null)
  const testAudioUrlRef = useRef<string | null>(null)
  const testAbortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const audioUrl = testAudioUrlRef
    const abortRef = testAbortRef
    const audioRef = testAudioRef
    return () => {
      abortRef.current?.abort()
      audioRef.current?.pause()
      if (audioUrl.current) URL.revokeObjectURL(audioUrl.current)
    }
  }, [])

  const stopVoiceTest = (clearStatus = false) => {
    testAbortRef.current?.abort()
    testAbortRef.current = null
    if (testAudioRef.current) {
      testAudioRef.current.pause()
      testAudioRef.current = null
    }
    if (testAudioUrlRef.current) {
      URL.revokeObjectURL(testAudioUrlRef.current)
      testAudioUrlRef.current = null
    }
    if (clearStatus) setTtsTestInfo('')
    setTtsTestState('idle')
  }

  const testVoiceEngine = async () => {
    if (ttsTestState === 'playing') {
      stopVoiceTest(false)
      return
    }
    stopVoiceTest(true)
    const ac = new AbortController()
    testAbortRef.current = ac
    const chosenEngine = prefs.ttsEngine
    const friendlyVoice = getFriendlyVoiceName(chosenEngine, prefs.lang)
    setTtsTestState('loading')
    try {
      const r = await fetch(`${API}/api/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ac.signal,
        body: JSON.stringify({
          text: t('settings.ttsSamplePhrase'),
          lang: prefs.lang,
          provider: chosenEngine,
          scope: 'static',
        }),
      })
      if (ac.signal.aborted) return
      if (!r.ok) {
        setTtsTestState('error')
        setTtsTestInfo(`${t('settings.ttsError')} (HTTP ${r.status})`)
        return
      }
      const blob = await r.blob()
      if (ac.signal.aborted) return
      setTtsTestInfo(`${friendlyVoice} (${(blob.size / 1024).toFixed(1)} KB)`)
      const url = URL.createObjectURL(blob)
      testAudioUrlRef.current = url
      const audio = new Audio(url)
      testAudioRef.current = audio
      audio.onended = () => {
        if (testAudioUrlRef.current === url) {
          URL.revokeObjectURL(url)
          testAudioUrlRef.current = null
        }
        setTtsTestState('idle')
      }
      audio.onerror = () => setTtsTestState('error')
      setTtsTestState('playing')
      await audio.play().catch(() => {
        // Headless browsers without user audio unlock keep visual status visible cleanly
      })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      setTtsTestState('error')
      setTtsTestInfo(t('settings.ttsError'))
    }
  }

  const preCacheOffline = async () => {
    setCaching(true)
    setCacheMsg(null)
    setCacheOk(null)
    const urls = [
      '/api/health',
      '/api/pastures',
      '/api/pastures?month=4',
      '/api/pastures/geo',
      '/api/pastures/geo?month=4',
      '/panoramas/zaamin_alpine_360.jpg',
      '/panoramas/kyzylkum_desert_360.jpg',
      '/panoramas/ustyurt_plateau_360.jpg',
      '/panoramas/boysun_ridge_360.jpg',
      '/panoramas/aidar_shore_360.jpg',
      '/panoramas/nuratau_steppe_360.jpg',
      '/panoramas/khorezm_oasis_360.jpg',
    ].map((u) => (u.startsWith('/api') ? `${API}${u}` : asset(u)))
    if (!('caches' in window)) {
      setCaching(false)
      setCacheOk(false)
      setCacheMsg('Browser Cache Storage API is unavailable here.')
      return
    }
    try {
      const cache = await caches.open('agropulse-uz-v9-offline')
      let okCount = 0
      const failed: string[] = []
      for (const u of urls) {
        try {
          const resp = await fetch(u)
          if (resp.ok) {
            await cache.put(u, resp.clone())
            okCount += 1
          } else {
            failed.push(`${u} (${resp.status})`)
          }
        } catch {
          failed.push(u)
        }
      }
      if (failed.length === 0) {
        setCacheOk(true)
        setCacheMsg(`${t('settings.precachedOk', { count: index?.pastures.length ?? 24 })} (${okCount}/${urls.length})`)
        logAudit('OFFLINE_CACHE_SYNC', `Verified & cached ${okCount}/${urls.length} offline resources`)
      } else {
        setCacheOk(false)
        setCacheMsg(`Cached ${okCount}/${urls.length}; failed: ${failed.slice(0, 3).join(', ')}`)
      }
    } catch (e) {
      setCacheOk(false)
      setCacheMsg(`Offline cache failed: ${e instanceof Error ? e.message : 'unknown error'}`)
    } finally {
      setCaching(false)
    }
  }

  const exportProfileBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      prefs,
      user,
      threadsCount: threads.length,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'agropulse-settings-backup.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="page-shell" data-testid="settings-page">
      <div className="page-container" style={{ maxWidth: 960 }}>
        <CinematicPageIntro
          eyebrow={t('settings.eyebrow')}
          title={t('settings.title')}
          subtitle={t('settings.sub')}
          rightSlot={
            <div data-testid="settings-actions" style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn-secondary" onClick={exportProfileBackup}>
                <Download size={14} /> {t('settings.exportJson')}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  stopVoiceTest(true)
                  speech.stop()
                  resetPrefs()
                }}
              >
                <RotateCcw size={14} /> {t('settings.resetDefaults')}
              </button>
            </div>
          }
        />

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          {/* 1. Language & Localization */}
          <div className="spotlight-card" data-testid="settings-card-lang" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Globe size={16} color="var(--meadow)" />
              <h2 className="serif-h2" style={{ fontSize: '1.15rem' }}>{t('settings.langCard')}</h2>
            </div>

            <div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: 6 }}>
                {t('settings.langHelp')}
              </div>
              <div className="segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)' }}>
                {([
                  ['en', 'English'],
                  ['uz', 'O‘zbekcha'],
                  ['ru', 'Русский'],
                  ['kaa', 'Qaraqalpaq'],
                ] as [Lang, string][]).map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    className={prefs.lang === code ? 'active' : ''}
                    data-testid={`settings-lang-${code}`}
                    onClick={() => {
                      stopVoiceTest(true)
                      speech.stop()
                      setLang(code)
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {prefs.lang === 'kaa' && (
                <div role="status" style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: 7 }}>
                  {t('settings.kaaVoiceNote')}
                </div>
              )}
            </div>

            <div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: 6 }}>{t('settings.currency')}</div>
              <div className="segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
                <button type="button" className={prefs.currency === 'USD' ? 'active' : ''} onClick={() => updatePrefs({ currency: 'USD' })}>
                  USD ($)
                </button>
                <button type="button" className={prefs.currency === 'UZS' ? 'active' : ''} onClick={() => updatePrefs({ currency: 'UZS' })}>
                  UZS (so‘m)
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                {t('settings.uzsRate')}
                <input
                  type="number"
                  value={prefs.uzsPerUsd}
                  onChange={(e) => updatePrefs({ uzsPerUsd: Math.max(1000, Number(e.target.value) || 12850) })}
                  className="studio-input"
                />
                <button
                  type="button"
                  data-testid="btn-sync-cbu-fx"
                  disabled={fxLoading}
                  onClick={async () => {
                    setFxLoading(true)
                    try {
                      const res = await api.cbuFx(true)
                      setFxInfo(res)
                      if (res.usd_uzs > 1000) {
                        updatePrefs({ uzsPerUsd: Math.round(res.usd_uzs) })
                      }
                    } finally {
                      setFxLoading(false)
                    }
                  }}
                  className="btn-secondary"
                  style={{ marginTop: 4, fontSize: '0.72rem', padding: '5px 8px', justifyContent: 'center' }}
                >
                  <RefreshCw size={12} className={fxLoading ? 'spin' : undefined} />
                  {t('settings.syncCbu')}
                </button>
                {fxInfo && (
                  <span style={{ fontSize: '0.68rem', color: fxInfo.live ? '#6ee7b7' : 'var(--text-muted)' }}>
                    {t('settings.syncCbuDone')}: 1 USD = {fxInfo.usd_uzs.toLocaleString()} UZS ({fxInfo.rate_date})
                  </span>
                )}
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                {t('settings.hayPrice')}
                <input
                  type="number"
                  value={prefs.hayPriceUsdTon}
                  onChange={(e) => updatePrefs({ hayPriceUsdTon: Math.max(40, Number(e.target.value) || 145) })}
                  className="studio-input"
                />
              </label>
            </div>
          </div>

          {/* 2. 3D Graphics & Accessibility */}
          <div className="spotlight-card" data-testid="settings-card-graphics" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Cpu size={16} color="var(--river)" />
              <h2 className="serif-h2" style={{ fontSize: '1.15rem' }}>{t('settings.graphicsCard')}</h2>
            </div>

            <label className="setting-toggle-row">
              <div>
                <strong>{t('settings.dem3dTitle')}</strong>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{t('settings.dem3dSub')}</div>
              </div>
              <input
                type="checkbox"
                checked={terrain3d}
                onChange={(e) => {
                  setTerrain3d(e.target.checked)
                  updatePrefs({ default3dDem: e.target.checked })
                }}
              />
            </label>

            <label className="setting-toggle-row">
              <div>
                <strong>{t('settings.reduceMotionTitle')}</strong>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{t('settings.reduceMotionSub')}</div>
              </div>
              <input
                type="checkbox"
                checked={prefs.reduceMotion}
                onChange={(e) => updatePrefs({ reduceMotion: e.target.checked })}
              />
            </label>

            <label className="setting-toggle-row">
              <div>
                <strong>{t('settings.autoPanTitle')}</strong>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{t('settings.autoPanSub')}</div>
              </div>
              <input
                type="checkbox"
                checked={prefs.defaultAutoPan}
                onChange={(e) => updatePrefs({ defaultAutoPan: e.target.checked })}
              />
            </label>

            <label className="setting-toggle-row">
              <div>
                <strong>{t('settings.lowPowerTitle')}</strong>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{t('settings.lowPowerSub')}</div>
              </div>
              <input
                type="checkbox"
                data-testid="toggle-nura-lowpower"
                checked={prefs.nuraLowPower}
                onChange={(e) => updatePrefs({ nuraLowPower: e.target.checked })}
              />
            </label>
          </div>

          {/* 3. AgroPulse AI Assistant Settings */}
          <div className="spotlight-card" data-testid="settings-card-ai" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={16} color="var(--wheat)" />
              <h2 className="serif-h2" style={{ fontSize: '1.15rem' }}>{t('settings.aiCard')}</h2>
            </div>

            <label className="setting-toggle-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Volume2 size={14} color="var(--meadow)" />
                <div>
                  <strong>{t('settings.autoSpeakTitle')}</strong>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{t('settings.autoSpeakSub')}</div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.autoSpeak}
                onChange={(e) => updatePrefs({ autoSpeak: e.target.checked })}
              />
            </label>

            <label className="setting-toggle-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sparkles size={14} color="var(--sky)" />
                <div>
                  <strong>{t('settings.sfxTitle')}</strong>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{t('settings.sfxSub')}</div>
                </div>
              </div>
              <input
                type="checkbox"
                data-testid="toggle-nura-sfx"
                checked={prefs.sfxEnabled}
                onChange={(e) => updatePrefs({ sfxEnabled: e.target.checked })}
              />
            </label>

            <label className="setting-toggle-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Music2 size={14} color="var(--wheat)" />
                <div>
                  <strong>{t('settings.bgmTitle')}</strong>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{t('settings.bgmSub')}</div>
                </div>
              </div>
              <input
                type="checkbox"
                data-testid="toggle-nura-bgm"
                checked={prefs.bgmEnabled}
                onChange={(e) => updatePrefs({ bgmEnabled: e.target.checked })}
              />
            </label>

            <div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: 6 }}>{t('settings.aiDepth')}</div>
              <div className="segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
                <button type="button" className={prefs.aiStyle === 'concise' ? 'active' : ''} onClick={() => updatePrefs({ aiStyle: 'concise' })}>
                  {t('settings.concise')}
                </button>
                <button type="button" className={prefs.aiStyle === 'detailed' ? 'active' : ''} onClick={() => updatePrefs({ aiStyle: 'detailed' })}>
                  {t('settings.detailed')}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {t('settings.savedChats')}: <strong>{threads.length}</strong>
              </span>
              <button type="button" className="btn-secondary" style={{ fontSize: '0.76rem', padding: '6px 10px' }} onClick={clearAllThreads}>
                <Trash2 size={12} /> {t('settings.clearHistory')}
              </button>
            </div>
          </div>

          {/* 4. Offline PWA Cache & Account */}
          <div className="spotlight-card" data-testid="settings-card-offline" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <HardDrive size={16} color="var(--meadow)" />
              <h2 className="serif-h2" style={{ fontSize: '1.15rem' }}>{t('settings.offlineCard')}</h2>
            </div>

            <div className="card-block" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>
                  {user ? `${user.name} (${user.role})` : t('settings.notSignedIn')}
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                  {user?.isGuest ? t('settings.guestActive') : user?.email ?? t('settings.signInReg')}
                </div>
              </div>
              {user && !user.isGuest ? (
                <button type="button" className="btn-secondary" style={{ fontSize: '0.75rem' }} onClick={logout}>
                  {t('common.signOut')}
                </button>
              ) : (
                <button type="button" className="btn-primary" style={{ fontSize: '0.75rem' }} onClick={() => setModalOpen(true)}>
                  {t('settings.signInReg')}
                </button>
              )}
            </div>

            <button type="button" className="btn-primary" disabled={caching} onClick={() => void preCacheOffline()} data-testid="btn-precache-offline">
              <Sliders size={14} /> {caching ? t('settings.precaching') : t('settings.precacheBtn')}
            </button>

            {cacheMsg && (
              <div className={`status-banner ${cacheOk === false ? 'overgrazing_alert' : 'optimal'}`} style={{ fontSize: '0.78rem' }}>
                <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
                <span>{cacheMsg}</span>
              </div>
            )}
          </div>

          {/* 5. Full-Width 3-Column Animated Neural TTS Switcher */}
          <div
            className="spotlight-card"
            data-testid="settings-tts-switcher"
            style={{
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              gridColumn: '1 / -1',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Volume2 size={16} color="var(--sky)" />
                <div>
                  <h2 className="serif-h2" style={{ fontSize: '1.12rem', margin: 0 }}>{t('settings.ttsTitle')}</h2>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>{t('settings.ttsSub')}</div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={ttsTestState === 'playing' ? 'btn-primary' : 'btn-secondary'}
                  data-testid="btn-test-tts-voice"
                  disabled={ttsTestState === 'loading' || prefs.lang === 'kaa'}
                  title={prefs.lang === 'kaa' ? t('settings.kaaVoiceNote') : undefined}
                  onClick={() => void testVoiceEngine()}
                  style={{ fontSize: '0.76rem', padding: '6px 12px' }}
                >
                  {ttsTestState === 'playing' ? <Square size={12} /> : <Play size={12} />}
                  {ttsTestState === 'loading'
                    ? t('settings.ttsTesting')
                    : ttsTestState === 'playing'
                      ? t('settings.ttsPlaying')
                      : t('settings.ttsTestBtn')}
                </button>

                {/* Live 5-Bar Equalizer Waveform */}
                <div aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'flex-end', gap: 3, height: 18 }}>
                  {[0.45, 0.9, 0.65, 1.0, 0.55].map((h, idx) => (
                    <motion.span
                      key={idx}
                      animate={
                        ttsTestState === 'playing' && !prefs.reduceMotion
                          ? { scaleY: [0.3, h, 0.35, h * 0.85, 0.3] }
                          : { scaleY: ttsTestState === 'loading' ? 0.55 : 0.28 + h * 0.2 }
                      }
                      transition={
                        ttsTestState === 'playing' && !prefs.reduceMotion
                          ? { repeat: Infinity, duration: 0.72, delay: idx * 0.09 }
                          : { duration: 0.25 }
                      }
                      style={{
                        width: 3,
                        height: 16,
                        borderRadius: 99,
                        transformOrigin: 'bottom',
                        background:
                          prefs.ttsEngine === 'edge'
                            ? '#34d399'
                            : prefs.ttsEngine === 'cheerful'
                              ? '#38bdf8'
                              : '#fbbf24',
                      }}
                    />
                  ))}
                </div>

                {ttsTestInfo && (
                  <span
                    data-testid="tts-test-status"
                    style={{
                      fontSize: '0.71rem',
                      fontFamily: 'var(--font-mono)',
                      color: ttsTestState === 'error' ? '#fca5a5' : 'var(--meadow)',
                    }}
                  >
                    {ttsTestInfo}
                  </span>
                )}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
              {(
                [
                  {
                    id: 'edge' as TtsEngine,
                    title: t('settings.voiceClassicName'),
                    sub: t('settings.voiceClassicSub'),
                    badge: t('settings.voiceClassicBadge'),
                    accent: '#34d399',
                  },
                  {
                    id: 'cheerful' as TtsEngine,
                    title: t('settings.voiceStudioName'),
                    sub: t('settings.voiceStudioSub'),
                    badge: t('settings.voiceStudioBadge'),
                    accent: '#38bdf8',
                  },
                  {
                    id: 'gemini' as TtsEngine,
                    title: t('settings.voiceExpressiveName'),
                    sub: t('settings.voiceExpressiveSub'),
                    badge: t('settings.voiceExpressiveBadge'),
                    accent: '#fbbf24',
                  },
                ] as const
              ).map((card) => {
                const active = prefs.ttsEngine === card.id
                const isLangDefault = defaultTtsEngineForLang(prefs.lang) === card.id
                return (
                  <motion.button
                    key={card.id}
                    type="button"
                    data-testid={`tts-engine-${card.id}`}
                    whileTap={prefs.reduceMotion ? undefined : { scale: 0.98 }}
                    onClick={() => {
                      stopVoiceTest(true)
                      speech.stop()
                      updatePrefs({ ttsEngine: card.id })
                    }}
                    style={{
                      position: 'relative',
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: 12,
                      border: '1px solid var(--border-subtle)',
                      background: active ? 'rgba(56, 189, 248, 0.08)' : 'rgba(255, 255, 255, 0.025)',
                      color: 'var(--text-primary)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                    }}
                  >
                    {active && (
                      <motion.div
                        layoutId="tts-active-ring"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        style={{
                          position: 'absolute',
                          inset: -1,
                          borderRadius: 12,
                          border: `1.5px solid ${card.accent}`,
                          boxShadow: `0 0 18px ${card.accent}26`,
                          pointerEvents: 'none',
                        }}
                      />
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ fontSize: '0.88rem' }}>{card.title}</strong>
                      <span
                        style={{
                          fontSize: '0.64rem',
                          fontFamily: 'var(--font-mono)',
                          padding: '2px 7px',
                          borderRadius: 999,
                          background: active ? `${card.accent}26` : 'rgba(255,255,255,0.06)',
                          color: active ? card.accent : 'var(--text-muted)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isLangDefault ? t('settings.voiceDefaultForLang') : card.badge}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      {card.sub}
                    </div>
                  </motion.button>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
