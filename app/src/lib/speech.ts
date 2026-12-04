import { API } from './api'

export type SpeechState = 'idle' | 'loading' | 'speaking' | 'error'
type Listener = () => void

interface Item { text: string; blob: Promise<Blob | null>; gen: number }

/** Sentence-queued speech playback with real pause/resume, synchronous interruption, mute, volume and audio RMS meter. */
class SpeechController {
  state: SpeechState = 'idle'
  soundEnabled = false
  muted = false
  volume = 1
  isPaused = false
  error: string | null = null
  errorCode: string | null = null
  defaultLang = 'en'
  defaultProvider = 'edge'
  provider = 'edge'
  voice = ''
  currentCaption = ''
  spokenCount = 0
  stopCount = 0
  lastSpokenText = ''
  lastLevelMax = 0
  private gen = 0
  private queue: Item[] = []
  private playing = false
  private ctrl = new AbortController()
  private audio: HTMLAudioElement | null = null
  private ctx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private buf: Uint8Array<ArrayBuffer> | null = null
  private listeners = new Set<Listener>()
  onFirstAudio?: (ms: number) => void
  private t0 = 0
  private firstReported = true

  subscribe(fn: Listener) { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  private emit() { this.listeners.forEach(l => l()) }
  private set(state: SpeechState) { if (this.state !== state) { this.state = state; this.emit() } }

  /** Must be called from a user gesture (browser autoplay policy). */
  enableSound() {
    if (this.soundEnabled) return
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new AC()
    void this.ctx.resume()
    this.audio = new Audio()
    this.audio.crossOrigin = 'anonymous'
    const src = this.ctx.createMediaElementSource(this.audio)
    this.analyser = this.ctx.createAnalyser()
    this.analyser.fftSize = 512
    this.buf = new Uint8Array(this.analyser.fftSize)
    src.connect(this.analyser)
    this.analyser.connect(this.ctx.destination)
    this.audio.volume = this.volume
    this.soundEnabled = true
    this.emit()
  }

  setMuted(m: boolean) { this.muted = m; if (m) this.stop(); this.emit() }
  setVolume(v: number) { this.volume = v; if (this.audio) this.audio.volume = v; this.emit() }
  get active() { return this.soundEnabled && !this.muted }

  /** Pause current audio playback cleanly without discarding the utterance or queue. */
  pause() {
    this.isPaused = true
    if (this.audio && !this.audio.paused) {
      this.audio.pause()
    }
    this.emit()
  }

  /** Resume paused audio playback from where it left off. */
  async resume() {
    this.isPaused = false
    if (this.audio && this.audio.src && this.state === 'speaking') {
      try {
        await this.ctx?.resume()
        await this.audio.play()
      } catch (e) {
        this.error = `Audio resume failed: ${(e as Error).message}`
      }
    }
    this.emit()
  }

  /** 0..1 amplitude of audio actually being played; 0 when silent or paused. */
  level(): number {
    if (this.isPaused || !this.analyser || !this.buf || this.state !== 'speaking' || !this.audio || this.audio.paused) return 0
    this.analyser.getByteTimeDomainData(this.buf)
    let s = 0
    for (let i = 0; i < this.buf.length; i++) { const v = (this.buf[i] - 128) / 128; s += v * v }
    const lvl = Math.min(1, Math.sqrt(s / this.buf.length) * 3.2)
    if (lvl > this.lastLevelMax) this.lastLevelMax = lvl
    return lvl
  }

  beginRequest() {
    this.stop()
    this.t0 = performance.now()
    this.firstReported = false
    this.spokenCount = 0
    this.lastSpokenText = ''
    this.lastLevelMax = 0
  }

  setDefaultLang(lang: string) {
    this.defaultLang = (lang || 'en').trim().toLowerCase()
  }

  setDefaultProvider(provider: string) {
    this.defaultProvider = provider || 'edge'
  }

  enqueue(
    text: string,
    scope: 'static' | 'data' = 'data',
    requestId?: string,
    datasetVersion?: string,
    lang?: string,
    provider?: string,
  ) {
    if (!this.active) return
    const gen = this.gen
    const targetLang = (lang || this.defaultLang || 'en').trim().toLowerCase()
    if (targetLang === 'kaa') {
      this.errorCode = 'unsupported_language'
      this.error = 'Qaraqalpaq tilinde dawıslı oqıw ele qollanılmaydı.'
      this.set('error')
      return
    }
    const targetProvider = provider || this.defaultProvider || 'edge'
    const blob = fetch(API + '/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: this.ctrl.signal,
      body: JSON.stringify({
        text,
        scope,
        request_id: requestId,
        dataset_version: datasetVersion,
        lang: targetLang,
        provider: targetProvider,
      }),
    }).then(async r => {
      if (!r.ok) {
        let m = r.statusText
        let code = `http_${r.status}`
        try {
          const b = await r.json()
          const det = b?.detail ?? b
          code = String(det?.error ?? code)
          m = String(det?.message ?? b?.message ?? m)
        } catch {
          /* keep */
        }
        const err = new Error(m) as Error & { code?: string }
        err.code = code
        throw err
      }
      this.provider = r.headers.get('X-TTS-Provider') ?? this.provider
      this.voice = r.headers.get('X-TTS-Voice') ?? this.voice
      const out = await r.blob()
      if (!out.size) throw new Error('TTS returned empty audio stream.')
      return out
    }).catch(e => {
      if (gen === this.gen && (e as Error).name !== 'AbortError') {
        this.errorCode = (e as { code?: string }).code ?? null
        this.error = `Voice unavailable: ${(e as Error).message}`
        this.set('error')
      }
      return null
    })
    this.queue.push({ text, blob, gen })
    if (this.state !== 'speaking') this.set('loading')
    void this.pump()
  }

  private async pump() {
    if (this.playing) return
    this.playing = true
    try {
      while (this.queue.length) {
        while (this.isPaused) {
          await new Promise(r => setTimeout(r, 80))
          if (this.queue[0]?.gen !== this.gen) break
        }
        const item = this.queue.shift()!
        const myGen = item.gen
        if (myGen !== this.gen) continue
        const data = await item.blob
        if (myGen !== this.gen) continue
        if (!data || !this.audio) continue
        this.error = null
        const url = URL.createObjectURL(data)
        this.audio.src = url
        this.currentCaption = item.text
        try {
          await this.ctx?.resume()
          if (!this.isPaused) await this.audio.play()
          if (myGen !== this.gen) { this.audio.pause(); continue }
          this.spokenCount++
          this.lastSpokenText = item.text
          this.set('speaking')
          if (!this.firstReported) { this.firstReported = true; this.onFirstAudio?.(performance.now() - this.t0) }
          await new Promise<void>(res => {
            const a = this.audio!
            let settled = false
            const done = () => {
              if (settled) return
              settled = true
              clearInterval(timer)
              a.removeEventListener('ended', onEnded)
              a.removeEventListener('pause', onPause)
              a.removeEventListener('error', onEnded)
              res()
            }
            const onEnded = () => done()
            const onPause = () => {
              // Ignore pause events triggered intentionally via controller.pause()
              if (!this.isPaused || this.gen !== myGen) done()
            }
            const timer = window.setInterval(() => { if (this.gen !== myGen) done() }, 40)
            a.addEventListener('ended', onEnded)
            a.addEventListener('pause', onPause)
            a.addEventListener('error', onEnded)
          })
        } catch (e) {
          if (myGen === this.gen) { this.error = `Audio playback failed: ${(e as Error).message}`; this.set('error') }
        } finally { URL.revokeObjectURL(url) }
      }
    } finally {
      this.playing = false
      if (this.state !== 'error') { this.currentCaption = ''; this.set('idle') }
    }
  }

  /** Cancel queued & active speech synchronously. Stops audio and closes mouth immediately. */
  stop() {
    this.stopCount++
    this.gen++
    this.isPaused = false
    this.queue.length = 0
    this.ctrl.abort()
    this.ctrl = new AbortController()
    if (this.audio) { this.audio.pause(); this.audio.removeAttribute('src'); this.audio.load() }
    this.currentCaption = ''
    this.error = null
    this.set('idle')
  }
}

export const speech = new SpeechController()
