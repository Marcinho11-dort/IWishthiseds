import { parseSSE } from './sse'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { API } from './api'
import { executeUiAction } from './actions'
import type { Lang } from './i18n'
import { usePrefs } from './prefs'
import { speech } from './speech'
import { useApp } from './store'

export interface ChatAction { name: string; ok: boolean; summary: string }

export interface ChatAttachment {
  name: string
  kind: 'file'
  textContext: string
}

export interface Msg {
  id: string
  role: 'user' | 'assistant'
  text: string
  status: 'pending' | 'streaming' | 'done' | 'error' | 'cancelled'
  errorCode?: string
  actions: ChatAction[]
  attachment?: { name: string; kind: 'file' }
  provider?: string
  createdAt?: string
}

export interface ChatThread {
  id: string
  title: string
  updatedAt: string
  messages: Msg[]
}

export type AgentState = 'idle' | 'typing' | 'listening' | 'thinking' | 'speaking' | 'ack' | 'error' | 'greeting'

const THREADS_KEY = 'agropulse_ai_threads_v9'
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))
const SESSION = uid()

function makeEmptyThread(lang: Lang = 'en'): ChatThread {
  const title =
    lang === 'uz'
      ? 'Yangi suhbat'
      : lang === 'ru'
        ? 'Новый разговор'
        : lang === 'kaa'
          ? 'Jańa sáwbet'
          : 'New conversation'
  return { id: uid(), title, updatedAt: new Date().toISOString(), messages: [] }
}

function loadThreads(): ChatThread[] {
  try {
    localStorage.removeItem('agropulse_ai_threads_v8')
    const raw = localStorage.getItem(THREADS_KEY)
    if (!raw) return [makeEmptyThread()]
    const parsed = JSON.parse(raw) as ChatThread[]
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [makeEmptyThread()]
  } catch {
    return [makeEmptyThread()]
  }
}

interface AssistantCtx {
  threads: ChatThread[]
  activeThreadId: string
  messages: Msg[]
  busy: boolean
  agent: AgentState
  statusText: string
  micState: 'idle' | 'recording' | 'transcribing' | 'denied' | 'unsupported' | 'error'
  micError: string | null
  setTyping: (b: boolean) => void
  ask: (q: string, attachment?: ChatAttachment | null) => void
  stop: () => void
  startMic: () => void
  stopMic: () => void
  open: boolean
  setOpen: (b: boolean) => void
  fullscreen: boolean
  setFullscreen: (b: boolean) => void
  newThread: () => void
  selectThread: (id: string) => void
  deleteThread: (id: string) => void
  clearAllThreads: () => void
  prepareAttachment: (file: File) => Promise<ChatAttachment>
  greet: () => void
}

const Ctx = createContext<AssistantCtx | null>(null)
// eslint-disable-next-line react-refresh/only-export-components
export const useAssistant = () => {
  const c = useContext(Ctx)
  if (!c) throw new Error('no assistant')
  return c
}

export function AssistantProvider({ children }: { children: ReactNode }) {
  const app = useApp()
  const { prefs } = usePrefs()
  const navigate = useNavigate()
  const location = useLocation()
  const appRef = useRef(app)
  const prefsRef = useRef(prefs)
  const navRef = useRef(navigate)
  const locRef = useRef(location)
  useEffect(() => {
    appRef.current = app
    prefsRef.current = prefs
    navRef.current = navigate
    locRef.current = location
  })

  const [threads, setThreads] = useState<ChatThread[]>(() => loadThreads())
  const [activeThreadId, setActiveThreadId] = useState<string>(() => loadThreads()[0].id)
  const [busy, setBusy] = useState(false)
  const [agent, setAgent] = useState<AgentState>('idle')
  const [statusText, setStatusText] = useState('')
  const [open, setOpen] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [typing, setTypingState] = useState(false)
  const [micState, setMic] = useState<AssistantCtx['micState']>('idle')
  const [micError, setMicError] = useState<string | null>(null)
  const cur = useRef<{ id: string; threadId: string; ctrl: AbortController } | null>(null)
  const askSeqRef = useRef(0)
  const flash = useRef<number | null>(null)
  const rec = useRef<{ mr: MediaRecorder; chunks: Blob[]; stream: MediaStream } | null>(null)

  const [, force] = useState(0)
  useEffect(() => speech.subscribe(() => force((n) => n + 1)), [])
  const prevVoiceRef = useRef({ lang: prefs.lang, engine: prefs.ttsEngine })
  useEffect(() => {
    speech.setDefaultLang(prefs.lang)
    speech.setDefaultProvider(prefs.ttsEngine)
    if (prevVoiceRef.current.lang !== prefs.lang || prevVoiceRef.current.engine !== prefs.ttsEngine) {
      prevVoiceRef.current = { lang: prefs.lang, engine: prefs.ttsEngine }
      speech.stop()
    }
  }, [prefs.lang, prefs.ttsEngine])

  // Persist conversation threads safely to localStorage (omit giant data URLs from storage)
  useEffect(() => {
    try {
      const compact = threads.slice(0, 20).map((th) => ({
        ...th,
        messages: th.messages.slice(-40).map((m) => ({
          ...m,
          attachment: m.attachment ? { name: m.attachment.name, kind: m.attachment.kind } : undefined,
        })),
      }))
      localStorage.setItem(THREADS_KEY, JSON.stringify(compact))
    } catch {
      // ignore localStorage quota
    }
  }, [threads])

  const activeThread = useMemo(
    () => threads.find((th) => th.id === activeThreadId) ?? threads[0],
    [threads, activeThreadId],
  )
  const messages = useMemo(() => activeThread?.messages ?? [], [activeThread])

  const setFlash = (s: AgentState, ms: number) => {
    setAgent(s)
    if (flash.current) window.clearTimeout(flash.current)
    flash.current = window.setTimeout(() => setAgent('idle'), ms)
  }

  const derived: AgentState =
    micState === 'recording' ? 'listening' :
    speech.state === 'speaking' ? 'speaking' :
    busy ? 'thinking' :
    agent !== 'idle' ? agent :
    typing ? 'typing' : 'idle'

  const patchInThread = useCallback((threadId: string, msgId: string, f: (m: Msg) => Msg) => {
    setThreads((prev) =>
      prev.map((th) =>
        th.id === threadId
          ? { ...th, updatedAt: new Date().toISOString(), messages: th.messages.map((m) => (m.id === msgId ? f(m) : m)) }
          : th,
      ),
    )
  }, [])

  const stop = useCallback(() => {
    askSeqRef.current++
    const c = cur.current
    if (c) {
      c.ctrl.abort()
      void fetch(API + '/api/chat/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request_id: c.id }),
      }).catch(() => {})
      patchInThread(c.threadId, c.id + ':a', (m) =>
        m.status === 'done' ? m : { ...m, status: 'cancelled', text: m.text || '(stopped)' },
      )
      cur.current = null
    }
    speech.stop()
    setBusy(false)
    setStatusText('')
    setAgent('idle')
  }, [patchInThread])

  const newThread = useCallback(() => {
    stop()
    const fresh = makeEmptyThread(prefsRef.current.lang)
    setThreads((prev) => [fresh, ...prev.slice(0, 19)])
    setActiveThreadId(fresh.id)
  }, [stop])

  const selectThread = useCallback(
    (id: string) => {
      stop()
      setActiveThreadId(id)
    },
    [stop],
  )

  const deleteThread = useCallback(
    (id: string) => {
      stop()
      setThreads((prev) => {
        const next = prev.filter((th) => th.id !== id)
        if (next.length === 0) {
          const fresh = makeEmptyThread(prefsRef.current.lang)
          setActiveThreadId(fresh.id)
          return [fresh]
        }
        if (id === activeThreadId) setActiveThreadId(next[0].id)
        return next
      })
    },
    [stop, activeThreadId],
  )

  const clearAllThreads = useCallback(() => {
    stop()
    const fresh = makeEmptyThread(prefsRef.current.lang)
    setThreads([fresh])
    setActiveThreadId(fresh.id)
  }, [stop])

  const prepareAttachment = useCallback(async (file: File): Promise<ChatAttachment> => {
    if (file.type.startsWith('image/')) throw new Error('Image attachments are not supported.')
    const txt = await file.text()
    return {
      name: file.name,
      kind: 'file',
      textContext: `Attached file "${file.name}" (${Math.round(file.size / 1024)} KB):\n${txt.slice(0, 2200)}`,
    }
  }, [])

  const ask = useCallback(
    (question: string, attachment?: ChatAttachment | null) => {
      const q = question.trim() || (attachment ? `Summarize attached file: ${attachment.name}` : '')
      if (!q) return
      const a = appRef.current
      const version = a.index?.version ?? 'uz-pasture-v2.0'
      const targetThreadId = activeThread?.id ?? activeThreadId
      stop()
      const mySeq = ++askSeqRef.current
      speech.beginRequest()
      const id = uid()
      const ctrl = new AbortController()
      cur.current = { id, threadId: targetThreadId, ctrl }

      const historyPayload = (activeThread?.messages ?? [])
        .filter((m) => m.status === 'done' && m.text)
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.text.slice(0, 600) }))

      const ctx = {
        route: locRef.current.pathname,
        role: a.role,
        selected_pasture: a.selectedId,
        month_index: a.monthIndex,
        livestock_type: a.livestockType,
        head_count: a.headCount,
        field_mode: a.fieldMode,
        lang: prefsRef.current.lang,
        ai_style: prefsRef.current.aiStyle,
        attachment_context: attachment?.textContext ?? '',
      }
      if (prefsRef.current.autoSpeak && !speech.soundEnabled) {
        speech.enableSound()
        speech.setMuted(false)
      }

      const nowIso = new Date().toISOString()
      setThreads((prev) =>
        prev.map((th) => {
          if (th.id !== targetThreadId) return th
          const isFirst = th.messages.length === 0
          return {
            ...th,
            title: isFirst ? q.slice(0, 44) : th.title,
            updatedAt: nowIso,
            messages: [
              ...th.messages.slice(-36),
              {
                id: id + ':u',
                role: 'user',
                text: q,
                status: 'done',
                actions: [],
                attachment: attachment
                  ? { name: attachment.name, kind: attachment.kind }
                  : undefined,
                createdAt: nowIso,
              },
              { id: id + ':a', role: 'assistant', text: '', status: 'pending', actions: [], createdAt: nowIso },
            ],
          }
        }),
      )

      setOpen(true)
      setBusy(true)
      setStatusText(
        prefsRef.current.lang === 'uz'
          ? 'Yaylov ma’lumotlari tahlil qilinmoqda…'
          : prefsRef.current.lang === 'ru'
            ? 'Анализ данных пастбищ…'
            : prefsRef.current.lang === 'kaa'
              ? 'Jaylaw derekleri talqılanıp atır…'
            : 'Analyzing rangeland telemetry…',
      )
      setAgent('thinking')

      void (async () => {
        let spoken = ''
        let settled = false
        const finishRequest = (nextAgent?: AgentState) => {
          settled = true
          if (nextAgent !== 'error' && flash.current) {
            window.clearTimeout(flash.current)
            flash.current = null
          }
          if (cur.current?.id === id) cur.current = null
          setBusy(false)
          setStatusText('')
          setAgent((prev) => nextAgent ?? (prev === 'thinking' || prev === 'ack' ? 'idle' : prev))
        }
        const processEvents = async (events: ReturnType<typeof parseSSE>): Promise<boolean> => {
          for (const { event, data } of events) {
            if (cur.current?.id !== id || askSeqRef.current !== mySeq) return true
            if (event === 'start') {
              patchInThread(targetThreadId, id + ':a', (m) => ({ ...m, provider: String(data.provider ?? '') }))
            } else if (event === 'action') {
              const res = await executeUiAction(
                appRef.current,
                navRef.current,
                String(data.name ?? ''),
                (data.args as Record<string, unknown>) ?? {},
              )
              if (cur.current?.id !== id || askSeqRef.current !== mySeq) return true
              patchInThread(targetThreadId, id + ':a', (m) => ({
                ...m,
                actions: [...m.actions, { name: String(data.name ?? ''), ok: res.ok, summary: res.summary ?? res.message ?? '' }],
              }))
              setFlash(res.ok ? 'ack' : 'error', 1400)
              void fetch(API + '/api/actions/result', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ request_id: id, action_id: data.action_id, result: res }),
              }).catch(() => {})
            } else if (event === 'token') {
              const d = String(data.delta ?? '')
              if (d) {
                setStatusText('')
                patchInThread(targetThreadId, id + ':a', (m) => ({ ...m, status: 'streaming', text: (m.text || '') + d }))
              }
            } else if (event === 'sentence') {
              const txt = String(data.text ?? '')
              spoken += (spoken ? ' ' : '') + txt
              setStatusText('')
              patchInThread(targetThreadId, id + ':a', (m) => ({
                ...m,
                status: 'streaming',
                text: m.text && m.text.length >= spoken.length ? m.text : spoken,
              }))
              speech.enqueue(txt, 'data', id, version, prefsRef.current.lang, prefsRef.current.ttsEngine)
            } else if (event === 'done') {
              const finalTxt = String(data.text ?? spoken)
              patchInThread(targetThreadId, id + ':a', (m) => ({ ...m, status: 'done', text: finalTxt || m.text }))
              finishRequest()
              return true
            } else if (event === 'error') {
              patchInThread(targetThreadId, id + ':a', (m) => ({
                ...m,
                status: 'error',
                errorCode: String(data.code ?? ''),
                text: String(data.message ?? 'AI error'),
              }))
              finishRequest('error')
              setFlash('error', 2000)
              return true
            } else if (event === 'cancelled') {
              patchInThread(targetThreadId, id + ':a', (m) => ({ ...m, status: 'cancelled', text: m.text || '(stopped)' }))
              finishRequest('idle')
              return true
            } else if (event === 'stale') {
              patchInThread(targetThreadId, id + ':a', (m) => ({
                ...m,
                status: 'error',
                text: String(data.message ?? 'Active dataset changed.'),
              }))
              finishRequest('idle')
              return true
            }
          }
          return false
        }
        try {
          const r = await fetch(API + '/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({
              session_id: SESSION,
              request_id: id,
              question: q,
              dataset_version: version,
              context: ctx,
              history: historyPayload,
            }),
          })
          if (!r.ok || !r.body) {
            let errTxt = `Assistant unavailable (HTTP ${r.status})`
            try {
              const jb = await r.json()
              const det = jb?.detail ?? jb
              if (det?.message) errTxt = String(det.message)
            } catch { /* keep */ }
            throw new Error(errTxt)
          }
          const reader = r.body.getReader()
          const dec = new TextDecoder()
          let buf = ''
          for (;;) {
            const { value, done } = await reader.read()
            if (value) buf += dec.decode(value, { stream: true })
            if (done) {
              buf += dec.decode()
              if (buf.trim()) {
                await processEvents(parseSSE(buf))
              }
              break
            }
            const cut = buf.lastIndexOf('\n\n')
            if (cut < 0) continue
            const events = parseSSE(buf.slice(0, cut + 2))
            buf = buf.slice(cut + 2)
            if (await processEvents(events)) {
              void reader.cancel().catch(() => {})
              break
            }
          }
        } catch (e) {
          if ((e as Error).name !== 'AbortError' && cur.current?.id === id) {
            patchInThread(targetThreadId, id + ':a', (m) => ({ ...m, status: 'error', text: (e as Error).message }))
            finishRequest('error')
            setFlash('error', 2000)
          }
        } finally {
          if (!settled && (cur.current?.id === id || askSeqRef.current === mySeq)) {
            finishRequest()
          }
        }
      })()
    },
    [activeThread, activeThreadId, patchInThread, stop],
  )

  const setTyping = useCallback((b: boolean) => setTypingState(b), [])

  const greet = useCallback(() => {
    const l = prefsRef.current.lang
    const msg =
      l === 'uz'
        ? 'AgroPulse O‘zbekiston tizimiga xush kelibsiz! Yaylovlar holati, yem zaxirasi va suv manbalari haqida savol bering.'
        : l === 'ru'
          ? 'Добро пожаловать в AgroPulse Узбекистан! Спросите о состоянии пастбищ, запасе корма и ближайших водопоях.'
          : l === 'kaa'
            ? 'AgroPulse Ózbekstanǵa xosh keldińiz! Jaylaw jaǵdayı, otın qorı hám suw derekleri haqqında soraw beriń.'
            : 'Welcome to AgroPulse Uzbekistan! Ask about pasture conditions, forage days, or nearest water sources.'
    speech.enqueue(msg, 'static', undefined, undefined, l, prefsRef.current.ttsEngine)
    setFlash('greeting', 2200)
  }, [])

  const startMic = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMic('unsupported')
      setMicError('Audio recording unavailable here; type your question instead.')
      return
    }
    try {
      stop()
      const recSeq = askSeqRef.current
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      const chunks: Blob[] = []
      mr.ondataavailable = (e) => chunks.push(e.data)
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        if (askSeqRef.current !== recSeq) {
          setMic('idle')
          return
        }
        setMic('transcribing')
        try {
          const fd = new FormData()
          fd.append('audio', new Blob(chunks, { type: mr.mimeType }), 'speech.webm')
          fd.append('lang', prefsRef.current.lang)
          const r = await fetch(API + '/api/stt', { method: 'POST', body: fd })
          const b = await r.json()
          if (!r.ok) throw new Error(b.message ?? b.detail?.message ?? 'Speech transcription unavailable.')
          setMic('idle')
          setMicError(null)
          if (b.text) ask(b.text)
        } catch (e) {
          setMic('error')
          setMicError((e as Error).message)
        }
      }
      rec.current = { mr, chunks, stream }
      mr.start()
      setMic('recording')
      setMicError(null)
    } catch (e) {
      setMic((e as Error).name === 'NotAllowedError' ? 'denied' : 'error')
      setMicError(`Microphone unavailable: ${(e as Error).message}`)
    }
  }, [ask, stop])

  const stopMic = useCallback(() => {
    if (rec.current?.mr.state === 'recording') rec.current.mr.stop()
  }, [])

  const value = useMemo<AssistantCtx>(
    () => ({
      threads,
      activeThreadId: activeThread?.id ?? activeThreadId,
      messages,
      busy,
      agent: derived,
      statusText,
      micState,
      micError,
      setTyping,
      ask,
      stop,
      startMic,
      stopMic,
      open,
      setOpen,
      fullscreen,
      setFullscreen,
      newThread,
      selectThread,
      deleteThread,
      clearAllThreads,
      prepareAttachment,
      greet,
    }),
    [
      threads,
      activeThread,
      activeThreadId,
      messages,
      busy,
      derived,
      statusText,
      micState,
      micError,
      setTyping,
      ask,
      stop,
      startMic,
      stopMic,
      open,
      fullscreen,
      newThread,
      selectThread,
      deleteThread,
      clearAllThreads,
      prepareAttachment,
      greet,
    ],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
