import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Cpu,
  Eye,
  Leaf,
  Loader2,
  ScanLine,
  Share2,
  ShieldAlert,
  Sparkles,
  Upload,
} from 'lucide-react'
import { CinematicPageIntro, SpotlightCard } from '../components/KineticUI'
import { api, type VisionAnalyzeResult, type VisionCvMetrics } from '../lib/api'
import { usePrefs } from '../lib/prefs'
import { asset } from '../lib/asset'
import { useApp } from '../lib/store'

interface SamplePreset {
  id: string
  label: string
  pastureId: string
  url: string
  subtitle: string
}

const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'zaamin',
    label: 'Zaamin Lush Meadow',
    pastureId: 'zaamin_alpine',
    url: asset('/samples/zaamin_meadow.jpg'),
    subtitle: 'Healthy Festuca & wild clover quadrat',
  },
  {
    id: 'kyzylkum',
    label: 'Kyzylkum Steppe',
    pastureId: 'central_kyzylkum',
    url: asset('/samples/kyzylkum_steppe.jpg'),
    subtitle: 'Semi-arid Artemisia & Izen shrubland',
  },
  {
    id: 'ustyurt',
    label: 'Ustyurt Saline Crust',
    pastureId: 'ustyurt_muynak',
    url: asset('/samples/ustyurt_saline.jpg'),
    subtitle: 'Degraded cracked crust & sparse stubble',
  },
]

function processQuadratCanvas(img: HTMLImageElement): {
  cv: VisionCvMetrics
  heatmapDataUrl: string
  compressedB64: string
} {
  const size = 240
  const srcCanvas = document.createElement('canvas')
  srcCanvas.width = size
  srcCanvas.height = size
  const sctx = srcCanvas.getContext('2d')!
  const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height)
  const sx = ((img.naturalWidth || img.width) - minSide) / 2
  const sy = ((img.naturalHeight || img.height) - minSide) / 2
  sctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size)

  const imgData = sctx.getImageData(0, 0, size, size)
  const d = imgData.data

  const outCanvas = document.createElement('canvas')
  outCanvas.width = size
  outCanvas.height = size
  const octx = outCanvas.getContext('2d')!
  const outImg = octx.createImageData(size, size)
  const od = outImg.data

  let exgSum = 0
  let variSum = 0
  let gliSum = 0
  let greenPx = 0
  let dryPx = 0
  let barePx = 0
  let saltPx = 0
  const totalPx = size * size

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255
    const g = d[i + 1] / 255
    const b = d[i + 2] / 255
    const sum = r + g + b + 0.0001
    const rn = r / sum
    const gn = g / sum
    const bn = b / sum

    const exg = 2 * gn - rn - bn
    const vari = (g - r) / (g + r - b + 0.001)
    const gli = (2 * g - r - b) / (2 * g + r + b + 0.001)

    exgSum += exg
    variSum += Math.max(-1, Math.min(1, vari))
    gliSum += Math.max(-1, Math.min(1, gli))

    const lum = 0.299 * r + 0.587 * g + 0.114 * b
    const sat = Math.max(r, g, b) - Math.min(r, g, b)

    if (exg > 0.045 && g > b * 1.02) {
      greenPx += 1
      od[i] = 16
      od[i + 1] = Math.min(255, Math.round(165 + exg * 220))
      od[i + 2] = 122
      od[i + 3] = 255
    } else if (lum > 0.68 && sat < 0.14) {
      saltPx += 1
      od[i] = 224
      od[i + 1] = 242
      od[i + 2] = 254
      od[i + 3] = 255
    } else if (r > b * 1.2 && lum > 0.36 && exg > -0.05) {
      dryPx += 1
      od[i] = 245
      od[i + 1] = 185
      od[i + 2] = 56
      od[i + 3] = 255
    } else {
      barePx += 1
      od[i] = 158
      od[i + 1] = 74
      od[i + 2] = 44
      od[i + 3] = 255
    }
  }

  octx.putImageData(outImg, 0, 0)

  const sendCanvas = document.createElement('canvas')
  sendCanvas.width = 384
  sendCanvas.height = 384
  sendCanvas.getContext('2d')!.drawImage(img, sx, sy, minSide, minSide, 0, 0, 384, 384)
  const compressedB64 = sendCanvas.toDataURL('image/jpeg', 0.8)

  return {
    cv: {
      exg_mean: Number((exgSum / totalPx).toFixed(3)),
      vari_mean: Number((variSum / totalPx).toFixed(3)),
      gli_mean: Number((gliSum / totalPx).toFixed(3)),
      green_cover_pct: Number(((greenPx / totalPx) * 100).toFixed(1)),
      dry_litter_pct: Number(((dryPx / totalPx) * 100).toFixed(1)),
      bare_soil_pct: Number(((barePx / totalPx) * 100).toFixed(1)),
      salinity_crust_pct: Number(((saltPx / totalPx) * 100).toFixed(1)),
    },
    heatmapDataUrl: outCanvas.toDataURL('image/png'),
    compressedB64,
  }
}

export function VisionDoctorPage() {
  const { index, selectedId, selectPasture } = useApp()
  const { t } = usePrefs()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [activePreset, setActivePreset] = useState<string>('zaamin')
  const [searchParams] = useSearchParams()
  const rawView = searchParams.get('view')
  const [previewUrl, setPreviewUrl] = useState<string>(asset('/samples/zaamin_meadow.jpg'))
  const [heatmapUrl, setHeatmapUrl] = useState<string>('')
  const [viewMode, setViewMode] = useState<'wipe' | 'split' | 'original' | 'heatmap'>(
    rawView === 'original' || rawView === 'heatmap' || rawView === 'wipe' || rawView === 'split' ? rawView : 'wipe',
  )
  const [wipePct, setWipePct] = useState(50)
  const [cvMetrics, setCvMetrics] = useState<VisionCvMetrics | null>(null)
  const [result, setResult] = useState<VisionAnalyzeResult | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tgNote, setTgNote] = useState<string | null>(null)

  useEffect(() => {
    if (rawView === 'original' || rawView === 'heatmap' || rawView === 'wipe' || rawView === 'split') {
      setViewMode(rawView)
    }
  }, [rawView])

  const decodeLocalCv = useCallback(async (imgUrl: string) => {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.crossOrigin = 'anonymous'
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Could not decode quadrat image'))
      el.src = imgUrl
    })
    const { cv, heatmapDataUrl, compressedB64 } = processQuadratCanvas(img)
    setCvMetrics(cv)
    setHeatmapUrl(heatmapDataUrl)
    return { cv, compressedB64 }
  }, [])

  const runAnalysisFromUrl = useCallback(async (imgUrl: string, targetPastureId: string) => {
    setAnalyzing(true)
    setError(null)
    setTgNote(null)
    try {
      const { cv, compressedB64 } = await decodeLocalCv(imgUrl)
      const res = await api.visionAnalyze(targetPastureId, compressedB64, 'image/jpeg', cv)
      setResult(res)
    } catch (e) {
      setResult(null)
      setError(e instanceof Error ? e.message : 'Vision analysis failed')
    } finally {
      setAnalyzing(false)
    }
  }, [decodeLocalCv])

  // Compute deterministic local RGB indices immediately on mount WITHOUT auto-calling live AI
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image()
          el.crossOrigin = 'anonymous'
          el.onload = () => resolve(el)
          el.onerror = () => reject(new Error('Could not decode quadrat image'))
          el.src = asset('/samples/zaamin_meadow.jpg')
        })
        if (!alive) return
        const { cv, heatmapDataUrl } = processQuadratCanvas(img)
        setCvMetrics(cv)
        setHeatmapUrl(heatmapDataUrl)
      } catch {
        // ignore sample decode errors offline
      }
    })()
    return () => { alive = false }
  }, [])

  const handlePresetClick = (preset: SamplePreset) => {
    setActivePreset(preset.id)
    setPreviewUrl(preset.url)
    selectPasture(preset.pastureId, false)
    void runAnalysisFromUrl(preset.url, preset.pastureId)
  }

  // NURA 3D Tour live ExG laser wipe sweep demonstration
  useEffect(() => {
    const timers: number[] = []
    const onNuraVision = () => {
      setViewMode('wipe')
      setWipePct(84)
      timers.push(window.setTimeout(() => setWipePct(45), 420))
      timers.push(window.setTimeout(() => setWipePct(18), 950))
      timers.push(window.setTimeout(() => setWipePct(52), 1650))
    }
    window.addEventListener('nura:vision-action', onNuraVision)
    return () => {
      timers.forEach((t) => window.clearTimeout(t))
      window.removeEventListener('nura:vision-action', onNuraVision)
    }
  }, [])

  const handleFileUpload = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result || '')
      if (!dataUrl) return
      setActivePreset('custom')
      setPreviewUrl(dataUrl)
      void runAnalysisFromUrl(dataUrl, selectedId)
    }
    reader.readAsDataURL(file)
  }

  const shareDiagnosisOnTelegram = () => {
    if (!result) return
    const diagnosis = result.diagnosis
    const verdictKey =
      diagnosis.grazing_verdict === 'GRAZE_NOW'
        ? 'vision.verdictGraze'
        : diagnosis.grazing_verdict === 'LIGHT_GRAZE_ONLY'
          ? 'vision.verdictLight'
          : 'vision.verdictRest'
    const report = [
      t('vision.shareReportTitle', { name: result.pasture_name }),
      `${t('vision.grade')}: ${diagnosis.condition_grade}`,
      `${t('vision.verdict')}: ${t(verdictKey)}`,
      `${t('vision.standingBiomass')}: ${diagnosis.estimated_biomass_kg_ha.toLocaleString()} kg DM/ha`,
      `${t('vision.safeLoad')}: ${diagnosis.recommended_sheep_per_ha_30d} ${t('vision.sheepHa')}`,
      `${t('vision.shareRgb')}: ${result.cv_metrics.green_cover_pct}% ${t('vision.green')} · ${result.cv_metrics.salinity_crust_pct}% ${t('vision.salt')}`,
      `${t('vision.shareSummary')}: ${diagnosis.agronomist_summary}`,
    ].join('\n')
    const shareUrl = new URL('https://t.me/share/url')
    shareUrl.searchParams.set('url', window.location.href)
    shareUrl.searchParams.set('text', report)

    const shareWindow = window.open(shareUrl.toString(), '_blank')
    if (!shareWindow) {
      setTgNote(t('vision.telegramPopupBlocked'))
      return
    }
    shareWindow.opener = null
    setTgNote(t('vision.telegramShareOpened'))
  }

  const diag = result?.diagnosis
  const verdictClass =
    diag?.grazing_verdict === 'GRAZE_NOW'
      ? 'optimal'
      : diag?.grazing_verdict === 'LIGHT_GRAZE_ONLY'
        ? 'caution'
        : 'overgrazing_alert'

  return (
    <div className="page-shell" data-testid="vision-doctor-page">
      <div className="page-container">
        <CinematicPageIntro
          eyebrow={t('vision.eyebrow')}
          title={t('vision.title')}
          subtitle={t('vision.sub')}
          rightSlot={
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', maxWidth: '100%' }}>
              <select
                aria-label={t('field.selectStation')}
                value={selectedId}
                onChange={(e) => selectPasture(e.target.value, false)}
                style={{ background: 'var(--bg-deep)', border: '1px solid var(--border-strong)', borderRadius: 9, padding: '8px 12px', fontSize: '0.83rem', maxWidth: '100%' }}
              >
                {index?.pastures.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.province})</option>
                ))}
              </select>
              <button
                type="button"
                className="btn-primary"
                data-testid="vision-run-btn"
                disabled={analyzing}
                onClick={() => void runAnalysisFromUrl(previewUrl, selectedId)}
              >
                {analyzing ? <Loader2 size={15} /> : <Cpu size={15} />} {t('vision.analyzeBtn')}
              </button>
              <button
                type="button"
                className="btn-secondary"
                data-testid="btn-upload-quadrat"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={15} /> {t('vision.uploadBtn')}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) handleFileUpload(f)
                }}
              />
            </div>
          }
        />

        {/* 3 Built-In Uzbekistan Field Quadrat Samples */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 12 }}>
          {SAMPLE_PRESETS.map((preset) => {
            const active = activePreset === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`vision-preset-${preset.id}`}
                onClick={() => handlePresetClick(preset)}
                className="card-block"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: 10,
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: active ? '#34d399' : 'var(--border-subtle)',
                  background: active ? 'rgba(16, 185, 129, 0.16)' : 'var(--bg-surface)',
                }}
              >
                <img
                  src={preset.url}
                  alt={t(`vision.preset.${preset.id}.title`)}
                  style={{ width: 54, height: 54, objectFit: 'cover', borderRadius: 10, flexShrink: 0, border: '1px solid var(--border-subtle)' }}
                />
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.86rem', color: active ? '#6ee7b7' : 'var(--text-primary)' }}>
                    {t(`vision.preset.${preset.id}.title`)}
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 2 }}>{t(`vision.preset.${preset.id}.sub`)}</div>
                </div>
              </button>
            )
          })}
        </div>

        {/* Main Stage: Left Interactive Laser Wipe Scanner + Right AgroPulse AI Diagnosis */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 18, alignItems: 'start' }}>
          <SpotlightCard delay={0.08} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#6ee7b7', letterSpacing: '0.06em' }}>
                <ScanLine size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> {t('vision.scannerTitle')}
              </span>
              <div className="segmented">
                {(['wipe', 'split', 'original', 'heatmap'] as const).map((m) => (
                  <button key={m} type="button" className={viewMode === m ? 'active' : ''} onClick={() => setViewMode(m)}>
                    {m === 'wipe' ? t('vision.modeWipe') : m === 'split' ? t('vision.modeSplit') : m === 'original' ? t('vision.modePhoto') : t('vision.modeMask')}
                  </button>
                ))}
              </div>
            </div>

            {viewMode === 'wipe' ? (
              <div
                data-testid="vision-visual-stage"
                style={{
                  position: 'relative',
                  width: '100%',
                  maxWidth: 420,
                  margin: '0 auto',
                  aspectRatio: '1 / 1',
                  borderRadius: 14,
                  overflow: 'hidden',
                  border: '1px solid rgba(52,211,153,0.35)',
                }}
              >
                <img
                  src={previewUrl}
                  alt="Field quadrat input"
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                />
                {heatmapUrl && (
                  <img
                    src={heatmapUrl}
                    alt="RGB spectral segmentation heatmap"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      clipPath: `inset(0 0 0 ${wipePct}%)`,
                    }}
                  />
                )}
                {analyzing && <div className="laser-scan-beam" />}
                {/* Neon Vertical Divider */}
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: `${wipePct}%`,
                    width: 2,
                    background: '#34d399',
                    boxShadow: '0 0 14px #34d399',
                    pointerEvents: 'none',
                  }}
                />
                <span className="badge-live" style={{ position: 'absolute', bottom: 10, left: 10, background: 'rgba(7,13,10,0.88)', pointerEvents: 'none' }}>
                  <Camera size={11} style={{ display: 'inline' }} /> {t('vision.photo')}
                </span>
                <span className="badge-live" style={{ position: 'absolute', bottom: 10, right: 10, background: 'rgba(7,13,10,0.88)', pointerEvents: 'none' }}>
                  <Eye size={11} style={{ display: 'inline' }} /> {t('vision.exgMask')}
                </span>
                <input
                  type="range"
                  aria-label={t('vision.wipeAria')}
                  min={2}
                  max={98}
                  value={wipePct}
                  onChange={(e) => setWipePct(Number(e.target.value))}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    opacity: 0,
                    cursor: 'ew-resize',
                    margin: 0,
                  }}
                />
              </div>
            ) : (
              <div
                data-testid="vision-visual-stage"
                style={{ display: 'grid', gridTemplateColumns: viewMode === 'split' ? '1fr 1fr' : '1fr', gap: 10, position: 'relative' }}
              >
                {(viewMode === 'split' || viewMode === 'original') && (
                  <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
                    <img src={previewUrl} alt={t('vision.fieldQuadratAlt')} style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', display: 'block' }} />
                    <span className="badge-live" style={{ position: 'absolute', bottom: 8, left: 8, background: 'rgba(7,13,10,0.88)' }}>{t('vision.original')}</span>
                  </div>
                )}
                {(viewMode === 'split' || viewMode === 'heatmap') && (
                  <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', border: '1px solid rgba(52,211,153,0.35)' }}>
                    {heatmapUrl ? (
                      <img src={heatmapUrl} alt={t('vision.heatmapAlt')} style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', display: 'block' }} />
                    ) : (
                      <div style={{ width: '100%', aspectRatio: '1 / 1', display: 'grid', placeItems: 'center', background: '#07110c' }}>
                        <Loader2 size={24} color="#34d399" />
                      </div>
                    )}
                    <span className="badge-live" style={{ position: 'absolute', bottom: 8, left: 8, background: 'rgba(7,13,10,0.88)' }}>{t('vision.maskLabel')}</span>
                  </div>
                )}
              </div>
            )}

            {cvMetrics && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="vision-cv-metrics">
                <div style={{ height: 12, borderRadius: 99, overflow: 'hidden', display: 'flex', background: 'var(--bg-deep)' }}>
                  <div style={{ width: `${cvMetrics.green_cover_pct}%`, background: '#10b981' }} />
                  <div style={{ width: `${cvMetrics.dry_litter_pct}%`, background: '#f59e0b' }} />
                  <div style={{ width: `${cvMetrics.bare_soil_pct}%`, background: '#9e4a2c' }} />
                  <div style={{ width: `${cvMetrics.salinity_crust_pct}%`, background: '#e0f2fe' }} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, fontSize: '0.73rem', fontFamily: 'var(--font-mono)' }}>
                  <div style={{ color: '#34d399' }}>● {t('vision.green')} {cvMetrics.green_cover_pct}%</div>
                  <div style={{ color: '#fbbf24' }}>● {t('vision.dry')} {cvMetrics.dry_litter_pct}%</div>
                  <div style={{ color: '#e28b67' }}>● {t('vision.bare')} {cvMetrics.bare_soil_pct}%</div>
                  <div style={{ color: '#e0f2fe' }}>● {t('vision.salt')} {cvMetrics.salinity_crust_pct}%</div>
                </div>
                <div className="metric-grid">
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('vision.exgIndex')}</div>
                    <div className="metric-chip-val" style={{ color: '#34d399' }}>{cvMetrics.exg_mean.toFixed(3)}</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('vision.variIndex')}</div>
                    <div className="metric-chip-val" style={{ color: '#38bdf8' }}>{cvMetrics.vari_mean.toFixed(3)}</div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('vision.gliIndex')}</div>
                    <div className="metric-chip-val" style={{ color: '#fbbf24' }}>{cvMetrics.gli_mean.toFixed(3)}</div>
                  </div>
                </div>
              </div>
            )}
          </SpotlightCard>

          <SpotlightCard delay={0.14} testId="vision-diagnosis-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.77rem', fontWeight: 700, color: '#6ee7b7', letterSpacing: '0.06em' }}>
                <Cpu size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> {t('vision.aiDiagTitle')}
              </span>
              {analyzing && (
                <span className="badge-demo">
                  <Loader2 size={11} style={{ display: 'inline' }} /> {t('vision.scanning')}
                </span>
              )}
              {!analyzing && diag && <span className="badge-live">{t('vision.grade')}: {diag.condition_grade.toUpperCase()}</span>}
            </div>

            {error && (
              <div className="status-banner overgrazing_alert" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={16} /> <span>{error}</span>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void runAnalysisFromUrl(previewUrl, selectedId)}
                  style={{ padding: '4px 10px', fontSize: '0.74rem' }}
                >
                  {t('common.retry')}
                </button>
              </div>
            )}

            {!diag && !error && !analyzing && (
              <div className="card-block" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                {t('vision.localReadyHint')}
              </div>
            )}

            {diag ? (
              <>
                <div className={`status-banner ${verdictClass}`}>
                  {diag.grazing_verdict === 'GRAZE_NOW' ? <CheckCircle2 size={18} /> : <ShieldAlert size={18} />}
                  <div>
                    <strong>
                      {t('vision.verdict')}: {diag.grazing_verdict === 'GRAZE_NOW' ? t('vision.verdictGraze') : diag.grazing_verdict === 'LIGHT_GRAZE_ONLY' ? t('vision.verdictLight') : t('vision.verdictRest')}
                    </strong>
                    <div style={{ fontSize: '0.82rem', marginTop: 4, lineHeight: 1.5 }}>{diag.agronomist_summary}</div>
                  </div>
                </div>

                <div className="metric-grid">
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('vision.standingBiomass')}</div>
                    <div className="metric-chip-val" style={{ color: '#34d399' }}>
                      {diag.estimated_biomass_kg_ha.toLocaleString()} kg/ha
                    </div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('vision.safeLoad')}</div>
                    <div className="metric-chip-val" style={{ color: '#fbbf24' }}>
                      {diag.recommended_sheep_per_ha_30d} {t('vision.sheepHa')}
                    </div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('vision.nasaPrecip')}</div>
                    <div className="metric-chip-val" style={{ color: '#38bdf8' }}>
                      {result.nasa_power.annual_precip_mm} mm/yr
                    </div>
                  </div>
                  <div className="metric-chip">
                    <div className="metric-chip-lbl">{t('vision.nasaWetness')}</div>
                    <div className="metric-chip-val">{Math.round(result.nasa_power.root_zone_wetness_0_1 * 100)}%</div>
                  </div>
                </div>

                <div className="card-block" style={{ padding: 12, display: 'grid', gap: 8 }}>
                  <div>
                    <div style={{ fontSize: '0.73rem', color: '#6ee7b7', fontWeight: 700, marginBottom: 4 }}>
                      <Leaf size={12} style={{ display: 'inline' }} /> {t('vision.detectedFlora')}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {diag.detected_species.map((sp) => (
                        <span key={sp} className="badge-live" style={{ background: 'rgba(16,185,129,0.12)' }}>{sp}</span>
                      ))}
                    </div>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{t('vision.soilCrust')}:</strong> {diag.soil_crust_diagnosis}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: diag.toxic_or_invasive_alert === 'None detected' ? '#6ee7b7' : '#fbbf24' }}>
                    <strong>{t('vision.toxicScreen')}:</strong> {diag.toxic_or_invasive_alert}
                  </div>
                </div>

                {result.plantnet?.matches && result.plantnet.matches.length > 0 && (
                  <div className="card-block" data-testid="vision-plantnet-card" style={{ padding: 12 }}>
                    <div style={{ fontSize: '0.73rem', color: '#6ee7b7', fontWeight: 700, marginBottom: 6 }}>
                      {t('vision.plantnetTitle')}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {result.plantnet.matches.map((m) => (
                        <div
                          key={m.scientific_name}
                          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', gap: 8 }}
                        >
                          <span style={{ color: m.toxic_watch ? '#fbbf24' : 'var(--text-primary)' }}>
                            <em>{m.scientific_name}</em>
                            {m.common_names?.[0] ? ` (${m.common_names[0]})` : ''}
                          </span>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: m.toxic_watch ? '#fbbf24' : '#6ee7b7' }}>
                            {t('vision.plantnetMatch')}: {m.score_pct}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="card-block" style={{ padding: 12 }}>
                  <div style={{ fontSize: '0.73rem', color: '#fbbf24', fontWeight: 700, marginBottom: 6 }}>
                    <Sparkles size={12} style={{ display: 'inline' }} /> {t('vision.actions')}
                  </div>
                  <ol style={{ margin: 0, paddingLeft: 18, fontSize: '0.81rem', color: 'var(--text-secondary)', display: 'grid', gap: 5, lineHeight: 1.45 }}>
                    {diag.action_steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={shareDiagnosisOnTelegram}
                    style={{ borderColor: 'rgba(52,211,153,0.45)', color: '#6ee7b7' }}
                  >
                    <Share2 size={14} /> {t('vision.sendTg')}
                  </button>
                  {tgNote && <span style={{ fontSize: '0.77rem', color: '#fbbf24' }}>{tgNote}</span>}
                </div>
              </>
            ) : (
              <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>
                {t('vision.running')}
              </div>
            )}
          </SpotlightCard>
        </div>
      </div>
    </div>
  )
}
