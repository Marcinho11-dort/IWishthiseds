import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { KeyRound, ShieldCheck, UserCheck, UserPlus, X } from 'lucide-react'
import { useAuth, type AccountRole } from '../lib/auth'
import { usePrefs } from '../lib/prefs'

export function AuthModal() {
  const { user, modalOpen, setModalOpen, login, register, enterAsGuest } = useAuth()
  const { t } = usePrefs()
  const handleClose = () => (user ? setModalOpen(false) : enterAsGuest())
  const [tab, setTab] = useState<'signin' | 'register'>('signin')
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<AccountRole>('pastoralist')
  const [region, setRegion] = useState('Jizzakh (Zaamin)')
  const [error, setError] = useState<string | null>(null)

  const handleSignIn = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const res = login(identifier, password)
    if (!res.ok) setError(res.error ?? 'Sign in failed')
  }

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const res = register(name, email, password, role, region)
    if (!res.ok) setError(res.error ?? 'Registration failed')
  }

  return (
    <AnimatePresence>
      {modalOpen && (
        <motion.div
          className="modal-backdrop"
          data-testid="auth-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          <motion.div
            className="modal-sheet"
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: '0.75rem', color: 'var(--meadow-bright)', fontWeight: 600 }}>
                    <ShieldCheck size={14} /> {t('auth.badge')}
                  </div>
                  <span style={{ fontSize: '0.68rem', padding: '2px 7px', borderRadius: 999, background: 'rgba(148, 163, 184, 0.14)', border: '1px solid rgba(148, 163, 184, 0.25)', color: 'var(--text-dim)', fontWeight: 500 }}>
                    {t('auth.demoBadge')}
                  </span>
                </div>
                <h2 className="serif-h2" style={{ fontSize: '1.45rem', marginTop: 4 }}>
                  {t('auth.title')}
                </h2>
                <p style={{ margin: '5px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {t('auth.sub')}
                </p>
              </div>
              <button type="button" className="btn-secondary" style={{ padding: '6px 8px' }} onClick={handleClose} aria-label={t('common.close')}>
                <X size={14} />
              </button>
            </div>

            {/* Instant Guest Entry — zero signup barrier! */}
            <button
              type="button"
              className="btn-primary"
              data-testid="btn-enter-guest"
              onClick={enterAsGuest}
              style={{ width: '100%', padding: '11px 16px', marginTop: 14, fontSize: '0.86rem' }}
            >
              <UserCheck size={15} /> {t('auth.guestBtn')}
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '14px 0' }}>
              <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{t('auth.orDivider')}</span>
              <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
            </div>

            <div className="segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr', marginBottom: 12 }}>
              <button type="button" className={tab === 'signin' ? 'active' : ''} onClick={() => { setTab('signin'); setError(null) }}>
                <KeyRound size={13} /> {t('auth.tabSignIn')}
              </button>
              <button type="button" className={tab === 'register' ? 'active' : ''} onClick={() => { setTab('register'); setError(null) }}>
                <UserPlus size={13} /> {t('auth.tabRegister')}
              </button>
            </div>

            {error && (
              <div className="status-banner overgrazing_alert" style={{ marginBottom: 10, padding: '8px 10px', fontSize: '0.78rem' }}>
                {error}
              </div>
            )}

            {tab === 'signin' ? (
              <form onSubmit={handleSignIn} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
                  {t('auth.identifier')}
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="admin / email@example.uz"
                    className="studio-input"
                    data-testid="auth-identifier"
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
                  {t('auth.password')}
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="studio-input"
                    data-testid="auth-password"
                  />
                </label>
                <button type="submit" className="btn-secondary" style={{ width: '100%', marginTop: 2 }} data-testid="btn-auth-submit">
                  {t('auth.submitSignIn')}
                </button>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textAlign: 'center' }}>
                  {t('auth.adminHint')}
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    {t('auth.fullName')}
                    <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Azizbek T." className="studio-input" />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    {t('auth.region')}
                    <input type="text" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="Navoi / Jizzakh" className="studio-input" />
                  </label>
                </div>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                  {t('auth.email')}
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@pasture.uz" className="studio-input" />
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    {t('auth.password')}
                    <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••" className="studio-input" />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    {t('auth.role')}
                    <select value={role} onChange={(e) => setRole(e.target.value as AccountRole)} className="studio-input">
                      <option value="pastoralist">{t('common.pastoralist')}</option>
                      <option value="agronomist">{t('common.agronomist')}</option>
                      <option value="ministry">{t('common.ministry')}</option>
                    </select>
                  </label>
                </div>
                <button type="submit" className="btn-secondary" style={{ width: '100%', marginTop: 4 }}>
                  {t('auth.submitRegister')}
                </button>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
