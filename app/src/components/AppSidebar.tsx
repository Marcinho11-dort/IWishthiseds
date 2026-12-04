import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'motion/react'
import {
  ArrowLeftRight,
  Box,
  CalendarClock,
  Compass,
  Database,
  Home,
  Info,
  Map as MapIcon,
  NotebookPen,
  Pin,
  PinOff,
  ScanLine,
  Settings,
  Shield,
  Sparkles,
  X,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import { usePrefs } from '../lib/prefs'

interface SidebarItem {
  to: string
  testId: string
  labelKey: string
  icon: typeof Home
}

const SIDEBAR_GROUPS: { groupKey: string; items: SidebarItem[] }[] = [
  {
    groupKey: 'nav.groupCore',
    items: [
      { to: '/', testId: 'nav-home', labelKey: 'nav.overview', icon: Home },
      { to: '/conditions', testId: 'nav-conditions', labelKey: 'conditions.nav', icon: NotebookPen },
      { to: '/planner', testId: 'nav-planner', labelKey: 'nav.planner', icon: CalendarClock },
      { to: '/compare', testId: 'nav-compare', labelKey: 'nav.compare', icon: ArrowLeftRight },
    ],
  },
  {
    groupKey: 'nav.groupAi',
    items: [
      { to: '/map', testId: 'nav-map', labelKey: 'nav.map', icon: MapIcon },
      { to: '/field', testId: 'nav-field', labelKey: 'nav.field', icon: Compass },
      { to: '/vision', testId: 'nav-vision', labelKey: 'nav.vision', icon: ScanLine },
      { to: '/hub', testId: 'nav-hub', labelKey: 'nav.hub', icon: Sparkles },
      { to: '/lab', testId: 'nav-lab', labelKey: 'nav.lab', icon: Box },
    ],
  },
  {
    groupKey: 'nav.groupSystem',
    items: [
      { to: '/sources', testId: 'nav-sources', labelKey: 'nav.sources', icon: Database },
      { to: '/about', testId: 'nav-about', labelKey: 'nav.about', icon: Info },
      { to: '/settings', testId: 'nav-settings', labelKey: 'nav.settings', icon: Settings },
      { to: '/admin', testId: 'nav-admin', labelKey: 'nav.admin', icon: Shield },
    ],
  },
]

export const ALL_SIDEBAR_ITEMS = SIDEBAR_GROUPS.flatMap((g) => g.items)

interface AppSidebarProps {
  pinned: boolean
  onTogglePin: () => void
  mobileOpen: boolean
  onCloseMobile: () => void
}

export function AppSidebar({
  pinned,
  onTogglePin,
  mobileOpen,
  onCloseMobile,
}: AppSidebarProps) {
  const { t } = usePrefs()
  const { user } = useAuth()
  const location = useLocation()
  const [hovered, setHovered] = useState(false)
  const [nuraForcedOpen, setNuraForcedOpen] = useState(false)
  const leaveTimerRef = useRef<number | null>(null)
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  )

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const sync = () => setIsDesktop(mq.matches)
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  // Listen for NURA Tour flying over to open sidebar dynamically before clicking a link
  useEffect(() => {
    const onNuraHover = (ev: Event) => {
      const open = Boolean((ev as CustomEvent<{ open?: boolean }>).detail?.open)
      setNuraForcedOpen(open)
    }
    window.addEventListener('nura:sidebar-hover', onNuraHover)
    return () => window.removeEventListener('nura:sidebar-hover', onNuraHover)
  }, [])

  const openHover = () => {
    if (leaveTimerRef.current) {
      window.clearTimeout(leaveTimerRef.current)
      leaveTimerRef.current = null
    }
    setHovered(true)
  }

  const scheduleCloseHover = () => {
    if (leaveTimerRef.current) window.clearTimeout(leaveTimerRef.current)
    leaveTimerRef.current = window.setTimeout(() => {
      setHovered(false)
      leaveTimerRef.current = null
    }, 150)
  }

  useEffect(() => {
    return () => {
      if (leaveTimerRef.current) window.clearTimeout(leaveTimerRef.current)
    }
  }, [])

  // Close mobile drawer automatically on route navigation
  useEffect(() => {
    onCloseMobile()
  }, [location.pathname, onCloseMobile])

  // Escape key closes mobile drawer
  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileOpen, onCloseMobile])

  const renderLinks = (isCollapsed: boolean, pillId: string, mobileMode: boolean) => (
    <div className="sidebar-scroll">
      {SIDEBAR_GROUPS.map((grp) => (
        <div key={grp.groupKey} className="sidebar-group">
          <div className={`sidebar-group-title ${isCollapsed ? 'collapsed' : ''}`}>{t(grp.groupKey)}</div>
          {grp.items.map(({ to, testId, labelKey, icon: Icon }) => {
            const label = t(labelKey)
            return (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                title={label}
                aria-label={label}
                data-testid={mobileMode && testId === 'nav-home' ? 'mobile-nav-home' : testId}
                onClick={() => {
                  if (mobileMode) {
                    onCloseMobile()
                  } else if (!pinned) {
                    if (leaveTimerRef.current) {
                      window.clearTimeout(leaveTimerRef.current)
                      leaveTimerRef.current = null
                    }
                    setHovered(false)
                  }
                }}
                className={({ isActive }) =>
                  `sidebar-link ${isActive ? 'active' : ''} ${isCollapsed ? 'collapsed' : ''}`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId={pillId}
                        className="sidebar-active-pill"
                        transition={{ type: 'spring', duration: 0.34, bounce: 0.14 }}
                      />
                    )}
                    <Icon
                      size={16}
                      color={to === '/admin' && user?.role === 'admin' ? 'var(--meadow)' : undefined}
                      style={{ flexShrink: 0 }}
                    />
                    <span className="sidebar-link-label">{label}</span>
                  </>
                )}
              </NavLink>
            )
          })}
        </div>
      ))}
    </div>
  )

  const expanded = pinned || hovered || nuraForcedOpen

  return (
    <>
      {/* Left screen-edge sensor + Desktop Hover-Expand Sidebar (>= 1024px) */}
      {isDesktop && (
        <>
          <div
            className="sidebar-hover-edge"
            data-testid="sidebar-hover-edge"
            onMouseEnter={openHover}
            onMouseLeave={scheduleCloseHover}
          />
          <aside
            className={`app-sidebar ${expanded ? 'is-expanded' : 'is-collapsed'}`}
            data-testid="app-sidebar"
            data-expanded={expanded ? 'true' : 'false'}
            aria-label="Primary site sidebar"
            onMouseEnter={openHover}
            onMouseLeave={scheduleCloseHover}
            onFocus={openHover}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                scheduleCloseHover()
              }
            }}
          >
            <div className="sidebar-brand-row">
              <NavLink to="/" className="sidebar-brand-link" title="AgroPulse Uzbekistan">
                <span className="brand-dot" />
                {expanded && <span className="sidebar-brand-text">AgroPulse</span>}
              </NavLink>
              {expanded && (
                <button
                  type="button"
                  className="sidebar-collapse-btn"
                  data-testid="sidebar-collapse-btn"
                  onClick={onTogglePin}
                  aria-label={pinned ? t('nav.unpinSidebar') : t('nav.pinSidebar')}
                  title={pinned ? t('nav.unpinSidebar') : t('nav.pinSidebar')}
                >
                  {pinned ? <PinOff size={13} /> : <Pin size={13} />}
                </button>
              )}
            </div>

            {renderLinks(!expanded, 'sidebarActivePill', false)}
          </aside>
        </>
      )}

      {/* Mobile / Tablet Slide-Over Drawer (< 1024px) */}
      <AnimatePresence>
        {!isDesktop && mobileOpen && (
          <>
            <motion.div
              className="sidebar-mobile-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={onCloseMobile}
            />
            <motion.aside
              className="app-sidebar-mobile"
              data-testid="app-sidebar-mobile"
              aria-label="Mobile navigation drawer"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
            >
              <div className="sidebar-brand-row">
                <NavLink to="/" className="sidebar-brand-link" onClick={onCloseMobile}>
                  <span className="brand-dot" />
                  <span className="sidebar-brand-text">AgroPulse</span>
                </NavLink>
                <button
                  type="button"
                  className="sidebar-collapse-btn"
                  onClick={onCloseMobile}
                  aria-label={t('common.close')}
                >
                  <X size={15} />
                </button>
              </div>
              {renderLinks(false, 'sidebarMobileActivePill', true)}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  )
}
