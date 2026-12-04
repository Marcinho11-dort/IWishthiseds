import { sentinelMethod } from '../lib/sentinelMethod'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  Bell,
  Camera,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Flame,
  KeyRound,
  Lock,
  Map as MapIcon,
  NotebookPen,
  RefreshCw,
  RotateCcw,
  Satellite,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  Volume2,
} from 'lucide-react'
import { CinematicPageIntro } from '../components/KineticUI'
import {
  api,
  getAdminToken,
  setAdminToken,
  type AdminAuthStatus,
  type CopernicusTestResult,
  type FieldVisitRecord,
  type FirmsThreatsResult,
  type FreeApisCatalogResult,
  type IngestPreviewResult,
  type SentinelSummaryResult,
  type TelegramStatusResult,
  type TtsEngineInfo,
} from '../lib/api'
import { useAuth } from '../lib/auth'
import { exportNationalPasturesCsv } from '../lib/exportCsv'
import { openOfficialAuditPdf } from '../lib/pdfReport'
import { usePrefs } from '../lib/prefs'
import { useApp } from '../lib/store'

export function AdminDashboardPage() {
  const navigate = useNavigate()
  const { user, accounts, auditLog, login, logout, logAudit, clearAudit } = useAuth()
  const { index, health, setHealth, selectedId, selectPasture, setFieldMode, simulation, soilWeather, monthIndex, refreshAll } = useApp()
  const { prefs, t, monthName } = usePrefs()

  const [adminUser, setAdminUser] = useState('admin')
  const [adminPass, setAdminPass] = useState('')
  const [authErr, setAuthErr] = useState<string | null>(null)

  const [query, setQuery] = useState('')
  const [tgStatus, setTgStatus] = useState<TelegramStatusResult | null>(null)
  const [broadcastMsg, setBroadcastMsg] = useState(
    'National Rangeland Advisory: High midday heat & dry-fuel conditions expected. Shift herds to resting paddocks before 11:00 and verify artesian water points.',
  )
  const [broadcastStatus, setBroadcastStatus] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  // V10 NASA FIRMS Auto Fire Watch & Telegram Emergency Dispatch
  const [firmsRadius, setFirmsRadius] = useState(50)
  const [firmsMinFrp, setFirmsMinFrp] = useState(5)
  const [firmsScan, setFirmsScan] = useState<FirmsThreatsResult | null>(null)
  const [firmsScanning, setFirmsScanning] = useState(false)
  const [firmsDispatching, setFirmsDispatching] = useState(false)
  const [firmsDispatchMsg, setFirmsDispatchMsg] = useState<string | null>(null)

  // V10 Live ESA Sentinel-2 L2A National Sync
  const [s2Summary, setS2Summary] = useState<SentinelSummaryResult | null>(null)
  const [s2Syncing, setS2Syncing] = useState(false)

  // V19 100% Free APIs Catalog & Copernicus CDSE OAuth Tester
  const [freeApis, setFreeApis] = useState<FreeApisCatalogResult | null>(null)
  const [cdseTesting, setCdseTesting] = useState(false)
  const [cdseResult, setCdseResult] = useState<CopernicusTestResult | null>(null)

  // Owner Token Write Protection + 2-Step Admin Dataset Upload
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null)
  const [tokenInput, setTokenInput] = useState(() => getAdminToken())
  const [tokenMsg, setTokenMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [tokenBusy, setTokenBusy] = useState(false)
  const adminFileRef = useRef<HTMLInputElement>(null)
  const [adminPendingFile, setAdminPendingFile] = useState<File | null>(null)
  const [adminPreview, setAdminPreview] = useState<IngestPreviewResult | null>(null)
  const [adminIngestBusy, setAdminIngestBusy] = useState(false)
  const [adminIngestMsg, setAdminIngestMsg] = useState<string | null>(null)
  const [adminIngestErr, setAdminIngestErr] = useState<string | null>(null)

  // Admin-Only AI Health Matrix + Technical Voice Engine Diagnostics
  const [verifyingAi, setVerifyingAi] = useState(false)
  const [ttsEngines, setTtsEngines] = useState<TtsEngineInfo[]>([])
  const [syncedVisits, setSyncedVisits] = useState<FieldVisitRecord[]>([])

  const [flaggedZones, setFlaggedZones] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('agropulse_admin_flags_v8') || '{}') as Record<string, boolean>
    } catch {
      return {}
    }
  })

  const isAdmin = user?.role === 'admin'

  useEffect(() => {
    if (!isAdmin) return
    void api.telegramStatus().then(setTgStatus).catch(() => {})
    void api.firmsThreats(50, 5).then(setFirmsScan).catch(() => {})
    void api.sentinelSummary().then(setS2Summary).catch(() => {})
    void api.adminAuthStatus().then(setAuthStatus).catch(() => {})
    void api.ttsEngines().then((res) => { if (res.engines?.length) setTtsEngines(res.engines) }).catch(() => {})
    void api.listVisits().then((res) => setSyncedVisits(res.visits || [])).catch(() => {})
    void api.freeApisCatalog().then(setFreeApis).catch(() => {})
  }, [isAdmin])

  const verifyGeminiCapabilities = async () => {
    setVerifyingAi(true)
    try {
      const res = await api.verifyAiHealth(true)
      setHealth({
        ...(health ?? {
          ok: true,
          app: 'AgroPulse Uzbekistan',
          dataset_version: index?.version ?? '',
          dataset_status: index?.status ?? 'demo',
          pasture_count: index?.pastures.length ?? 24,
          llm: res.llm ?? { provider: 'gemini', model: '', is_test_double: false, configured: false },
          tts: { provider: 'gemini', voice: '' },
          telegram_configured: false,
          telegram_bot: '',
          firms_configured: false,
        }),
        ...(res.llm ? { llm: res.llm } : {}),
        capabilities: res.capabilities,
      })
      void api.ttsEngines().then((er) => { if (er.engines?.length) setTtsEngines(er.engines) }).catch(() => {})
    } catch {
      // keep existing capability state
    } finally {
      setVerifyingAi(false)
    }
  }

  const runFirmsScan = async (rad = firmsRadius, frp = firmsMinFrp) => {
    setFirmsScanning(true)
    try {
      const res = await api.firmsThreats(rad, frp)
      setFirmsScan(res)
    } finally {
      setFirmsScanning(false)
    }
  }

  const handleFirmsDispatch = async () => {
    setFirmsDispatching(true)
    setFirmsDispatchMsg(null)
    try {
      const res = await api.firmsAlertDispatch({
        radius_km: firmsRadius,
        min_frp_mw: firmsMinFrp,
        lang: prefs.lang,
      })
      if (res.ok) {
        setFirmsDispatchMsg(t('v10.firmsSentOk', { sent: res.sent_count, threats: res.threat_count }))
        logAudit('FIRMS_FIRE_DISPATCH', `Dispatched FIRMS wildfire alert to ${res.sent_count} subscriber(s)`)
        await runFirmsScan(firmsRadius, firmsMinFrp)
      } else {
        setFirmsDispatchMsg(res.error || 'Dispatch failed')
      }
    } catch (e) {
      setFirmsDispatchMsg(String(e))
    } finally {
      setFirmsDispatching(false)
    }
  }

  const handleSentinelSyncAll = async () => {
    setS2Syncing(true)
    try {
      const res = await api.sentinelSyncAll(true)
      setS2Summary(res)
      logAudit('SENTINEL2_SYNC', `Synced ${res.live_synced}/${res.total_zones} zones via ESA Sentinel-2 L2A`)
    } finally {
      setS2Syncing(false)
    }
  }

  const filteredZones = useMemo(() => {
    const all = index?.pastures ?? []
    const q = query.trim().toLowerCase()
    if (!q) return all
    return all.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.province.toLowerCase().includes(q) ||
        p.biome.toLowerCase().includes(q),
    )
  }, [index, query])

  const toggleFlag = (id: string) => {
    setFlaggedZones((prev) => {
      const next = { ...prev, [id]: !prev[id] }
      try {
        localStorage.setItem('agropulse_admin_flags_v8', JSON.stringify(next))
      } catch {
        // ignore
      }
      logAudit('ADMIN_ZONE_FLAG', `Toggled priority watch flag on ${id}`)
      return next
    })
  }

  const handleBroadcast = async () => {
    const subs = tgStatus?.subscribers ?? []
    if (!subs.length) {
      setBroadcastStatus('No subscribed shepherds yet. Send /start to @chopon_alertbot first.')
      return
    }
    setSending(true)
    setBroadcastStatus(null)
    let okCount = 0
    for (const s of subs) {
      try {
        const res = await api.telegramSend(s.chat_id, selectedId, broadcastMsg, false)
        if (res.ok) okCount++
      } catch {
        // continue to next subscriber
      }
    }
    setSending(false)
    setBroadcastStatus(`Dispatched live Telegram alert to ${okCount}/${subs.length} subscribed shepherd(s).`)
    logAudit('ADMIN_BROADCAST', `Sent Telegram alert to ${okCount} subscriber(s)`)
  }

  const exportAuditJson = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), accounts: accounts.length, auditLog }, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'agropulse-admin-audit.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleVerifyOwnerToken = async () => {
    setTokenBusy(true)
    setTokenMsg(null)
    try {
      setAdminToken(tokenInput)
      const res = await api.verifyAdminToken(tokenInput)
      const st = await api.adminAuthStatus()
      setAuthStatus(st)
      setTokenMsg({ ok: res.authorized, text: res.authorized ? t('admin.tokenValid') : t('admin.tokenInvalid') })
      logAudit('OWNER_TOKEN_CHECK', res.authorized ? 'Verified admin write token' : 'Rejected admin write token')
    } catch (e) {
      setTokenMsg({ ok: false, text: e instanceof Error ? e.message : 'Verification failed' })
    } finally {
      setTokenBusy(false)
    }
  }

  const handleAdminPickFile = async (file: File) => {
    setAdminIngestBusy(true)
    setAdminIngestErr(null)
    setAdminIngestMsg(null)
    setAdminPendingFile(file)
    try {
      const prev = await api.previewDatasetFile(file, `Official Admin Upload: ${file.name}`)
      setAdminPreview(prev)
    } catch (e) {
      setAdminPreview(null)
      setAdminIngestErr(e instanceof Error ? e.message : 'Preview failed')
    } finally {
      setAdminIngestBusy(false)
    }
  }

  const handleAdminConfirmUpload = async () => {
    if (!adminPendingFile) return
    setAdminIngestBusy(true)
    setAdminIngestErr(null)
    try {
      const res = await api.uploadDatasetFile(adminPendingFile, `Official Admin Upload: ${adminPendingFile.name}`)
      await refreshAll()
      setAdminPreview(null)
      setAdminPendingFile(null)
      setAdminIngestMsg(t('sources.activated', { title: res.title, count: res.pasture_count }))
      logAudit('DATASET_UPLOAD', `Activated ${res.pasture_count} zones from ${adminPendingFile.name}`)
    } catch (e) {
      setAdminIngestErr(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setAdminIngestBusy(false)
    }
  }

  // Protected Admin Gate
  if (!isAdmin) {
    return (
      <div className="page-shell" data-testid="admin-login-gate">
        <div className="page-container" style={{ maxWidth: 460 }}>
          <div className="spotlight-card" style={{ padding: 26, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(47, 184, 128, 0.14)', border: '1px solid var(--border-active)', display: 'grid', placeItems: 'center' }}>
                <Lock size={18} color="var(--meadow)" />
              </div>
              <div>
                <h1 className="serif-h2" style={{ fontSize: '1.45rem' }}>{t('admin.gateTitle')}</h1>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{t('admin.gateSub')}</div>
              </div>
            </div>

            {authErr && <div className="status-banner overgrazing_alert">{authErr}</div>}

            <form
              onSubmit={(e) => {
                e.preventDefault()
                setAuthErr(null)
                const res = login(adminUser, adminPass)
                if (!res.ok) setAuthErr(res.error ?? 'Authentication failed')
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {t('admin.username')}
                <input
                  type="text"
                  value={adminUser}
                  onChange={(e) => setAdminUser(e.target.value)}
                  className="studio-input"
                  data-testid="admin-username-input"
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {t('admin.password')}
                <input
                  type="password"
                  value={adminPass}
                  onChange={(e) => setAdminPass(e.target.value)}
                  placeholder={t('admin.passwordPh')}
                  className="studio-input"
                  data-testid="admin-password-input"
                />
              </label>
              <button type="submit" className="btn-primary" style={{ marginTop: 4 }} data-testid="admin-login-btn">
                <KeyRound size={14} /> {t('admin.unlock')}
              </button>
            </form>

            <div className="card-block" style={{ padding: 11, fontSize: '0.76rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
              {t('admin.demoCreds')}
            </div>
          </div>
        </div>
      </div>
    )
  }

  const integrations = [
    { name: 'AgroPulse AI Reasoning', ok: Boolean(health?.llm.configured), mode: health?.llm.configured ? 'Live API' : 'Baseline' },
    { name: 'Pasture Vision Engine', ok: Boolean(health?.vision_configured), mode: health?.vision_configured ? 'Live Multimodal' : 'Local ExG CV' },
    { name: '2-Way @chopon_alertbot', ok: Boolean(health?.telegram_configured), mode: health?.telegram_configured ? `${tgStatus?.subscribers.length ?? 0} sub` : 'Offline' },
    { name: 'AWS Terrarium 3D DEM', ok: true, mode: 'Live' },
    { name: 'Open-Meteo Soil, THI & FWI', ok: true, mode: 'Live' },
    { name: 'NASA POWER & GIBS 2018-25', ok: true, mode: 'Live' },
    { name: 'NASA FIRMS VIIRS NOAA-20', ok: Boolean(health?.firms_configured), mode: health?.firms_configured ? 'Live MAP_KEY' : 'Ready' },
    {
      name: 'ESA Sentinel-2 L2A Orbit',
      ok: true,
      mode: s2Summary?.copernicus_configured ? t('v10.s2CdseLive') : t('v10.s2CdseReady'),
    },
  ]

  return (
    <div className="page-shell" data-testid="admin-dashboard-page">
      <div className="page-container">
        <CinematicPageIntro
          eyebrow={t('admin.eyebrow', { name: user.name, user: user.username })}
          title={t('admin.title')}
          subtitle={t('admin.sub')}
          rightSlot={
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-primary"
                data-testid="btn-admin-csv-24"
                onClick={() => {
                  if (!index) return
                  exportNationalPasturesCsv(
                    index.pastures,
                    monthName(monthIndex),
                    prefs.lang,
                    s2Summary?.zones ?? [],
                    firmsScan?.threats ?? [],
                  )
                  logAudit('CSV_EXPORT', 'Exported 24-zone national Excel CSV report')
                }}
              >
                <FileSpreadsheet size={14} /> {t('v10.csvAll')}
              </button>
              <button type="button" className="btn-secondary" onClick={() => void refreshAll()}>
                <RefreshCw size={14} /> {t('admin.sync')}
              </button>
              <button type="button" className="btn-secondary" onClick={exportAuditJson}>
                <Download size={14} /> {t('admin.exportAudit')}
              </button>
              <button type="button" className="btn-secondary" onClick={logout}>
                {t('common.signOut')}
              </button>
            </div>
          }
        />

        {/* Top Operational KPI Row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
          <div className="spotlight-card" style={{ padding: 16 }}>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t('admin.kpiStations')}</div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.6rem', fontWeight: 600, marginTop: 4 }}>
              {index?.pastures.length ?? 24}
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--meadow-bright)', marginTop: 2 }}>{t('home.monitoredSub', { count: index?.pastures.length ?? 24 })}</div>
          </div>
          <div className="spotlight-card" style={{ padding: 16 }}>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t('admin.kpiTg')}</div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.6rem', fontWeight: 600, color: 'var(--river)', marginTop: 4 }} data-testid="admin-tg-count">
              {tgStatus?.subscribers.length ?? 0}
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: 2 }}>@{health?.telegram_bot ?? 'chopon_alertbot'}</div>
          </div>
          <div className="spotlight-card" style={{ padding: 16 }}>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t('admin.kpiAccounts')}</div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.6rem', fontWeight: 600, color: 'var(--wheat)', marginTop: 4 }}>
              {accounts.length}
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: 2 }}>{t('admin.kpiAccountsSub')}</div>
          </div>
          <div className="spotlight-card" style={{ padding: 16 }}>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t('admin.kpiFlags')}</div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.6rem', fontWeight: 600, color: 'var(--terracotta)', marginTop: 4 }}>
              {Object.values(flaggedZones).filter(Boolean).length}
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: 2 }}>{t('admin.kpiFlagsSub')}</div>
          </div>
        </div>

        {/* Integration Matrix + Telegram Broadcast */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 16 }}>
          <div className="spotlight-card" data-testid="admin-owner-token-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <KeyRound size={16} color="var(--wheat)" />
                <h2 className="serif-h2" style={{ fontSize: '1.15rem' }}>{t('admin.ownerTokenTitle')}</h2>
              </div>
              <span className={authStatus?.authorized ? 'badge-live' : 'badge-demo'}>
                {authStatus?.token_required
                  ? authStatus.authorized
                    ? t('admin.tokenAuthorized')
                    : t('admin.tokenRequired')
                  : t('admin.tokenLoopback')}
              </span>
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              {t('admin.ownerTokenDesc')}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                type="password"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="OWNER_TOKEN (X-Admin-Token)"
                className="studio-input"
                data-testid="admin-owner-token-input"
                style={{ flex: 1, minWidth: 190 }}
              />
              <button
                type="button"
                className="btn-primary"
                disabled={tokenBusy}
                data-testid="btn-verify-owner-token"
                onClick={() => void handleVerifyOwnerToken()}
              >
                <ShieldCheck size={14} /> {t('admin.verifyTokenBtn')}
              </button>
              {tokenInput && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setTokenInput('')
                    setAdminToken('')
                    setTokenMsg(null)
                    void api.adminAuthStatus().then(setAuthStatus).catch(() => {})
                  }}
                >
                  {t('common.clear')}
                </button>
              )}
            </div>
            {tokenMsg && (
              <div className={`status-banner ${tokenMsg.ok ? 'optimal' : 'overgrazing_alert'}`} style={{ fontSize: '0.77rem' }}>
                {tokenMsg.text}
              </div>
            )}
          </div>

          <div className="spotlight-card" data-testid="admin-ingest-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Database size={16} color="var(--meadow)" />
                <h2 className="serif-h2" style={{ fontSize: '1.15rem' }}>{t('hub.data.title')}</h2>
              </div>
              <span className={index?.status === 'real' ? 'badge-live' : 'badge-demo'}>
                {index?.status === 'real' ? t('map.official') : t('map.baselineLive')}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-primary"
                disabled={adminIngestBusy}
                onClick={() => adminFileRef.current?.click()}
                data-testid="btn-admin-pick-dataset"
              >
                <Eye size={14} /> {t('hub.data.upload')}
              </button>
              {adminPendingFile && (
                <button
                  type="button"
                  className="btn-primary"
                  disabled={adminIngestBusy || (adminPreview !== null && !adminPreview.valid)}
                  onClick={() => void handleAdminConfirmUpload()}
                  data-testid="btn-admin-confirm-dataset"
                >
                  <Upload size={14} /> {t('sources.activate')}
                </button>
              )}
              <button
                type="button"
                className="btn-secondary"
                disabled={adminIngestBusy}
                onClick={() =>
                  void api
                    .resetDataset()
                    .then(() => refreshAll())
                    .then(() => {
                      setAdminPendingFile(null)
                      setAdminPreview(null)
                      setAdminIngestErr(null)
                      setAdminIngestMsg(t('hub.data.restored'))
                    })
                    .catch((e) => setAdminIngestErr(e instanceof Error ? e.message : 'Reset failed'))
                }
              >
                <RotateCcw size={14} /> {t('hub.data.reset')}
              </button>
              <input
                ref={adminFileRef}
                type="file"
                accept=".geojson,.json,.csv"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void handleAdminPickFile(f)
                }}
              />
            </div>
            {adminPreview && (
              <div
                className="card-block"
                style={{
                  borderColor: adminPreview.valid ? 'rgba(52, 211, 153, 0.35)' : 'rgba(248, 113, 113, 0.45)',
                  fontSize: '0.75rem',
                }}
              >
                <strong style={{ color: adminPreview.valid ? '#6ee7b7' : '#fca5a5' }}>
                  {adminPreview.valid
                    ? t('ingest.previewReady', { count: adminPreview.pasture_count, name: adminPreview.filename })
                    : t('ingest.previewInvalid')}
                </strong>
                {adminPreview.errors.length > 0 && (
                  <ul style={{ margin: '4px 0 0 16px', color: '#fca5a5' }}>
                    {adminPreview.errors.map((err, i) => <li key={i}>{err}</li>)}
                  </ul>
                )}
                {adminPreview.warnings.length > 0 && (
                  <div style={{ color: '#fde68a', marginTop: 4 }}>
                    <AlertTriangle size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    {adminPreview.warnings.join(' · ')}
                  </div>
                )}
              </div>
            )}
            {adminIngestErr && <div className="status-banner overgrazing_alert" style={{ fontSize: '0.77rem' }}>{adminIngestErr}</div>}
            {adminIngestMsg && <div className="status-banner optimal" style={{ fontSize: '0.77rem' }}>{adminIngestMsg}</div>}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 16 }}>
          <div className="spotlight-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Activity size={16} color="var(--meadow)" />
              <h2 className="serif-h2" style={{ fontSize: '1.2rem' }}>{t('admin.pipelineTitle')}</h2>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {integrations.map((item) => (
                <div
                  key={item.name}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'var(--bg-deep)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '0.8rem',
                  }}
                >
                  <span>{item.name}</span>
                  <span className={item.ok ? 'badge-live' : 'badge-demo'}>
                    {item.ok && <CheckCircle2 size={10} style={{ display: 'inline', marginRight: 4 }} />}
                    {item.mode}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="spotlight-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Bell size={16} color="var(--wheat)" />
                <h2 className="serif-h2" style={{ fontSize: '1.2rem' }}>{t('admin.broadcastTitle')}</h2>
              </div>
              <span className="badge-neutral">{t('admin.targets', { count: tgStatus?.subscribers.length ?? 0 })}</span>
            </div>
            <textarea
              rows={4}
              value={broadcastMsg}
              onChange={(e) => setBroadcastMsg(e.target.value)}
              className="studio-input"
              style={{ resize: 'vertical', lineHeight: 1.5 }}
            />
            <button type="button" className="btn-primary" disabled={sending} onClick={() => void handleBroadcast()}>
              <Send size={14} /> {sending ? t('admin.dispatching') : t('admin.broadcastBtn')}
            </button>
            {broadcastStatus && (
              <div className="status-banner optimal" style={{ fontSize: '0.78rem' }}>
                {broadcastStatus}
              </div>
            )}
          </div>
        </div>

        {/* V10 Automated NASA FIRMS Proximity Fire Watch + Live ESA Sentinel-2 L2A Satellite Sync */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16 }}>
          {/* Panel A: Automated NASA FIRMS Proximity Scanner & Telegram Emergency Dispatch */}
          <div className="spotlight-card" data-testid="admin-firms-watch" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Flame size={17} color="#fb923c" />
                <h2 className="serif-h2" style={{ fontSize: '1.15rem' }}>{t('v10.firmsWatchTitle')}</h2>
              </div>
              <span className={firmsScan?.firms_live ? 'badge-live' : 'badge-demo'}>
                {firmsScan ? `${firmsScan.sensor} (${firmsScan.national_hotspots})` : 'NASA FIRMS'}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 10, alignItems: 'end' }}>
              <label style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                {t('v10.firmsRadius')}: <strong style={{ color: '#fb923c', fontFamily: 'var(--font-mono)' }}>{firmsRadius} km</strong>
                <input
                  type="range"
                  className="ag-slider"
                  min={15}
                  max={120}
                  step={5}
                  value={firmsRadius}
                  onChange={e => setFirmsRadius(Number(e.target.value))}
                />
              </label>
              <label style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                {t('v10.firmsMinFrp')}: <strong style={{ color: '#fbbf24', fontFamily: 'var(--font-mono)' }}>{firmsMinFrp} MW</strong>
                <input
                  type="range"
                  className="ag-slider"
                  min={0}
                  max={40}
                  step={2}
                  value={firmsMinFrp}
                  onChange={e => setFirmsMinFrp(Number(e.target.value))}
                />
              </label>
              <button
                type="button"
                className="btn-secondary"
                disabled={firmsScanning}
                onClick={() => void runFirmsScan(firmsRadius, firmsMinFrp)}
                style={{ padding: '7px 11px', fontSize: '0.75rem' }}
              >
                <RefreshCw size={12} className={firmsScanning ? 'spin-icon' : ''} /> {t('v10.firmsScanBtn')}
              </button>
            </div>

            {firmsScan && (
              <div className={`status-banner ${firmsScan.critical_count > 0 ? 'overgrazing_alert' : firmsScan.threat_count > 0 ? 'caution' : 'optimal'}`} style={{ fontSize: '0.77rem' }}>
                {firmsScan.threat_count > 0
                  ? t('v10.firmsThreatsFound', { count: firmsScan.threat_count, km: firmsScan.radius_km, crit: firmsScan.critical_count })
                  : t('v10.firmsNoThreats', { km: firmsScan.radius_km, frp: firmsScan.min_frp_mw })}
              </div>
            )}

            {firmsScan && firmsScan.threats.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 190, overflowY: 'auto' }}>
                {firmsScan.threats.slice(0, 6).map(th => (
                  <div
                    key={th.pasture_id}
                    className="card-block"
                    style={{
                      padding: '8px 10px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: '0.75rem',
                      borderColor: th.severity === 'critical' ? 'rgba(248,113,113,0.45)' : undefined,
                    }}
                  >
                    <div>
                      <strong style={{ color: th.severity === 'critical' ? '#fca5a5' : '#fde68a' }}>{th.pasture_name}</strong>
                      <div style={{ fontSize: '0.69rem', color: 'var(--text-secondary)' }}>
                        {th.province} · {th.nearest_date} · {th.nearby_count}×
                      </div>
                    </div>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontFamily: 'var(--font-mono)', color: '#fb923c' }}>
                        {th.nearest_distance_km} km · {th.max_frp_mw} MW
                      </span>
                      <a
                        href={th.maps_url}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-secondary"
                        style={{ padding: '3px 7px', fontSize: '0.68rem', textDecoration: 'none' }}
                      >
                        <ExternalLink size={10} /> {t('v10.firmsOpenMap')}
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              className="btn-primary"
              data-testid="btn-admin-firms-dispatch"
              disabled={firmsDispatching}
              onClick={() => void handleFirmsDispatch()}
              style={{ justifyContent: 'center' }}
            >
              <Send size={14} /> {firmsDispatching ? t('v10.firmsDispatching') : t('v10.firmsDispatchBtn')}
            </button>

            {firmsDispatchMsg && (
              <div className="status-banner optimal" style={{ fontSize: '0.76rem' }}>
                {firmsDispatchMsg}
              </div>
            )}

            {firmsScan && firmsScan.dispatch_log.length > 0 && (
              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 8 }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: 4 }}>{t('v10.firmsLogTitle')}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {firmsScan.dispatch_log.slice(0, 3).map((lg, i) => (
                    <div key={`${lg.timestamp}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
                      <span>{lg.timestamp} · {lg.top_zone}</span>
                      <span style={{ color: '#5ad4a0' }}>✓ {lg.sent_count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Panel B: Live ESA Sentinel-2 L2A National Satellite Sync Engine */}
          <div className="spotlight-card" data-testid="admin-sentinel-sync" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Satellite size={17} color="#38bdf8" />
                <h2 className="serif-h2" style={{ fontSize: '1.15rem' }}>{t('v10.s2Title')}</h2>
              </div>
              <span className="badge-live">
                {s2Summary?.copernicus_configured ? t('v10.s2CdseLive') : t('v10.s2CdseReady')}
              </span>
            </div>

            {s2Summary && (
              <div className="card-block" style={{ padding: '9px 12px', fontSize: '0.76rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                {t('v10.s2SyncedSummary', {
                  synced: s2Summary.live_synced,
                  total: s2Summary.total_zones,
                  cloud: s2Summary.avg_cloud_pct,
                  date: s2Summary.latest_pass,
                })}
              </div>
            )}

            <button
              type="button"
              className="btn-primary"
              data-testid="btn-admin-s2-sync"
              disabled={s2Syncing}
              onClick={() => void handleSentinelSyncAll()}
              style={{ justifyContent: 'center' }}
            >
              <RefreshCw size={14} className={s2Syncing ? 'spin-icon' : ''} />
              {s2Syncing ? t('v10.s2Syncing') : t('v10.s2SyncBtn')}
            </button>

            {s2Summary && s2Summary.zones.length > 0 && (
              <div style={{ overflowX: 'auto', maxHeight: 245, overflowY: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.73rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-strong)', color: 'var(--text-muted)', textAlign: 'left' }}>
                      <th style={{ padding: '6px 4px' }}>{t('v10.tableZone')}</th>
                      <th style={{ padding: '6px 4px' }}>{t('v10.tableDate')}</th>
                      <th style={{ padding: '6px 4px' }}>{t('v10.tableCloud')}</th>
                      <th style={{ padding: '6px 4px' }}>NDVI</th>
                      <th style={{ padding: '6px 4px' }}>{t('v10.tableSurface')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s2Summary.zones.slice(0, 10).map(z => (
                      <tr key={z.pasture_id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '6px 4px', display: 'flex', alignItems: 'center', gap: 6 }}>
                          {z.thumbnail_url && (
                            <img src={z.thumbnail_url} alt={z.scene_id} style={{ width: 22, height: 22, borderRadius: 4, objectFit: 'cover' }} />
                          )}
                          <span style={{ fontWeight: 600 }}>{z.pasture_name.split(' ')[0]}</span>
                        </td>
                        <td style={{ padding: '6px 4px', fontFamily: 'var(--font-mono)' }}>{z.acquired_date}</td>
                        <td style={{ padding: '6px 4px', fontFamily: 'var(--font-mono)', color: '#38bdf8' }}>{z.live ? z.cloud_cover_pct + '%' : '—'}</td>
                        <td style={{ padding: '6px 4px', fontFamily: 'var(--font-mono)', color: '#5ad4a0' }}>
                          {z.live_ndvi.toFixed(2)} <small>{t(sentinelMethod(z))}</small>
                        </td>
                        <td style={{ padding: '6px 4px', color: 'var(--text-secondary)' }}>
                          {z.live ? t(`v10.s2Surface.${z.surface_status}`) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* 24-Zone Management Table */}
        <div className="spotlight-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h2 className="serif-h2" style={{ fontSize: '1.25rem' }}>{t('admin.registryTitle')}</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'var(--bg-deep)', border: '1px solid var(--border-strong)', borderRadius: 9, padding: '6px 10px', minWidth: 240 }}>
              <Search size={13} color="var(--text-muted)" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('admin.searchZones')}
                style={{ flex: 1, border: 'none', background: 'transparent', outline: 'none', fontSize: '0.8rem' }}
              />
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.79rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-strong)', color: 'var(--text-muted)', textAlign: 'left' }}>
                  <th style={{ padding: '8px 6px' }}>{t('common.zone')}</th>
                  <th style={{ padding: '8px 6px' }}>{t('common.province')}</th>
                  <th style={{ padding: '8px 6px' }}>{t('common.area')}</th>
                  <th style={{ padding: '8px 6px' }}>NDVI</th>
                  <th style={{ padding: '8px 6px' }}>{t('admin.watchFlag')}</th>
                  <th style={{ padding: '8px 6px', textAlign: 'right' }}>{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredZones.map((p) => {
                  const flagged = Boolean(flaggedZones[p.id])
                  return (
                    <tr key={p.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td style={{ padding: '9px 6px', fontWeight: 600 }}>{p.name}</td>
                      <td style={{ padding: '9px 6px', color: 'var(--text-secondary)' }}>{p.province}</td>
                      <td style={{ padding: '9px 6px', fontFamily: 'var(--font-mono)' }}>{Math.round(p.area_ha).toLocaleString()} {t('common.ha')}</td>
                      <td style={{ padding: '9px 6px', fontFamily: 'var(--font-mono)', color: p.ndvi >= 0.45 ? 'var(--meadow-bright)' : 'var(--wheat)' }}>
                        {p.ndvi.toFixed(2)}
                      </td>
                      <td style={{ padding: '9px 6px' }}>
                        <button
                          type="button"
                          className={flagged ? 'badge-demo' : 'badge-neutral'}
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleFlag(p.id)}
                        >
                          {flagged ? t('admin.priorityWatch') : t('admin.normal')}
                        </button>
                      </td>
                      <td style={{ padding: '9px 6px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 5 }}>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                            onClick={() => {
                              selectPasture(p.id, true)
                              navigate('/map')
                            }}
                          >
                            <MapIcon size={11} /> 3D
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                            onClick={() => {
                              selectPasture(p.id, false)
                              setFieldMode('roam')
                              navigate('/field')
                            }}
                          >
                            <Camera size={11} /> 360°
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                            onClick={async () => {
                              const snap = await api.pasture(p.id)
                              openOfficialAuditPdf(snap, simulation, soilWeather, prefs.uzsPerUsd, prefs.lang)
                              logAudit('PDF_PASSPORT', `Exported Official Audit PDF for ${p.name}`)
                            }}
                          >
                            <FileText size={11} /> PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Synced Field Notebook Observations (Web + Telegram) */}
        <div className="spotlight-card" data-testid="admin-synced-visits" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <NotebookPen size={16} color="var(--meadow-bright)" />
              <h2 style={{ fontSize: '0.98rem', fontWeight: 700, margin: 0 }}>{t('admin.visitsTitle')} ({syncedVisits.length})</h2>
            </div>
          </div>
          {syncedVisits.length === 0 ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{t('admin.visitsEmpty')}</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-strong)', color: 'var(--text-muted)', textAlign: 'left' }}>
                    <th style={{ padding: '7px 6px' }}>{t('conditions.date')}</th>
                    <th style={{ padding: '7px 6px' }}>{t('conditions.zone')}</th>
                    <th style={{ padding: '7px 6px' }}>{t('conditions.height')}</th>
                    <th style={{ padding: '7px 6px' }}>{t('conditions.water')}</th>
                    <th style={{ padding: '7px 6px' }}>GPS / Source</th>
                    <th style={{ padding: '7px 6px' }}>{t('conditions.note')}</th>
                    <th style={{ padding: '7px 6px' }} />
                  </tr>
                </thead>
                <tbody>
                  {syncedVisits.map((v) => (
                    <tr key={v.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td style={{ padding: '7px 6px', fontFamily: 'var(--font-mono)' }}>{v.visit_date}</td>
                      <td style={{ padding: '7px 6px' }}>{v.pasture_name || v.pasture_id}</td>
                      <td style={{ padding: '7px 6px', fontFamily: 'var(--font-mono)' }}>{v.grass_height_cm ?? '—'}</td>
                      <td style={{ padding: '7px 6px' }}>{t('conditions.' + v.water_status)}</td>
                      <td style={{ padding: '7px 6px', fontFamily: 'var(--font-mono)' }}>
                        {v.source}
                        {v.lat != null && v.lon != null ? ` (${v.lat.toFixed(2)}, ${v.lon.toFixed(2)})` : ''}
                      </td>
                      <td style={{ padding: '7px 6px' }}>{v.note || '—'}</td>
                      <td style={{ padding: '7px 6px' }}>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '3px 7px' }}
                          onClick={() => {
                            void api.deleteVisit(v.id).then(() => {
                              setSyncedVisits((prev) => prev.filter((item) => item.id !== v.id))
                            }).catch(() => {})
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Local Accounts + Live Activity Audit Log */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 16 }}>
          <div className="spotlight-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={16} color="var(--river)" />
              <h2 className="serif-h2" style={{ fontSize: '1.15rem' }}>{t('admin.localAccounts', { count: accounts.length })}</h2>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {accounts.map((a) => (
                <div key={a.id} className="card-block" style={{ padding: '9px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.79rem' }}>
                  <div>
                    <strong>{a.name}</strong> <span style={{ color: 'var(--text-muted)' }}>({a.email})</span>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{a.region}</div>
                  </div>
                  <span className={a.role === 'admin' ? 'badge-live' : 'badge-neutral'}>{a.role}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="spotlight-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShieldCheck size={16} color="var(--meadow)" />
                <h2 className="serif-h2" style={{ fontSize: '1.15rem' }}>{t('admin.auditTrail', { count: auditLog.length })}</h2>
              </div>
              <button type="button" className="btn-secondary" style={{ padding: '4px 8px', fontSize: '0.72rem' }} onClick={clearAudit}>
                <Trash2 size={12} /> {t('common.clear')}
              </button>
            </div>
            <div style={{ maxHeight: 240, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {auditLog.map((ev) => (
                <div key={ev.id} className="card-block" style={{ padding: '8px 11px', fontSize: '0.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: '0.69rem', color: 'var(--meadow-bright)' }}>
                    <span>{ev.action} · {ev.actor}</span>
                    <span style={{ color: 'var(--text-muted)' }}>{ev.at.slice(11, 19)}</span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{ev.detail}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Admin-Only Technical Gemini AI Health Matrix */}
        <div className="spotlight-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="admin-ai-health">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Cpu size={16} color="var(--meadow)" />
              <h2 className="serif-h2" style={{ fontSize: '1.15rem' }}>{t('settings.aiHealthTitle')}</h2>
            </div>
            <button
              type="button"
              className="btn-secondary"
              data-testid="btn-verify-gemini"
              disabled={verifyingAi}
              onClick={() => void verifyGeminiCapabilities()}
              style={{ fontSize: '0.76rem' }}
            >
              <RefreshCw size={13} className={verifyingAi ? 'spin-icon' : ''} />{' '}
              {verifyingAi ? t('settings.verifying') : t('settings.verifyGeminiNow')}
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
            {(['chat', 'vision', 'stt', 'tts', 'telegram'] as const).map((cap) => {
              const c = health?.capabilities?.[cap]
              const ok = Boolean(c?.configured) && c?.reachable !== false && !c?.last_error_code
              const rawCode = c?.last_error_code ?? ''
              const badgeLabel = rawCode
                ? rawCode.length > 14
                  ? 'UPSTREAM ERR'
                  : rawCode
                : ok
                  ? 'READY'
                  : 'UNCONFIGURED'
              return (
                <div key={cap} className="card-block" style={{ padding: 10, fontSize: '0.75rem', minWidth: 0, overflow: 'hidden' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong style={{ textTransform: 'uppercase', fontFamily: 'var(--font-mono)' }}>{cap}</strong>
                    <span
                      title={rawCode || badgeLabel}
                      className={ok ? 'badge-live' : 'badge-demo'}
                      style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    >
                      {badgeLabel}
                    </span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)', marginTop: 4, fontFamily: 'var(--font-mono)', fontSize: '0.7rem', wordBreak: 'break-word' }}>
                    {c?.provider ?? 'gemini'} · {c?.model ?? '—'}
                  </div>
                  <div style={{ color: 'var(--text-muted)', marginTop: 3, fontSize: '0.68rem' }}>
                    {c?.latency_ms != null ? `${c.latency_ms} ms` : t('settings.notProbedYet')}
                    {c?.last_verified_at ? ` · ${c.last_verified_at.slice(11, 19)}Z` : ''}
                  </div>
                  {c?.last_error && (
                    <div style={{ color: '#fca5a5', marginTop: 4, fontSize: '0.69rem' }}>{c.last_error}</div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* Admin-Only Technical Voice Engine & Routing Diagnostics */}
        <div className="spotlight-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="admin-tts-diagnostics">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Volume2 size={16} color="var(--sky)" />
            <div>
              <h2 className="serif-h2" style={{ fontSize: '1.15rem', margin: 0 }}>{t('admin.ttsDiagTitle')}</h2>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{t('admin.ttsDiagSub')}</div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
            {(ttsEngines.length ? ttsEngines : (health?.tts_engines ?? [])).map((eng) => (
              <div key={eng.id} className="card-block" style={{ padding: 12, fontSize: '0.75rem', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong style={{ fontSize: '0.82rem' }}>{eng.label}</strong>
                  <span className={eng.configured ? 'badge-live' : 'badge-demo'}>
                    {eng.default ? 'DEFAULT' : eng.configured ? 'CONFIGURED' : 'OFFLINE'}
                  </span>
                </div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                  id: {eng.id} · model: {eng.model}
                </div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                  UZ: {eng.voices?.uz ?? '—'} · RU: {eng.voices?.ru ?? '—'}
                </div>
                {eng.id === 'fish' && (
                  <div style={{ fontSize: '0.7rem', color: eng.muxlisa_status === 'insufficient_balance' ? '#fbbf24' : '#6ee7b7' }}>
                    Muxlisa status: {eng.muxlisa_status || (eng.muxlisa_configured ? 'configured' : 'unconfigured')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* V19 100% Free Scientific & Government APIs Catalog */}
        <div className="glass-surface" data-testid="admin-free-apis" style={{ padding: 20, marginTop: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Satellite size={16} color="#6ee7b7" />
                <span style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--text-primary)' }}>
                  {t('admin.freeApisTitle')}
                </span>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontFamily: 'var(--font-mono)',
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: 'rgba(16, 185, 129, 0.14)',
                    color: '#6ee7b7',
                    border: '1px solid rgba(16, 185, 129, 0.28)',
                  }}
                >
                  {freeApis ? `${freeApis.paid_apis_count} Paid APIs · ${freeApis.zero_key_count} Zero-Key` : '0 Paid APIs'}
                </span>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                {t('admin.freeApisSubtitle')}
              </div>
            </div>
            <button
              type="button"
              data-testid="btn-test-copernicus"
              disabled={cdseTesting}
              onClick={async () => {
                setCdseTesting(true)
                try {
                  const res = await api.testCopernicusOAuth()
                  setCdseResult(res)
                } finally {
                  setCdseTesting(false)
                }
              }}
              className="btn-secondary"
              style={{ fontSize: '0.78rem' }}
            >
              <RefreshCw size={13} className={cdseTesting ? 'spin' : undefined} />
              {t('admin.testCopernicus')}
            </button>
          </div>

          {cdseResult && (
            <div
              style={{
                marginTop: 12,
                padding: '10px 12px',
                borderRadius: 10,
                fontSize: '0.78rem',
                background: cdseResult.ok ? 'rgba(16, 185, 129, 0.1)' : 'rgba(245, 158, 11, 0.1)',
                border: `1px solid ${cdseResult.ok ? 'rgba(16, 185, 129, 0.3)' : 'rgba(245, 158, 11, 0.3)'}`,
                color: cdseResult.ok ? '#6ee7b7' : '#fbbf24',
              }}
            >
              <div>{cdseResult.message}</div>
              {cdseResult.sample_indices && (
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', marginTop: 4, color: 'var(--text-secondary)' }}>
                  NDVI: {cdseResult.sample_indices.ndvi}
                  {cdseResult.sample_indices.ndwi !== undefined ? ` · NDWI: ${cdseResult.sample_indices.ndwi}` : ''}
                  {cdseResult.sample_indices.ndmi !== undefined ? ` · NDMI: ${cdseResult.sample_indices.ndmi}` : ''}
                </div>
              )}
            </div>
          )}

          {freeApis && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14, marginTop: 14 }}>
              <div className="card-block" style={{ padding: 14 }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#6ee7b7', marginBottom: 8, textTransform: 'uppercase' }}>
                  Zero-Key Always-On ({freeApis.zero_key_count})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {freeApis.zero_key_apis.map((item) => (
                    <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, fontSize: '0.76rem' }}>
                      <div>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{item.name}</div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>{item.used_in}</div>
                      </div>
                      <span style={{ fontSize: '0.68rem', color: '#6ee7b7', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>
                        ACTIVE
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card-block" style={{ padding: 14 }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#38bdf8', marginBottom: 8, textTransform: 'uppercase' }}>
                  Free Optional Keys — No Credit Card ({freeApis.free_key_configured_count}/{freeApis.free_key_count})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {freeApis.free_key_apis.map((item) => (
                    <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, fontSize: '0.76rem' }}>
                      <div>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          {item.name}
                          <a
                            href={item.signup_url}
                            target="_blank"
                            rel="noreferrer"
                            style={{ color: '#38bdf8', display: 'inline-flex', alignItems: 'center' }}
                            title={item.signup_url}
                          >
                            <ExternalLink size={11} />
                          </a>
                        </div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>
                          {item.quota} · {item.env_keys.join(', ')}
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: '0.68rem',
                          fontFamily: 'var(--font-mono)',
                          whiteSpace: 'nowrap',
                          color: item.configured ? '#6ee7b7' : '#fbbf24',
                        }}
                      >
                        {item.configured ? 'READY' : 'OPTIONAL'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
