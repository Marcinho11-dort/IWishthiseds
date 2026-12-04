import { useState } from 'react'
import { motion } from 'motion/react'
import { AlertTriangle, CheckCircle2, Database, Eye, RotateCcw, Upload } from 'lucide-react'
import { api, type IngestPreviewResult } from '../lib/api'
import { formatSourceKind } from '../lib/formatLabels'
import { usePrefs } from '../lib/prefs'
import { useApp } from '../lib/store'

const SAMPLE_CSV = `id,name,province,lon,lat,area_ha,ndvi,biomass_kg_ha
official_sarykamysh,Sarykamysh Spring Plot,Karakalpakstan,57.42,42.18,2200,0.48,1150
official_bakhmal,Bakhmal High Meadow,Jizzakh,67.62,39.71,1950,0.74,2100`

export function SourcesPage() {
  const { prefs, t } = usePrefs()
  const { index, refreshAll } = useApp()
  const baseline = index?.version === 'uz-pasture-v2.0'
  const sourceLabel = (key: string, fallback: string) => {
    const value = t(key)
    return baseline && value !== key ? value : fallback
  }
  const [filename, setFilename] = useState('hackathon_official.csv')
  const [content, setContent] = useState(SAMPLE_CSV)
  const [preview, setPreview] = useState<IngestPreviewResult | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const handlePreview = async (nameArg = filename, txtArg = content) => {
    setBusy(true)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      const res = await api.previewDataset(nameArg, txtArg)
      setPreview(res)
    } catch (e) {
      setErrorMsg((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleUpload = async () => {
    setBusy(true)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      const res = await api.uploadDataset(filename, content)
      await refreshAll()
      setPreview(null)
      setStatusMsg(t('sources.activated', { title: res.title, count: res.pasture_count }))
    } catch (e) {
      setErrorMsg((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleReset = async () => {
    setBusy(true)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      await api.resetDataset()
      await refreshAll()
      setPreview(null)
      setStatusMsg(t('hub.data.restored'))
    } catch (e) {
      setErrorMsg((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return
    const text = await file.text()
    setFilename(file.name)
    setContent(text)
    await handlePreview(file.name, text)
  }

  return (
    <div className="page-shell" data-testid="sources-page">
      <div className="page-container">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <span className="badge-live">{t('sources.badge')}</span>
          <h1 className="serif-h2" style={{ fontSize: 'clamp(1.9rem, 3.2vw, 2.7rem)', marginTop: 8 }}>
            {t('extra.sourcesTitle')}
          </h1>
        </motion.div>

        <div className="card-block" style={{ fontSize: '0.86rem', lineHeight: 1.6, color: 'var(--text-secondary)' }}>
          <strong style={{ color: '#f1f7f3' }}>{t('sources.notice')} ({index?.version}):</strong> {baseline ? t('sources.baseline') : index?.disclosure}
        </div>

        {/* Source Catalog */}
        <section data-testid="sources-catalog" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 14 }}>
          {(index?.sources ?? []).map(src => (
            <div key={src.id} className="glass-surface" style={{ padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <Database size={16} color={src.kind === 'demo_fixture' ? '#fbbf24' : '#34d399'} />
                <span className={src.kind === 'demo_fixture' ? 'badge-demo' : 'badge-live'}>
                  {sourceLabel(`sources.kind.${src.kind}`, src.kind.replaceAll('_', ' '))}
                </span>
              </div>
              <strong style={{ fontSize: '0.96rem', display: 'block', marginBottom: 6 }}>{sourceLabel(`sources.${src.id}.title`, src.title)}</strong>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{sourceLabel(`sources.${src.id}.notes`, src.notes)}</div>
              {src.url && (
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: 8, wordBreak: 'break-all' }}>
                  {src.url}
                </div>
              )}
            </div>
          ))}
        </section>

        {/* Inline Hackathon Uploader */}
        <section className="glass-surface" data-testid="sources-uploader" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <Upload size={18} color="#6ee7b7" />
            <strong style={{ fontSize: '1.05rem' }}>{t('sources.uploadTitle')}</strong>
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
            <label className="btn-secondary" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> {t('sources.chooseFile')} ({filename})
              <input
                type="file"
                accept=".geojson,.json,.csv"
                onChange={e => { void handleFilePick(e.target.files?.[0]) }}
                style={{ display: 'none' }}
              />
            </label>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {t('sources.accepts')}
            </span>
          </div>

          <textarea
            value={content}
            onChange={e => {
              setContent(e.target.value)
              setPreview(null)
            }}
            aria-label={t('sources.uploadTitle')}
            rows={7}
            style={{
              width: '100%',
              background: '#070c09',
              border: '1px solid var(--border-subtle)',
              borderRadius: 12,
              padding: 12,
              fontFamily: 'var(--font-mono)',
              fontSize: '0.77rem',
              color: '#d1fae5',
              marginBottom: 12,
            }}
          />

          {preview && (
            <div
              className={`card-block`}
              data-testid="ingest-preview-card"
              style={{
                marginBottom: 12,
                borderColor: preview.valid ? 'rgba(52, 211, 153, 0.35)' : 'rgba(248, 113, 113, 0.45)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ color: preview.valid ? '#6ee7b7' : '#fca5a5' }}>
                  {preview.valid
                    ? t('ingest.previewReady', { count: preview.pasture_count, name: preview.filename })
                    : t('ingest.previewInvalid')}
                </strong>
                <span className="badge-neutral">{formatSourceKind(preview.source_kind, prefs.lang)}</span>
              </div>
              {preview.errors.length > 0 && (
                <ul style={{ margin: '0 0 8px 18px', padding: 0, color: '#fca5a5', fontSize: '0.78rem' }}>
                  {preview.errors.map((err, i) => <li key={i}>{err}</li>)}
                </ul>
              )}
              {preview.warnings.length > 0 && (
                <div style={{ fontSize: '0.77rem', color: '#fde68a', marginBottom: 8 }}>
                  <AlertTriangle size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                  {preview.warnings.join(' · ')}
                </div>
              )}
              {preview.provenance_summary && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 8, fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  <div><strong style={{ color: '#6ee7b7' }}>{t('ingest.fromUser')}:</strong> {preview.provenance_summary.from_user.join(', ') || '—'}</div>
                  <div><strong style={{ color: '#7dd3fc' }}>{t('ingest.computed')}:</strong> {preview.provenance_summary.computed.join(', ') || '—'}</div>
                  <div><strong style={{ color: '#fde68a' }}>{t('ingest.synthesized')}:</strong> {preview.provenance_summary.synthesized.join(', ') || '—'}</div>
                  <div><strong style={{ color: '#fca5a5' }}>{t('ingest.missing')}:</strong> {preview.provenance_summary.missing.join(', ') || '—'}</div>
                </div>
              )}
            </div>
          )}

          {statusMsg && (
            <div className="status-banner optimal" style={{ marginBottom: 12 }}>
              <CheckCircle2 size={16} /> <div>{statusMsg}</div>
            </div>
          )}
          {errorMsg && (
            <div className="status-banner overgrazing_alert" style={{ marginBottom: 12 }}>
              <div>{errorMsg}</div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => void handleReset()}>
              <RotateCcw size={14} /> {t('hub.data.reset')}
            </button>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn-secondary" disabled={busy} onClick={() => void handlePreview()} data-testid="btn-preview-upload">
                <Eye size={14} /> {t('ingest.previewBtn')}
              </button>
              <button type="button" className="btn-primary" disabled={busy || (preview !== null && !preview.valid)} onClick={() => void handleUpload()} data-testid="btn-activate-upload">
                <Upload size={14} /> {t('sources.activate')}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
