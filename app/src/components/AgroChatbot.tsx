import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Check,
  Command,
  Copy,
  FileText,
  Image as ImageIcon,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { useAssistant, type AgentState, type ChatAttachment } from '../lib/chat'
import { AI_STARTER_PROMPTS } from '../lib/i18n'
import { usePrefs } from '../lib/prefs'
import { speech } from '../lib/speech'
import { useApp } from '../lib/store'
import { FormattedMarkdown } from './FormattedMarkdown'

/** Lightweight SVG Orbital Core (keeps initial / bundle free of Three.js runtime) */
function AgroNeuralOrbSvg({ agentState }: { agentState: AgentState }) {
  const color =
    agentState === 'listening'
      ? '#4b9ce2'
      : agentState === 'thinking'
        ? '#d89b3c'
        : agentState === 'error'
          ? '#d95d4a'
          : '#2fb880'
  const dur = agentState === 'thinking' ? '2.2s' : agentState === 'speaking' ? '3.4s' : '7s'
  return (
    <svg viewBox="0 0 56 56" width="48" height="48" aria-hidden="true" style={{ display: 'block' }}>
      <defs>
        <radialGradient id="agroOrbCore" cx="38%" cy="32%" r="65%">
          <stop offset="0%" stopColor="#a7f3d0" />
          <stop offset="55%" stopColor={color} />
          <stop offset="100%" stopColor="#0f291e" />
        </radialGradient>
      </defs>
      <circle cx="28" cy="28" r="22" fill="none" stroke={color} strokeOpacity="0.28" strokeWidth="1.5" strokeDasharray="8 6">
        <animateTransform attributeName="transform" type="rotate" from="0 28 28" to="360 28 28" dur={dur} repeatCount="indefinite" />
      </circle>
      <ellipse cx="28" cy="28" rx="19" ry="9" fill="none" stroke="#4b9ce2" strokeOpacity="0.6" strokeWidth="1.3">
        <animateTransform attributeName="transform" type="rotate" from="30 28 28" to="-330 28 28" dur={dur} repeatCount="indefinite" />
      </ellipse>
      <circle cx="28" cy="28" r="10.5" fill="url(#agroOrbCore)" />
      <circle cx="24" cy="24" r="3" fill="#ffffff" fillOpacity="0.45" />
    </svg>
  )
}

export function AgroChatbot() {
  const { health, selectedDetail } = useApp()
  const { prefs, t } = usePrefs()
  const starterPrompts = AI_STARTER_PROMPTS[prefs.lang] ?? AI_STARTER_PROMPTS.en
  const {
    threads,
    activeThreadId,
    messages,
    busy,
    agent,
    statusText,
    micState,
    micError,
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
    prepareAttachment,
    greet,
  } = useAssistant()

  const [input, setInput] = useState('')
  const [soundOn, setSoundOn] = useState(speech.active)
  const [pendingAttach, setPendingAttach] = useState<ChatAttachment | null>(null)
  const [attaching, setAttaching] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => speech.subscribe(() => setSoundOn(speech.active)), [])

  // Auto-scroll message viewport cleanly as tokens stream in (fixes long-reply disappearing bug!)
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, statusText, fullscreen, open])

  // Global Ctrl+K / Cmd+K instant toggle (zero delay per emil-design-eng)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(!open)
      } else if (e.key === 'Escape' && fullscreen) {
        setFullscreen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen, fullscreen, setFullscreen])

  const chatCap = health?.capabilities?.chat
  const aiLive = Boolean(
    health &&
      health.llm.configured &&
      health.llm.provider !== 'mock' &&
      (chatCap?.reachable !== false),
  )

  const handleToggleSound = () => {
    if (!speech.soundEnabled) {
      speech.enableSound()
      speech.setMuted(false)
      greet()
    } else {
      speech.setMuted(!speech.muted)
    }
  }

  const handleFileSelect = async (file: File) => {
    setAttaching(true)
    try {
      const att = await prepareAttachment(file)
      setPendingAttach(att)
    } finally {
      setAttaching(false)
    }
  }

  const handleSend = () => {
    if (!input.trim() && !pendingAttach) return
    ask(input, pendingAttach)
    setInput('')
    setPendingAttach(null)
  }

  const copyMsg = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text)
    setCopiedId(id)
    window.setTimeout(() => setCopiedId(null), 1500)
  }

  const renderComposer = (isFull: boolean) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, flexShrink: 0 }}>
      {(pendingAttach || attaching) && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 10px',
            borderRadius: 9,
            background: 'var(--bg-surface-2)',
            border: '1px solid var(--border-active)',
            alignSelf: 'flex-start',
            fontSize: '0.75rem',
          }}
        >
          {pendingAttach?.previewUrl ? (
            <img src={pendingAttach.previewUrl} alt="" style={{ width: 28, height: 28, borderRadius: 5, objectFit: 'cover' }} />
          ) : pendingAttach?.kind === 'image' ? (
            <ImageIcon size={14} color="var(--meadow)" />
          ) : (
            <FileText size={14} color="var(--wheat)" />
          )}
          <span style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {attaching ? t('ai.analyzingFile') : pendingAttach?.name}
          </span>
          {!attaching && (
            <button
              type="button"
              onClick={() => setPendingAttach(null)}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 0 }}
              aria-label="Remove attachment"
            >
              <X size={13} />
            </button>
          )}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          background: 'var(--bg-deep)',
          border: '1px solid var(--border-strong)',
          borderRadius: isFull ? 14 : 11,
          padding: isFull ? '8px 10px' : '5px 6px',
        }}
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/*,.csv,.geojson,.json,.txt,.md"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void handleFileSelect(f)
            e.target.value = ''
          }}
        />
        <button
          type="button"
          className="btn-secondary"
          style={{ padding: isFull ? '7px 9px' : '6px 7px', border: 'none', background: 'transparent' }}
          title={t('ai.attach')}
          data-testid="ai-attach-btn"
          onClick={() => fileRef.current?.click()}
        >
          <Paperclip size={15} color="var(--text-secondary)" />
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              handleSend()
            }
          }}
          placeholder={t('ai.placeholder')}
          data-testid="ai-chat-input"
          style={{
            flex: 1,
            minWidth: 0,
            background: 'transparent',
            border: 'none',
            outline: 'none',
            padding: '5px 4px',
            fontSize: isFull ? '0.9rem' : '0.8rem',
            color: 'var(--text-primary)',
          }}
        />

        <button
          type="button"
          className="btn-secondary"
          style={{
            padding: isFull ? '7px 9px' : '6px 7px',
            border: 'none',
            background: micState === 'recording' ? 'rgba(217, 93, 74, 0.2)' : 'transparent',
          }}
          disabled={prefs.lang === 'kaa'}
          onClick={micState === 'recording' ? stopMic : startMic}
          title={prefs.lang === 'kaa' ? t('chat.kaaVoiceUnavailable') : 'Voice input'}
          aria-label={prefs.lang === 'kaa' ? t('chat.kaaVoiceUnavailable') : 'Voice input'}
        >
          {micState === 'recording' ? <MicOff size={15} color="#d95d4a" /> : <Mic size={15} color="var(--text-secondary)" />}
        </button>

        {busy ? (
          <button type="button" className="btn-secondary" style={{ padding: '7px 10px' }} onClick={stop} title="Stop">
            <Square size={14} color="#d95d4a" />
          </button>
        ) : (
          <button
            type="button"
            className="btn-primary"
            style={{ padding: isFull ? '8px 13px' : '7px 10px' }}
            onClick={handleSend}
            data-testid="ai-send-btn"
            title="Send"
          >
            <Send size={14} />
          </button>
        )}
      </div>
    </div>
  )

  const renderMessageList = (isFull: boolean) => (
    <div ref={scrollRef} className={isFull ? 'ai-studio-messages' : 'chatbot-messages'} data-testid="ai-messages-list">
      {messages.length === 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: isFull ? 18 : 10, padding: isFull ? '26px 0' : 0 }}>
          {isFull && (
            <div style={{ textAlign: 'center', marginBottom: 6 }}>
              <h2 className="serif-h2" style={{ fontSize: '1.85rem' }}>
                {t('ai.title')}
              </h2>
              <p style={{ margin: '6px auto 0', maxWidth: 520, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                {t('ai.welcomeFull', { zone: selectedDetail?.name ?? 'Zaamin Sub-Alpine Yaylov' })}
              </p>
            </div>
          )}
          {!isFull && (
            <div className="chat-msg assistant">
              {t('ai.welcomeCompact')}
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: isFull ? 'repeat(auto-fit, minmax(220px, 1fr))' : '1fr', gap: 7 }}>
            {starterPrompts.slice(0, isFull ? 6 : 4).map((q) => (
              <button
                key={q}
                type="button"
                className="btn-secondary"
                style={{
                  padding: isFull ? '10px 12px' : '6px 9px',
                  fontSize: isFull ? '0.8rem' : '0.73rem',
                  justifyContent: 'flex-start',
                  textAlign: 'left',
                  lineHeight: 1.35,
                }}
                onClick={() => ask(q)}
              >
                <Sparkles size={12} color="var(--meadow)" style={{ flexShrink: 0 }} />
                <span>{q}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        messages.map((m) => (
          <div key={m.id} className={`chat-msg ${m.role}`} data-testid={`chat-msg-${m.role}`}>
            {m.attachment && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 6, fontSize: '0.72rem', color: 'var(--meadow-bright)' }}>
                {m.attachment.previewUrl && (
                  <img src={m.attachment.previewUrl} alt="" style={{ width: 44, height: 44, borderRadius: 6, objectFit: 'cover', border: '1px solid var(--border-subtle)' }} />
                )}
                <span>📎 {m.attachment.name}</span>
              </div>
            )}
            {m.text ? (
              <FormattedMarkdown text={m.text} />
            ) : (
              <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>{t('ai.thinking')}</span>
            )}
            {m.actions.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 7 }}>
                {m.actions.map((a, i) => (
                  <span key={`${m.id}-${i}`} className="badge-live" style={{ fontSize: '0.66rem' }}>
                    ⚡ {a.name}
                  </span>
                ))}
              </div>
            )}
            {m.role === 'assistant' && m.status === 'error' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                {m.errorCode && (
                  <span style={{ fontSize: '0.67rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                    {m.errorCode}
                  </span>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '4px 10px', fontSize: '0.7rem' }}
                  onClick={() => {
                    const prevUser = [...messages].reverse().find((um) => um.role === 'user' && um.id < m.id)
                    if (prevUser) ask(prevUser.text)
                  }}
                >
                  {t('common.retry')}
                </button>
              </div>
            )}
            {m.role === 'assistant' && m.status === 'done' && m.text && (
              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => copyMsg(m.id, m.text)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    fontSize: '0.69rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: 0,
                  }}
                >
                  {copiedId === m.id ? <Check size={11} color="var(--meadow)" /> : <Copy size={11} />}
                  {copiedId === m.id ? t('common.copied') : t('common.copy')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!speech.soundEnabled) speech.enableSound()
                    speech.setMuted(false)
                    speech.enqueue(m.text.slice(0, 460), 'data', m.id.replace(/:a$/, ''), undefined, prefs.lang, prefs.ttsEngine)
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    fontSize: '0.69rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: 0,
                  }}
                >
                  <Volume2 size={11} /> {t('common.speak')}
                </button>
              </div>
            )}
          </div>
        ))
      )}
      {statusText && (
        <div style={{ fontSize: '0.74rem', color: 'var(--meadow-bright)', fontFamily: 'var(--font-mono)', padding: '4px 2px' }}>
          {statusText}
        </div>
      )}
    </div>
  )

  // Fullscreen Gemini-Style AI Studio Overlay
  if (fullscreen) {
    return (
      <div className="ai-studio-fullscreen" data-testid="ai-fullscreen-studio">
        {/* Left Conversation History Sidebar */}
        <aside className="ai-studio-sidebar">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 2px 10px', borderBottom: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="brand-dot" />
              <strong style={{ fontFamily: 'var(--font-display)', fontSize: '0.95rem' }}>AgroPulse AI</strong>
            </div>
            <button type="button" className="btn-secondary" style={{ padding: '5px 8px', fontSize: '0.74rem' }} onClick={newThread} data-testid="ai-new-chat-btn">
              <Plus size={13} /> {t('ai.newChat')}
            </button>
          </div>

          <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginTop: 10, marginBottom: 6 }}>
            {t('ai.history')} ({threads.length})
          </div>

          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {threads.map((th) => {
              const active = th.id === activeThreadId
              return (
                <div
                  key={th.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 9px',
                    borderRadius: 8,
                    background: active ? 'rgba(242, 240, 234, 0.09)' : 'transparent',
                    border: `1px solid ${active ? 'var(--border-strong)' : 'transparent'}`,
                    cursor: 'pointer',
                  }}
                  onClick={() => selectThread(th.id)}
                >
                  <MessageSquare size={13} color={active ? 'var(--meadow)' : 'var(--text-muted)'} style={{ flexShrink: 0 }} />
                  <span style={{ flex: 1, fontSize: '0.78rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
                    {th.title}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      deleteThread(th.id)
                    }}
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 2 }}
                    aria-label="Delete thread"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              )
            })}
          </div>

          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 10, fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            <div>{aiLive ? `● ${t('ai.liveEngine')}` : `○ ${t('ai.localBaseline')}`}</div>
            <div style={{ marginTop: 2 }}>{t('ai.supportsFiles')}</div>
          </div>
        </aside>

        {/* Main Center Workspace */}
        <div className="ai-studio-main">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 20px', borderBottom: '1px solid var(--border-subtle)', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="badge-live">{selectedDetail?.name ?? '24'}</span>
              <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>{t('ai.supportedFormats')}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button type="button" className="btn-secondary" style={{ padding: '6px 10px', fontSize: '0.76rem' }} onClick={handleToggleSound}>
                {soundOn ? <Volume2 size={13} color="var(--meadow)" /> : <VolumeX size={13} />}
                <span>{soundOn ? t('ai.voiceOn') : t('ai.voice')}</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '6px 10px', fontSize: '0.76rem' }}
                onClick={() => setFullscreen(false)}
                data-testid="ai-collapse-btn"
              >
                <Minimize2 size={13} /> {t('ai.collapse')}
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '6px 9px' }}
                onClick={() => {
                  setFullscreen(false)
                  setOpen(false)
                }}
                title="Close AI Workspace"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', maxWidth: 820, width: '100%', margin: '0 auto', padding: '12px 20px 18px', gap: 12 }}>
            {micError && (
              <div style={{ fontSize: '0.75rem', color: '#f9d8d3', padding: '7px 10px', background: 'rgba(217,93,74,0.14)', borderRadius: 8 }}>
                {micError}
              </div>
            )}
            {renderMessageList(true)}
            {renderComposer(true)}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="chatbot-dock" data-testid="chatbot-dock">
      <AnimatePresence>
        {open && (
          <motion.div
            className="chatbot-panel"
            data-testid="chatbot-window"
            style={{ transformOrigin: 'bottom right' }}
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
          >
            {/* Sticky Header (NEVER pushed off screen even on long answers!) */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexShrink: 0, paddingBottom: 8, borderBottom: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span className="pulse-micro-dot" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    AgroPulse AI
                  </div>
                  <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                    {aiLive ? t('ai.compactSub') : t('ai.localBaseline')}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '4px 7px', fontSize: '0.68rem', color: '#6ee7b7', borderColor: 'rgba(52,211,153,0.35)' }}
                  data-testid="chatbot-launch-nura-btn"
                  onClick={() => {
                    setOpen(false)
                    window.dispatchEvent(new CustomEvent('agropulse:start-tour'))
                  }}
                  title={t('nura.launch3d')}
                >
                  <Sparkles size={12} /> NURA
                </button>
                <button type="button" className="btn-secondary" style={{ padding: '5px 7px' }} onClick={newThread} title={t('ai.newChat')}>
                  <Plus size={13} />
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '5px 7px' }}
                  onClick={() => setFullscreen(true)}
                  data-testid="ai-expand-btn"
                  title={t('ai.expand')}
                >
                  <Maximize2 size={13} color="var(--meadow-bright)" />
                </button>
                <button type="button" className="btn-secondary" style={{ padding: '5px 7px' }} onClick={handleToggleSound} title="Toggle voice">
                  {soundOn ? <Volume2 size={13} color="var(--meadow)" /> : <VolumeX size={13} />}
                </button>
                <button type="button" className="btn-secondary" style={{ padding: '5px 7px' }} onClick={() => setOpen(false)} title="Close">
                  <X size={13} />
                </button>
              </div>
            </div>

            {micError && (
              <div style={{ fontSize: '0.73rem', color: '#f9d8d3', padding: '5px 8px', background: 'rgba(217,93,74,0.12)', borderRadius: 8, flexShrink: 0 }}>
                {micError}
              </div>
            )}

            {renderMessageList(false)}
            {renderComposer(false)}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Beloved 3D Bio-Neural Core Launcher Pill */}
      <motion.button
        type="button"
        className="chatbot-orb-btn"
        data-testid="chatbot-toggle"
        onClick={() => setOpen(!open)}
        whileHover={{ scale: 1.03, y: -1 }}
        whileTap={{ scale: 0.97 }}
        title="Open AgroPulse AI Studio (Ctrl+K)"
      >
        <div className="orb-canvas-wrap" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <AgroNeuralOrbSvg agentState={agent} />
        </div>
        <div style={{ textAlign: 'left', paddingRight: 6 }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 5 }}>
            AgroPulse AI
            {agent === 'speaking' || agent === 'listening' ? (
              <span className="voice-eq" aria-hidden="true">
                <i /><i /><i /><i />
              </span>
            ) : (
              <span style={{ fontSize: '0.62rem', padding: '1px 5px', borderRadius: 5, background: 'rgba(255,255,255,0.08)', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                <Command size={9} style={{ display: 'inline' }} />K
              </span>
            )}
          </div>
          <div
            data-testid="chatbot-agent-status"
            data-agent={agent}
            style={{ fontSize: '0.66rem', color: 'var(--meadow-bright)', fontFamily: 'var(--font-mono)' }}
          >
            {agent === 'thinking' ? t('ai.thinking') : agent === 'speaking' ? t('ai.voiceActive') : t('ai.askExpand')}
          </div>
        </div>
      </motion.button>
    </div>
  )
}
