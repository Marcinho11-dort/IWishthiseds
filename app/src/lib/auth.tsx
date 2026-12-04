import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type AccountRole = 'guest' | 'pastoralist' | 'agronomist' | 'ministry' | 'admin'

export interface LocalAccount {
  id: string
  username: string
  name: string
  email: string
  passwordHash: string
  role: AccountRole
  region: string
  createdAt: string
}

export interface SessionUser {
  id: string
  username: string
  name: string
  email: string
  role: AccountRole
  region: string
  isGuest: boolean
}

export interface AuditEntry {
  id: string
  at: string
  actor: string
  action: string
  detail: string
}

const ACCOUNTS_KEY = 'agropulse_accounts_v8'
const SESSION_KEY = 'agropulse_session_v8'
const AUDIT_KEY = 'agropulse_audit_v8'
const GATE_SEEN_KEY = 'agropulse_gate_seen_v8'

function simpleHash(raw: string): string {
  let h = 2166136261
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return `h_${(h >>> 0).toString(16)}`
}

const DEFAULT_ADMIN: LocalAccount = {
  id: 'usr_admin_root',
  username: 'admin',
  name: 'National Rangeland Admin',
  email: 'admin@agropulse.uz',
  passwordHash: simpleHash('AgroPulse2026!'),
  role: 'admin',
  region: 'Tashkent HQ',
  createdAt: '2026-01-15T08:00:00Z',
}

const DEFAULT_SHEPHERD: LocalAccount = {
  id: 'usr_shepherd_demo',
  username: 'chopon',
  name: 'Sardor Karimov',
  email: 'sardor@zaamin-yaylov.uz',
  passwordHash: simpleHash('zaamin2026'),
  role: 'pastoralist',
  region: 'Jizzakh (Zaamin)',
  createdAt: '2026-04-02T10:20:00Z',
}

function loadAccounts(): LocalAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY)
    if (!raw) return [DEFAULT_ADMIN, DEFAULT_SHEPHERD]
    const list = JSON.parse(raw) as LocalAccount[]
    if (!list.some((a) => a.username === 'admin')) return [DEFAULT_ADMIN, ...list]
    return list
  } catch {
    return [DEFAULT_ADMIN, DEFAULT_SHEPHERD]
  }
}

function loadSession(): SessionUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as SessionUser) : null
  } catch {
    return null
  }
}

function loadAudit(): AuditEntry[] {
  try {
    const raw = localStorage.getItem(AUDIT_KEY)
    if (raw) return JSON.parse(raw) as AuditEntry[]
  } catch {
    // ignore
  }
  return [
    {
      id: 'aud_init',
      at: new Date().toISOString(),
      actor: 'System',
      action: 'DATASET_READY',
      detail: 'Loaded 24 Uzbekistan rangeland zones, 90 paddocks, 48 water points',
    },
  ]
}

interface AuthCtxValue {
  user: SessionUser | null
  accounts: LocalAccount[]
  auditLog: AuditEntry[]
  modalOpen: boolean
  setModalOpen: (v: boolean) => void
  login: (identifier: string, password: string) => { ok: boolean; error?: string }
  register: (name: string, email: string, password: string, role: AccountRole, region: string) => { ok: boolean; error?: string }
  enterAsGuest: () => void
  logout: () => void
  logAudit: (action: string, detail: string) => void
  clearAudit: () => void
}

const AuthContext = createContext<AuthCtxValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [accounts, setAccounts] = useState<LocalAccount[]>(() => loadAccounts())
  const [user, setUser] = useState<SessionUser | null>(() => {
    const existing = loadSession()
    if (existing) return existing
    return {
      id: 'guest',
      username: 'guest',
      name: 'Guest Explorer',
      email: 'guest@local.cache',
      role: 'guest',
      region: 'Uzbekistan',
      isGuest: true,
    }
  })
  const [auditLog, setAuditLog] = useState<AuditEntry[]>(() => loadAudit())
  const [modalOpen, setModalOpen] = useState<boolean>(false)

  useEffect(() => {
    try {
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts))
    } catch {
      // ignore
    }
  }, [accounts])

  useEffect(() => {
    try {
      if (user) localStorage.setItem(SESSION_KEY, JSON.stringify(user))
      else localStorage.removeItem(SESSION_KEY)
    } catch {
      // ignore
    }
  }, [user])

  useEffect(() => {
    try {
      localStorage.setItem(AUDIT_KEY, JSON.stringify(auditLog.slice(0, 60)))
    } catch {
      // ignore
    }
  }, [auditLog])

  const logAudit = useCallback((action: string, detail: string) => {
    setAuditLog((prev) => [
      {
        id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        at: new Date().toISOString(),
        actor: loadSession()?.username ?? 'guest',
        action,
        detail,
      },
      ...prev.slice(0, 59),
    ])
  }, [])

  const enterAsGuest = useCallback(() => {
    const guestUser: SessionUser = {
      id: 'guest',
      username: 'guest',
      name: 'Guest Explorer',
      email: 'guest@local.cache',
      role: 'guest',
      region: 'Uzbekistan',
      isGuest: true,
    }
    setUser(guestUser)
    setModalOpen(false)
    try {
      localStorage.setItem(GATE_SEEN_KEY, '1')
    } catch {
      // ignore
    }
    logAudit('GUEST_ACCESS', 'Entered platform immediately via Guest mode')
  }, [logAudit])

  const login = useCallback(
    (identifier: string, password: string): { ok: boolean; error?: string } => {
      const idLow = identifier.trim().toLowerCase()
      if (!idLow || !password.trim()) {
        return { ok: false, error: 'Please enter username/email and password.' }
      }
      const hashed = simpleHash(password.trim())
      const match = accounts.find(
        (a) =>
          (a.username.toLowerCase() === idLow || a.email.toLowerCase() === idLow) &&
          a.passwordHash === hashed,
      )
      if (!match) {
        return { ok: false, error: 'Invalid credentials. Try admin / AgroPulse2026! or create a local account.' }
      }
      setUser({
        id: match.id,
        username: match.username,
        name: match.name,
        email: match.email,
        role: match.role,
        region: match.region,
        isGuest: false,
      })
      setModalOpen(false)
      try {
        localStorage.setItem(GATE_SEEN_KEY, '1')
      } catch {
        // ignore
      }
      logAudit('USER_LOGIN', `${match.username} (${match.role}) signed in`)
      return { ok: true }
    },
    [accounts, logAudit],
  )

  const register = useCallback(
    (name: string, email: string, password: string, role: AccountRole, region: string): { ok: boolean; error?: string } => {
      const cleanEmail = email.trim().toLowerCase()
      const cleanName = name.trim()
      if (cleanName.length < 2) return { ok: false, error: 'Enter your full name (min 2 chars).' }
      if (!cleanEmail.includes('@')) return { ok: false, error: 'Enter a valid email address.' }
      if (password.trim().length < 4) return { ok: false, error: 'Password must be at least 4 characters.' }
      if (accounts.some((a) => a.email.toLowerCase() === cleanEmail)) {
        return { ok: false, error: 'An account with this email already exists locally. Sign in instead.' }
      }
      const username = cleanEmail.split('@')[0].replace(/[^a-z0-9_]/g, '') || `user_${Date.now().toString(36)}`
      const safeRole: AccountRole = role === 'admin' ? 'pastoralist' : role
      const acc: LocalAccount = {
        id: `usr_${Date.now().toString(36)}`,
        username,
        name: cleanName,
        email: cleanEmail,
        passwordHash: simpleHash(password.trim()),
        role: safeRole,
        region: region || 'Uzbekistan',
        createdAt: new Date().toISOString(),
      }
      setAccounts((prev) => [...prev, acc])
      setUser({
        id: acc.id,
        username: acc.username,
        name: acc.name,
        email: acc.email,
        role: acc.role,
        region: acc.region,
        isGuest: false,
      })
      setModalOpen(false)
      try {
        localStorage.setItem(GATE_SEEN_KEY, '1')
      } catch {
        // ignore
      }
      logAudit('USER_REGISTERED', `${acc.name} (${acc.role}, ${acc.region}) registered in local cache`)
      return { ok: true }
    },
    [accounts, logAudit],
  )

  const logout = useCallback(() => {
    logAudit('USER_LOGOUT', `${user?.username ?? 'user'} signed out`)
    setUser(null)
  }, [logAudit, user])

  const clearAudit = useCallback(() => setAuditLog([]), [])

  const value = useMemo<AuthCtxValue>(
    () => ({
      user,
      accounts,
      auditLog,
      modalOpen,
      setModalOpen,
      login,
      register,
      enterAsGuest,
      logout,
      logAudit,
      clearAudit,
    }),
    [user, accounts, auditLog, modalOpen, login, register, enterAsGuest, logout, logAudit, clearAudit],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const c = useContext(AuthContext)
  if (!c) throw new Error('useAuth must be used inside AuthProvider')
  return c
}
