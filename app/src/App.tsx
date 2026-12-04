import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import './motion.css'
import { AgroChatbot } from './components/AgroChatbot'
import { AgroPreloader } from './components/AgroPreloader'
import { AppSidebar } from './components/AppSidebar'
import { NavBar } from './components/NavBar'
import { RouteTelemetryLoader } from './components/RouteTelemetryLoader'
import { AuthProvider, useAuth } from './lib/auth'
import { AssistantProvider } from './lib/chat'
import { PrefsProvider, usePrefs } from './lib/prefs'
import { AppProvider, useApp } from './lib/store'
import { HomePage } from './pages/HomePage'

const AuthModal = lazy(() => import('./components/AuthModal').then((m) => ({ default: m.AuthModal })))
const DemoTourOverlay = lazy(() => import('./components/DemoTourOverlay').then((m) => ({ default: m.DemoTourOverlay })))
const NuraSneakyReminder = lazy(() => import('./components/NuraSneakyReminder').then((m) => ({ default: m.NuraSneakyReminder })))
const AboutPage = lazy(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })))
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })))
const ComparePage = lazy(() => import('./pages/ComparePage').then((m) => ({ default: m.ComparePage })))
const ConditionsPage = lazy(() => import('./pages/ConditionsPage').then((m) => ({ default: m.ConditionsPage })))
const Field360Page = lazy(() => import('./pages/Field360Page').then((m) => ({ default: m.Field360Page })))
const InnovationHubPage = lazy(() => import('./pages/InnovationHubPage').then((m) => ({ default: m.InnovationHubPage })))
const Lab3DPage = lazy(() => import('./pages/Lab3DPage').then((m) => ({ default: m.Lab3DPage })))
const MapPage = lazy(() => import('./pages/MapPage').then((m) => ({ default: m.MapPage })))
const PlannerPage = lazy(() => import('./pages/PlannerPage').then((m) => ({ default: m.PlannerPage })))
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const SourcesPage = lazy(() => import('./pages/SourcesPage').then((m) => ({ default: m.SourcesPage })))
const VisionDoctorPage = lazy(() => import('./pages/VisionDoctorPage').then((m) => ({ default: m.VisionDoctorPage })))

function AgroPulseShell() {
  const { index, loading, refreshAll } = useApp()
  const { modalOpen } = useAuth()
  const { prefs, t } = usePrefs()
  const location = useLocation()
  const navigationType = useNavigationType()
  const [introDone, setIntroDone] = useState(false)
  const [tourActive, setTourActive] = useState(false)
  const [tourLocked, setTourLocked] = useState(false)
  const [sidebarPinned, setSidebarPinned] = useState(() => {
    try {
      return localStorage.getItem('agropulse_sidebar_pinned') === '1'
    } catch {
      return false
    }
  })
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const handleCloseMobileMenu = useCallback(() => setMobileMenuOpen(false), [])
  const handleToggleSidebarPin = useCallback(() => {
    setSidebarPinned((prev) => {
      const next = !prev
      try {
        localStorage.setItem('agropulse_sidebar_pinned', next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  }, [])
  const handleIntroDone = useCallback(() => setIntroDone(true), [])
  const handleTourClose = useCallback(() => {
    setTourActive(false)
    setTourLocked(false)
  }, [])

  const systemReducedMotion = useReducedMotion()
  const motionEnabled = !prefs.reduceMotion && !systemReducedMotion
  const coverReady = introDone && !modalOpen && !tourActive

  useEffect(() => {
    document.body.classList.toggle('sidebar-pinned', sidebarPinned)
    return () => document.body.classList.remove('sidebar-pinned')
  }, [sidebarPinned])

  useEffect(() => {
    document.body.classList.toggle('tour-active', tourActive || tourLocked)
    return () => document.body.classList.remove('tour-active')
  }, [tourActive, tourLocked])

  useEffect(() => {
    const onStartTour = () => setTourActive(true)
    window.addEventListener('agropulse:start-tour', onStartTour)
    return () => window.removeEventListener('agropulse:start-tour', onStartTour)
  }, [])

  return (
    <>
      <AppSidebar
        pinned={sidebarPinned}
        onTogglePin={handleToggleSidebarPin}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={handleCloseMobileMenu}
      />
      <NavBar
        onStartTour={() => setTourActive(true)}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
      />
      {introDone && motionEnabled && !tourActive && <RouteTelemetryLoader />}

      <div className="app-main-shell">
        <AnimatePresence mode="wait" initial={false} onExitComplete={() => {
          if (!tourActive && navigationType !== 'POP') window.scrollTo(0, 0)
        }}>
          <motion.main
            key={location.pathname}
            initial={false}
            animate={{ opacity: 1 }}
            exit={{ opacity: [1, 1], transition: { duration: motionEnabled && !tourActive ? 0.31 : 0 } }}
          >
            <Suspense fallback={<div className="container" style={{ padding: '48px 18px', color: 'var(--text-muted)' }}>{t('common.loading')}</div>}>
            <Routes location={location}>
            <Route path="/" element={<HomePage coverReady={coverReady} />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/conditions" element={<ConditionsPage />} />
            <Route path="/lab" element={<Lab3DPage />} />
            <Route path="/vision" element={<VisionDoctorPage />} />
            <Route path="/hub" element={<InnovationHubPage />} />
            <Route path="/field" element={<Field360Page />} />
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/planner" element={<PlannerPage />} />
            <Route path="/compare" element={<ComparePage />} />
            <Route path="/sources" element={<SourcesPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="*" element={<HomePage coverReady={coverReady} />} />
            </Routes>
            </Suspense>
          </motion.main>
        </AnimatePresence>
      </div>


      {/* Hide AgroPulse AI during NURA 3D Tour Mode (replaced by "For questions about site") and restore immediately after */}
      {!tourLocked && <AgroChatbot />}
      {tourActive && (
        <Suspense fallback={null}>
          <DemoTourOverlay active={tourActive} onClose={handleTourClose} onTourModeChange={setTourLocked} />
        </Suspense>
      )}
      {introDone && !tourActive && !modalOpen && (
        <Suspense fallback={null}>
          <NuraSneakyReminder
            introDone={introDone}
            tourActive={tourActive}
            onLaunchTour={() => setTourActive(true)}
          />
        </Suspense>
      )}
      {introDone && !tourActive && modalOpen && (
        <Suspense fallback={null}>
          <AuthModal />
        </Suspense>
      )}

      <AnimatePresence>
        {!introDone && (!index && !loading
          ? <div className="preloader-overlay" role="alert"><div className="preloader-content">
              <p>{t('conditions.failed')}</p>
              <button className="btn-primary" type="button" onClick={() => void refreshAll().catch(() => {})}>{t('conditions.retry')}</button>
            </div></div>
          : <AgroPreloader ready={Boolean(index)} onDone={handleIntroDone} />)}
      </AnimatePresence>
    </>
  )
}

export default function App() {
  return (
    <PrefsProvider>
      <AuthProvider>
        <AppProvider>
          <AssistantProvider>
            <AgroPulseShell />
          </AssistantProvider>
        </AppProvider>
      </AuthProvider>
    </PrefsProvider>
  )
}
