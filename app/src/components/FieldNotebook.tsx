import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { CloudCheck, CloudOff, Download, ImagePlus, MapPin, NotebookPen } from 'lucide-react'
import { api, type FieldVisitRecord } from '../lib/api'
import { usePrefs } from '../lib/prefs'
import { downloadUtf8BomCsv } from '../lib/exportCsv'

type Water = 'unknown' | 'available' | 'dry'

interface Visit {
  date: string
  height: number | null
  water: Water
  note: string
  lat?: number | null
  lon?: number | null
  photoDataUrl?: string | null
  source?: 'web' | 'telegram'
  synced?: boolean
}

interface QueuedVisit {
  localKey: string
  payload: {
    pasture_id: string
    dataset_version: string
    visit_date: string
    grass_height_cm: number | null
    water_status: Water
    note: string
    lat?: number | null
    lon?: number | null
    photo_b64?: string
  }
}

const QUEUE_KEY = 'agropulse.visit.queue.v1'

function safePhotoDataUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null
  return /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i.test(url.trim()) ? url.trim() : null
}

function readQueue(): QueuedVisit[] {
  try {
    const raw = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]')
    return Array.isArray(raw) ? (raw as QueuedVisit[]) : []
  } catch {
    return []
  }
}

function writeQueue(items: QueuedVisit[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(items))
  } catch {
    // ignore storage quota errors
  }
}

function readLocalVisits(prefix: string): { key: string; visit: Visit }[] {
  const visits: { key: string; visit: Visit }[] = []
  for (const key of Object.keys(localStorage).sort().reverse()) {
    if (!key.startsWith(prefix)) continue
    try {
      const entry = JSON.parse(localStorage.getItem(key) || 'null') as Visit | null
      if (
        entry &&
        /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
        ['unknown', 'available', 'dry'].includes(entry.water) &&
        typeof entry.note === 'string' &&
        (entry.height === null || Number.isFinite(entry.height))
      ) {
        visits.push({ key, visit: entry })
      }
    } catch {
      /* An unreadable entry does not hide the other visits. */
    }
  }
  return visits.sort((a, b) => b.visit.date.localeCompare(a.visit.date))
}

function mergeVisits(localItems: Visit[], remoteItems: FieldVisitRecord[]): Visit[] {
  const sig = (v: { date: string; height: number | null; water: string; note: string }) =>
    `${v.date}|${v.height ?? ''}|${v.water}|${v.note.trim()}`
  const merged = new Map<string, Visit>()
  for (const item of localItems) {
    merged.set(sig(item), item)
  }
  for (const rem of remoteItems) {
    const water: Water = rem.water_status === 'available' || rem.water_status === 'dry' ? rem.water_status : 'unknown'
    const mapped: Visit = {
      date: rem.visit_date,
      height: rem.grass_height_cm ?? null,
      water,
      note: rem.note || '',
      lat: rem.lat ?? null,
      lon: rem.lon ?? null,
      photoDataUrl: safePhotoDataUrl(rem.photo_b64),
      source: rem.source === 'telegram' ? 'telegram' : 'web',
      synced: true,
    }
    const key = sig(mapped)
    const prev = merged.get(key)
    merged.set(key, prev ? { ...prev, ...mapped, synced: true } : mapped)
  }
  return Array.from(merged.values()).sort((a, b) => b.date.localeCompare(a.date))
}

async function compressPhoto(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('read failed'))
    reader.readAsDataURL(file)
  })
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('decode failed'))
    el.src = dataUrl
  })
  const maxDim = 640
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1))
  const w = Math.max(1, Math.round((img.width || 1) * scale))
  const h = Math.max(1, Math.round((img.height || 1) * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return dataUrl
  ctx.drawImage(img, 0, 0, w, h)
  let out = canvas.toDataURL('image/jpeg', 0.68)
  if (out.length > 115000) {
    out = canvas.toDataURL('image/jpeg', 0.45)
  }
  return out
}

function localToday() {
  const d = new Date()
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
}

export function FieldNotebook({ zone, name, version }: { zone: string; name: string; version: string }) {
  const { t } = usePrefs()
  const prefix = 'agropulse.visit.v1/' + encodeURIComponent(version) + '/' + encodeURIComponent(zone) + '/'
  const [visits, setVisits] = useState<Visit[]>([])
  const [status, setStatus] = useState('')
  const [date, setDate] = useState(localToday)
  const [height, setHeight] = useState('')
  const [water, setWater] = useState<Water>('unknown')
  const [note, setNote] = useState('')
  const [gps, setGps] = useState<{ lat: number; lon: number } | null>(null)
  const [gpsMsg, setGpsMsg] = useState('')
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null)
  const [cloudSynced, setCloudSynced] = useState(false)
  const [queuedCount, setQueuedCount] = useState(() => readQueue().length)
  const photoInputRef = useRef<HTMLInputElement>(null)

  const syncWithServer = useCallback(async () => {
    const localRows = readLocalVisits(prefix).map((x) => x.visit)
    setVisits(localRows)
    const queue = readQueue()
    setQueuedCount(queue.length)
    try {
      if (queue.length > 0 && navigator.onLine !== false) {
        const remaining: QueuedVisit[] = []
        for (const item of queue) {
          try {
            await api.createVisit(item.payload)
            try {
              const raw = localStorage.getItem(item.localKey)
              if (raw) {
                const parsed = JSON.parse(raw) as Visit
                localStorage.setItem(item.localKey, JSON.stringify({ ...parsed, synced: true }))
              }
            } catch {
              // ignore
            }
          } catch {
            remaining.push(item)
          }
        }
        writeQueue(remaining)
        setQueuedCount(remaining.length)
      }
      const remote = await api.listVisits(zone)
      setCloudSynced(true)
      const freshLocal = readLocalVisits(prefix).map((x) => x.visit)
      setVisits(mergeVisits(freshLocal, remote.visits || []))
    } catch {
      setCloudSynced(false)
    }
  }, [prefix, zone])

  useEffect(() => {
    let active = true
    function refreshLocalOnly() {
      try {
        const localRows = readLocalVisits(prefix).map((x) => x.visit)
        if (active) setVisits(localRows)
      } catch {
        if (active) setStatus('storage')
      }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === null || event.key.startsWith(prefix)) refreshLocalOnly()
    }
    function onOnline() {
      void syncWithServer()
    }
    refreshLocalOnly()
    void syncWithServer()
    window.addEventListener('storage', onStorage)
    window.addEventListener('online', onOnline)
    return () => {
      active = false
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('online', onOnline)
    }
  }, [prefix, syncWithServer])

  function handleGps() {
    if (!navigator.geolocation) {
      setGpsMsg(t('conditions.gpsErr'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4))
        const lon = Number(pos.coords.longitude.toFixed(4))
        setGps({ lat, lon })
        setGpsMsg(t('conditions.gpsSet').replace('{lat}', String(lat)).replace('{lon}', String(lon)))
      },
      () => setGpsMsg(t('conditions.gpsErr')),
      { enableHighAccuracy: false, timeout: 5000 }
    )
  }

  async function handlePhoto(ev: ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0]
    ev.target.value = ''
    if (!file) return
    try {
      const compressed = await compressPhoto(file)
      setPhotoDataUrl(compressed)
    } catch {
      // ignore invalid image
    }
  }

  function save(event: FormEvent) {
    event.preventDefault()
    if (!height && water === 'unknown' && !note.trim()) {
      setStatus('invalid')
      return
    }
    const parsedHeight = height === '' ? null : Number(height)
    const entry: Visit = {
      date,
      height: parsedHeight,
      water,
      note: note.trim(),
      lat: gps?.lat ?? null,
      lon: gps?.lon ?? null,
      photoDataUrl,
      source: 'web',
      synced: false,
    }
    let key = ''
    try {
      // Separate keys let two tabs append to the same notebook independently.
      key = prefix + Date.now() + '-' + Array.from(crypto.getRandomValues(new Uint32Array(2))).join('-')
      localStorage.setItem(key, JSON.stringify(entry))
      setVisits(readLocalVisits(prefix).map((x) => x.visit))
      setHeight('')
      setWater('unknown')
      setNote('')
      setGps(null)
      setGpsMsg('')
      setPhotoDataUrl(null)
      setStatus('saved')
    } catch {
      setStatus('storage')
      return
    }

    const payload = {
      pasture_id: zone,
      dataset_version: version,
      visit_date: entry.date,
      grass_height_cm: parsedHeight,
      water_status: entry.water,
      note: entry.note,
      lat: entry.lat ?? null,
      lon: entry.lon ?? null,
      photo_b64: entry.photoDataUrl || '',
    }

    window.dispatchEvent(new CustomEvent('agropulse:visit-saved', { detail: { zone } }))

    void api
      .createVisit(payload)
      .then(() => {
        try {
          localStorage.setItem(key, JSON.stringify({ ...entry, synced: true }))
        } catch {
          // ignore
        }
        setCloudSynced(true)
        window.dispatchEvent(new CustomEvent('agropulse:visit-saved', { detail: { zone } }))
      })
      .catch(() => {
        const nextQueue = [...readQueue(), { localKey: key, payload }]
        writeQueue(nextQueue)
        setQueuedCount(nextQueue.length)
        setCloudSynced(false)
      })
  }

  function download() {
    const safeText = (value: string) => (/^\s*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value)
    downloadUtf8BomCsv('agropulse-visits-' + zone + '.csv', [
      ['dataset_version', 'pasture_id', t('conditions.zone'), t('conditions.date'), t('conditions.height'), t('conditions.water'), t('conditions.note')],
      ...visits.map((v) => [safeText(version), safeText(zone), safeText(name), v.date, v.height, t('conditions.' + v.water), safeText(v.note)]),
    ])
  }

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <p style={{ margin: 0 }}>{t('conditions.local')}</p>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {cloudSynced && (
            <span
              data-testid="visit-synced-badge"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: '0.72rem',
                padding: '2px 8px',
                borderRadius: 999,
                background: 'rgba(16, 185, 129, 0.14)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                color: '#6ee7b7',
              }}
            >
              <CloudCheck size={12} /> {t('conditions.syncedBadge')}
            </span>
          )}
          {queuedCount > 0 && (
            <span
              data-testid="visit-queued-badge"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: '0.72rem',
                padding: '2px 8px',
                borderRadius: 999,
                background: 'rgba(245, 158, 11, 0.14)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: '#fcd34d',
              }}
            >
              <CloudOff size={12} /> {t('conditions.queuedBadge').replace('{count}', String(queuedCount))}
            </span>
          )}
        </div>
      </div>

      <form className="visit-form" onSubmit={save}>
        <label>
          {t('conditions.date')}
          <input required type="date" value={date} max={localToday()} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label>
          {t('conditions.height')}
          <input type="number" min="0" step="0.1" inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value)} />
        </label>
        <label>
          {t('conditions.water')}
          <select value={water} onChange={(e) => setWater(e.target.value as Water)}>
            {(['unknown', 'available', 'dry'] as const).map((w) => (
              <option key={w} value={w}>
                {t('conditions.' + w)}
              </option>
            ))}
          </select>
        </label>
        <label className="visit-wide">
          {t('conditions.note')}
          <textarea maxLength={1500} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>

        <div className="visit-wide" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="btn-secondary" data-testid="btn-visit-gps" onClick={handleGps} style={{ padding: '6px 10px', fontSize: '0.76rem' }}>
            <MapPin size={13} /> {t('conditions.gpsBtn')}
          </button>
          <button type="button" className="btn-secondary" data-testid="btn-visit-photo" onClick={() => photoInputRef.current?.click()} style={{ padding: '6px 10px', fontSize: '0.76rem' }}>
            <ImagePlus size={13} /> {t('conditions.photoBtn')}
          </button>
          <input ref={photoInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => void handlePhoto(e)} />
          {gpsMsg && <span style={{ fontSize: '0.73rem', color: gps ? '#6ee7b7' : '#fca5a5', fontFamily: 'var(--font-mono)' }}>{gpsMsg}</span>}
          {safePhotoDataUrl(photoDataUrl) && <img src={safePhotoDataUrl(photoDataUrl)!} alt="" style={{ width: 34, height: 34, borderRadius: 6, objectFit: 'cover', border: '1px solid var(--border-strong)' }} />}
        </div>

        <button className="btn-primary visit-wide" type="submit">
          <NotebookPen size={16} />
          {t('conditions.save')}
        </button>
      </form>

      <div role="status" className="visit-status">
        {status && t('conditions.' + status)}
      </div>

      <div className="visit-history-heading">
        <h3>
          {t('conditions.history')} · {visits.length}
        </h3>
        {visits.length > 0 && (
          <button className="btn-secondary" type="button" onClick={download} aria-label={t('conditions.csv')} title={t('conditions.csv')}>
            <Download size={15} /> CSV
          </button>
        )}
      </div>

      {!visits.length && <p>{t('conditions.none')}</p>}
      <ul className="visit-history">
        {visits.map((v, i) => (
          <li key={i}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <time dateTime={v.date}>{v.date}</time>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                {v.lat != null && v.lon != null && (
                  <span style={{ fontFamily: 'var(--font-mono)' }}>
                    {v.lat.toFixed(3)}, {v.lon.toFixed(3)}
                  </span>
                )}
                {v.source === 'telegram' && <span style={{ color: '#38bdf8', fontWeight: 700 }}>Telegram</span>}
              </div>
            </div>
            <span>
              {v.height !== null && (
                <>
                  {t('conditions.height')} · {v.height} /{' '}
                </>
              )}
              {t('conditions.water')} · {t('conditions.' + v.water)}
            </span>
            {v.note && <p>{v.note}</p>}
            {safePhotoDataUrl(v.photoDataUrl) && <img src={safePhotoDataUrl(v.photoDataUrl)!} alt="" style={{ marginTop: 6, maxWidth: 160, maxHeight: 110, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--border-subtle)' }} />}
          </li>
        ))}
      </ul>
    </>
  )
}
