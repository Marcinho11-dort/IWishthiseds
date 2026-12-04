/**
 * Studio SFX & Ambient Background Music WebAudio Manager for NURA 3D Tour.
 * Implements separate sfx / bgm gain buses, auto-ducking while NURA speaks,
 * loop-clean AudioBuffer playback (/audio/bgm-agropulse-ambient.mp3),
 * high-frequency cooldowns, visibility pause/resume, and zero API-key operation.
 */
import { asset } from './asset'

const BGM_DEFAULT_GAIN = 0.16
const BGM_DUCKED_GAIN = 0.042

class TourSfxEngine {
  private ctx: AudioContext | null = null
  private sfxGain: GainNode | null = null
  private bgmGain: GainNode | null = null
  private bgmBuffer: AudioBuffer | null = null
  private bgmLoading: Promise<AudioBuffer | null> | null = null
  private bgmSource: AudioBufferSourceNode | null = null
  private bgmWantActive = false
  private bgmTargetVol = BGM_DEFAULT_GAIN
  private bgmIsDucked = false
  private fallbackDroneStop: (() => void) | null = null
  private lastTickMs = 0
  private visWired = false

  public muted = false
  public sfxMuted = false
  public bgmMuted = false

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        const AC =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        if (!AC) return null
        this.ctx = new AC()
        this.sfxGain = this.ctx.createGain()
        this.bgmGain = this.ctx.createGain()
        this.sfxGain.gain.value = this.muted || this.sfxMuted ? 0 : 1
        this.bgmGain.gain.value = 0
        this.sfxGain.connect(this.ctx.destination)
        this.bgmGain.connect(this.ctx.destination)
      }
      if (!this.visWired && typeof document !== 'undefined') {
        this.visWired = true
        document.addEventListener('visibilitychange', () => {
          if (!this.ctx) return
          if (document.hidden) {
            void this.ctx.suspend().catch(() => {})
          } else if (this.bgmWantActive && !this.muted && !this.bgmMuted) {
            void this.ctx.resume().catch(() => {})
          }
        })
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {})
      }
      return this.ctx
    } catch {
      return null
    }
  }

  private getSfxDest(): AudioNode | null {
    if (this.muted || this.sfxMuted) return null
    const ctx = this.ensureCtx()
    if (!ctx || !this.sfxGain) return null
    return this.sfxGain
  }

  public unlock() {
    const ctx = this.ensureCtx()
    if (ctx && this.bgmWantActive && !this.bgmSource && !this.muted && !this.bgmMuted) {
      void this.startBgm(this.bgmTargetVol)
    }
  }

  public setMuted(m: boolean) {
    this.muted = m
    this.syncGains()
  }

  public setSfxMuted(m: boolean) {
    this.sfxMuted = m
    this.syncGains()
  }

  public setBgmMuted(m: boolean) {
    this.bgmMuted = m
    this.syncGains()
    if (!m && this.bgmWantActive && !this.bgmSource) {
      void this.startBgm(this.bgmTargetVol)
    }
  }

  private syncGains() {
    const ctx = this.ctx
    if (!ctx) return
    const now = ctx.currentTime
    if (this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(this.muted || this.sfxMuted ? 0 : 1, now, 0.03)
    }
    if (this.bgmGain) {
      const target =
        this.muted || this.bgmMuted || !this.bgmWantActive
          ? 0
          : this.bgmIsDucked
            ? BGM_DUCKED_GAIN
            : this.bgmTargetVol
      this.bgmGain.gain.setTargetAtTime(target, now, 0.14)
    }
  }

  private async loadBgmBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (this.bgmBuffer) return this.bgmBuffer
    if (!this.bgmLoading) {
      this.bgmLoading = fetch(asset('/audio/bgm-agropulse-ambient.mp3'))
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((ab) => (ab ? ctx.decodeAudioData(ab) : null))
        .then((decoded) => {
          this.bgmBuffer = decoded
          return decoded
        })
        .catch(() => null)
    }
    return this.bgmLoading
  }

  /** Start looping serene ambient background soundtrack with smooth fade-in. */
  public async startBgm(volume = BGM_DEFAULT_GAIN) {
    this.bgmTargetVol = volume
    this.bgmWantActive = true
    const ctx = this.ensureCtx()
    if (!ctx || !this.bgmGain) return

    if (this.bgmSource) {
      this.syncGains()
      return
    }

    const buffer = await this.loadBgmBuffer(ctx)
    if (!this.bgmWantActive) return

    // Stop any previous source cleanly before starting new one
    this.stopSourceOnly()

    if (buffer) {
      try {
        const src = ctx.createBufferSource()
        src.buffer = buffer
        src.loop = true
        src.connect(this.bgmGain)
        src.start(0)
        this.bgmSource = src
        this.syncGains()
        return
      } catch {
        // fall through to soft harmonic pad fallback
      }
    }

    // Subtle synthesized ambient Dmaj9 pad fallback if MP3 unavailable
    this.startDroneFallback(ctx)
  }

  private startDroneFallback(ctx: AudioContext) {
    if (!this.bgmGain || this.fallbackDroneStop) return
    const freqs = [146.83, 220.0, 277.18, 329.63]
    const oscs: OscillatorNode[] = []
    const g = ctx.createGain()
    g.gain.value = 0.09
    g.connect(this.bgmGain)
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      osc.type = idx === 0 ? 'sine' : 'triangle'
      osc.frequency.value = f
      osc.connect(g)
      osc.start()
      oscs.push(osc)
    })
    this.syncGains()
    this.fallbackDroneStop = () => {
      oscs.forEach((o) => {
        try {
          o.stop()
          o.disconnect()
        } catch {
          // ignore
        }
      })
      try {
        g.disconnect()
      } catch {
        // ignore
      }
      this.fallbackDroneStop = null
    }
  }

  private stopSourceOnly() {
    if (this.bgmSource) {
      try {
        this.bgmSource.stop()
        this.bgmSource.disconnect()
      } catch {
        // ignore
      }
      this.bgmSource = null
    }
    this.fallbackDroneStop?.()
  }

  /** Smoothly duck background music down while NURA speaks. */
  public duckBgm(speaking: boolean) {
    this.bgmIsDucked = speaking
    this.syncGains()
  }

  /** Fade out and dispose active BGM loop cleanly on tour exit. */
  public stopBgm() {
    this.bgmWantActive = false
    this.bgmIsDucked = false
    const ctx = this.ctx
    if (!ctx || !this.bgmGain) {
      this.stopSourceOnly()
      return
    }
    const now = ctx.currentTime
    this.bgmGain.gain.setTargetAtTime(0, now, 0.12)
    window.setTimeout(() => {
      if (!this.bgmWantActive) this.stopSourceOnly()
    }, 420)
  }

  /** Soft anti-gravity thruster swoop when NURA flies across the viewport. */
  public playFlyWhoosh(durationSec = 0.55) {
    const dest = this.getSfxDest()
    const ctx = this.ctx
    if (!dest || !ctx) return
    const now = ctx.currentTime

    const len = Math.floor(ctx.sampleRate * durationSec)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI)
    }
    const noise = ctx.createBufferSource()
    noise.buffer = buf

    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 3.2
    filter.frequency.setValueAtTime(280, now)
    filter.frequency.exponentialRampToValueAtTime(1150, now + durationSec * 0.45)
    filter.frequency.exponentialRampToValueAtTime(340, now + durationSec)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.08, now + durationSec * 0.32)
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec)

    noise.connect(filter)
    filter.connect(gain)
    gain.connect(dest)
    noise.start(now)
    noise.stop(now + durationSec)

    const osc = ctx.createOscillator()
    const oscGain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(185, now)
    osc.frequency.exponentialRampToValueAtTime(310, now + durationSec * 0.5)
    osc.frequency.exponentialRampToValueAtTime(210, now + durationSec)
    oscGain.gain.setValueAtTime(0.001, now)
    oscGain.gain.linearRampToValueAtTime(0.028, now + durationSec * 0.3)
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + durationSec)
    osc.connect(oscGain)
    oscGain.connect(dest)
    osc.start(now)
    osc.stop(now + durationSec)
  }

  /** Playful curious 2-note peek sound when sneaky NURA emerges at 60s. */
  public playSneakyPeek() {
    const dest = this.getSfxDest()
    const ctx = this.ctx
    if (!dest || !ctx) return
    const now = ctx.currentTime
    ;[440, 587.33, 659.25].forEach((freq, i) => {
      const t = now + i * 0.095
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, t)
      osc.frequency.exponentialRampToValueAtTime(freq * 1.06, t + 0.1)
      g.gain.setValueAtTime(0.001, t)
      g.gain.linearRampToValueAtTime(0.055, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.22)
      osc.connect(g)
      g.connect(dest)
      osc.start(t)
      osc.stop(t + 0.24)
    })
  }

  /** Soft portal shimmer when NURA zips inside the Demo Tour button. */
  public playPortalEnter() {
    const dest = this.getSfxDest()
    const ctx = this.ctx
    if (!dest || !ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(980, now)
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.28)
    g.gain.setValueAtTime(0.001, now)
    g.gain.linearRampToValueAtTime(0.085, now + 0.03)
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.32)
    osc.connect(g)
    g.connect(dest)
    osc.start(now)
    osc.stop(now + 0.34)
  }

  /** Crisp friendly pop when NURA's speech bubble opens. */
  public playBubblePop() {
    const dest = this.getSfxDest()
    const ctx = this.ctx
    if (!dest || !ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(420, now)
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.075)
    g.gain.setValueAtTime(0.001, now)
    g.gain.linearRampToValueAtTime(0.085, now + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.15)
    osc.connect(g)
    g.connect(dest)
    osc.start(now)
    osc.stop(now + 0.17)
  }

  /** Delicate tick for smooth scrolling & slider sweeps (with cooldown). */
  public playSliderTick() {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
    if (nowMs - this.lastTickMs < 75) return
    this.lastTickMs = nowMs
    const dest = this.getSfxDest()
    const ctx = this.ctx
    if (!dest || !ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1120, now)
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.035)
    g.gain.setValueAtTime(0.032, now)
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.045)
    osc.connect(g)
    g.connect(dest)
    osc.start(now)
    osc.stop(now + 0.055)
  }

  /** Subtle cyan harmonic ping when locking onto a sidebar/page target. */
  public playLaserLock() {
    const dest = this.getSfxDest()
    const ctx = this.ctx
    if (!dest || !ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(1240, now)
    osc.frequency.exponentialRampToValueAtTime(1560, now + 0.08)
    g.gain.setValueAtTime(0.001, now)
    g.gain.linearRampToValueAtTime(0.04, now + 0.018)
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.16)
    osc.connect(g)
    g.connect(dest)
    osc.start(now)
    osc.stop(now + 0.18)
  }

  /** Warm crystalline EVE-style ascending chime when NURA arrives. */
  public playEntranceChime() {
    const dest = this.getSfxDest()
    const ctx = this.ctx
    if (!dest || !ctx) return
    const now = ctx.currentTime
    const notes = [523.25, 659.25, 783.99, 1046.5]
    notes.forEach((freq, i) => {
      const t = now + i * 0.085
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = i % 2 === 0 ? 'sine' : 'triangle'
      osc.frequency.setValueAtTime(freq, t)
      gain.gain.setValueAtTime(0.001, t)
      gain.gain.linearRampToValueAtTime(0.06, t + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.42)
      osc.connect(gain)
      gain.connect(dest)
      osc.start(t)
      osc.stop(t + 0.45)
    })
  }

  /** Tactile holographic click + bright cyan ping when NURA presses a button. */
  public playButtonPress() {
    const dest = this.getSfxDest()
    const ctx = this.ctx
    if (!dest || !ctx) return
    const now = ctx.currentTime

    const osc1 = ctx.createOscillator()
    const g1 = ctx.createGain()
    osc1.type = 'sine'
    osc1.frequency.setValueAtTime(920, now)
    osc1.frequency.exponentialRampToValueAtTime(1480, now + 0.06)
    g1.gain.setValueAtTime(0.075, now)
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
    osc1.connect(g1)
    g1.connect(dest)
    osc1.start(now)
    osc1.stop(now + 0.16)

    const osc2 = ctx.createOscillator()
    const g2 = ctx.createGain()
    osc2.type = 'triangle'
    osc2.frequency.setValueAtTime(440, now + 0.03)
    osc2.frequency.exponentialRampToValueAtTime(660, now + 0.12)
    g2.gain.setValueAtTime(0.04, now + 0.03)
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.18)
    osc2.connect(g2)
    g2.connect(dest)
    osc2.start(now + 0.03)
    osc2.stop(now + 0.2)
  }

  /** Cute two-note EVE chirp for happy/greeting reactions. */
  public playHappyChirp() {
    const dest = this.getSfxDest()
    const ctx = this.ctx
    if (!dest || !ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(740, now)
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.11)
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.19)
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.28)
    g.gain.setValueAtTime(0.001, now)
    g.gain.linearRampToValueAtTime(0.06, now + 0.03)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34)
    osc.connect(g)
    g.connect(dest)
    osc.start(now)
    osc.stop(now + 0.36)
  }

  /** Gentle inquisitive rising chime when NURA asks a question or thinks. */
  public playCuriousPing() {
    const dest = this.getSfxDest()
    const ctx = this.ctx
    if (!dest || !ctx) return
    const now = ctx.currentTime
    ;[622.25, 880].forEach((freq, i) => {
      const t = now + i * 0.1
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t)
      g.gain.setValueAtTime(0.001, t)
      g.gain.linearRampToValueAtTime(0.05, t + 0.025)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3)
      osc.connect(g)
      g.connect(dest)
      osc.start(t)
      osc.stop(t + 0.32)
    })
  }

  /** Soft glass tap when user clicks the locked tour screen. */
  public playLockBump() {
    const dest = this.getSfxDest()
    const ctx = this.ctx
    if (!dest || !ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(340, now)
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.12)
    g.gain.setValueAtTime(0.055, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
    osc.connect(g)
    g.connect(dest)
    osc.start(now)
    osc.stop(now + 0.15)
  }

  /** Joyful farewell melody + anti-grav zoom-out whoosh. */
  public playFarewellFlyOff() {
    this.stopBgm()
    const dest = this.getSfxDest()
    const ctx = this.ctx
    if (!dest || !ctx) return
    const now = ctx.currentTime
    ;[783.99, 987.77, 1174.66, 1567.98].forEach((freq, i) => {
      const t = now + i * 0.075
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t)
      g.gain.setValueAtTime(0.001, t)
      g.gain.linearRampToValueAtTime(0.055, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.38)
      osc.connect(g)
      g.connect(dest)
      osc.start(t)
      osc.stop(t + 0.4)
    })
    window.setTimeout(() => this.playFlyWhoosh(0.68), 180)
  }
}

export const tourSfx = new TourSfxEngine()
