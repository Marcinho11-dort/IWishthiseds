import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { Menu, Play, User } from 'lucide-react'
import { useAuth } from '../lib/auth'
import type { Lang } from '../lib/i18n'
import { usePrefs } from '../lib/prefs'
import { useApp } from '../lib/store'
import { ALL_SIDEBAR_ITEMS } from './AppSidebar'

interface NavBarProps {
  onStartTour?: () => void
  onOpenMobileMenu?: () => void
}

export function NavBar({ onStartTour, onOpenMobileMenu }: NavBarProps) {
  const { index } = useApp()
  const { prefs, setLang, t } = usePrefs()
  const { user, setModalOpen } = useAuth()
  const location = useLocation()
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  )

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const sync = () => setIsDesktop(mq.matches)
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  const activeItem =
    ALL_SIDEBAR_ITEMS.find((it) => (it.to === '/' ? location.pathname === '/' : location.pathname.startsWith(it.to))) ??
    ALL_SIDEBAR_ITEMS[0]
  const ActiveIcon = activeItem.icon

  return (
    <header className="site-navbar" data-testid="site-navbar">
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
        {!isDesktop && onOpenMobileMenu && (
          <button
            type="button"
            className="btn-secondary mobile-menu-btn"
            data-testid="mobile-menu-btn"
            onClick={onOpenMobileMenu}
            aria-label={t('nav.menu')}
            title={t('nav.menu')}
          >
            <Menu size={16} />
          </button>
        )}

        {!isDesktop && (
          <NavLink
            to="/"
            data-testid="nav-home"
            className="mobile-brand-link"
            style={{ alignItems: 'center', gap: 6, flexShrink: 0 }}
          >
            <span className="brand-dot" />
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: '0.88rem',
                letterSpacing: '-0.025em',
              }}
            >
              AgroPulse
            </span>
          </NavLink>
        )}

        <div className="topbar-active-crumb">
          <ActiveIcon size={14} color="var(--meadow)" style={{ flexShrink: 0 }} />
          <span className="topbar-crumb-title">{t(activeItem.labelKey)}</span>
        </div>

        <span className="badge-neutral desktop-only-hud">
          {index ? `${index.pastures.length} ${t('nav.zones')}` : 'UZ'}
        </span>
      </div>

      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        {/* Header Quick Language Switcher */}
        <div className="lang-switcher" data-testid="header-lang-switcher" role="group" aria-label="Switch language">
          {(['en', 'uz', 'ru', 'kaa'] as Lang[]).map((code) => (
            <button
              key={code}
              type="button"
              className={prefs.lang === code ? 'active' : ''}
              data-testid={`header-lang-${code}`}
              onClick={() => setLang(code)}
            >
              {code === 'uz' ? "O'Z" : code === 'kaa' ? 'KAA' : code.toUpperCase()}
            </button>
          ))}
        </div>

        {/* Guided Interactive 3D Tour Trigger */}
        {onStartTour && (
          <button
            type="button"
            className="btn-secondary nav-tour"
            data-testid="btn-start-tour"
            style={{ padding: '5px 10px', fontSize: '0.75rem', borderRadius: 8 }}
            onClick={onStartTour}
            title={t('nav.tour')}
            aria-label={t('nav.tour')}
          >
            <Play size={13} color="var(--meadow)" /> <span>{t('nav.tour')}</span>
          </button>
        )}

        {/* Auth / Guest Account Pill */}
        <button
          type="button"
          className={user?.role === 'admin' ? 'badge-live' : 'badge-neutral'}
          data-testid="nav-auth-btn"
          style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 9px' }}
          onClick={() => setModalOpen(true)}
          title={t('settings.signInReg')}
        >
          <User size={11} />
          <span style={{ maxWidth: 74, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {user ? (user.isGuest ? t('nav.guest') : user.username) : t('nav.signin')}
          </span>
        </button>
      </div>
    </header>
  )
}
