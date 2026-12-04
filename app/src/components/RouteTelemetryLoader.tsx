import { useLayoutEffect, useRef } from 'react'
import { Aperture, Compass, Crosshair, Layers3 } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useApp } from '../lib/store'
import { usePrefs } from '../lib/prefs'
import { asset } from '../lib/asset'

const pages: Record<string, string> = {
  '/': 'nav.overview', '/map': 'nav.map', '/field': 'nav.field', '/vision': 'nav.vision',
  '/lab': 'nav.lab', '/hub': 'nav.hub', '/admin': 'nav.admin', '/settings': 'nav.settings',
  '/sources': 'extra.sourcesTitle', '/about': 'extra.aboutTitle',
  '/planner': 'extra.plannerTitle', '/compare': 'extra.compareTitle',
}

export function RouteTelemetryLoader() {
  const { pathname } = useLocation()
  const { index, selectedId } = useApp()
  const { t } = usePrefs()
  const ref = useRef<HTMLDivElement>(null)
  const lastPath = useRef(pathname)
  const station = index?.pastures.find(p => p.id === selectedId)
  useLayoutEffect(() => {
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    const stage = ref.current
    if (!stage) return
    const animations: Animation[] = []
    const verticalSeam = pathname === '/field' || pathname === '/vision'
    stage.querySelectorAll('.transit-leaf').forEach((leaf, i) => {
      const axis = verticalSeam ? 'X' : 'Y'
      const away = `translate${axis}(${i === 0 ? '-103%' : '103%'})`
      animations.push(leaf.animate([
        { transform: away, offset: 0, easing: 'cubic-bezier(.48,.02,.7,1)' },
        { transform: 'translate(0, 0)', offset: .34 },
        { transform: 'translate(0, 0)', offset: .49, easing: 'cubic-bezier(.16,.9,.26,1)' },
        { transform: away, offset: 1 },
      ], 920))
    })
    const lock = stage.querySelector('.transit-lock')
    if (lock) animations.push(lock.animate([
      { opacity: 0, clipPath: 'inset(42% 49%)', offset: 0 },
      { opacity: 1, clipPath: 'inset(0)', offset: .32 },
      { opacity: 1, clipPath: 'inset(0)', offset: .55 },
      { opacity: 0, clipPath: 'inset(48% 0)', offset: .78 },
      { opacity: 0, clipPath: 'inset(50%)', offset: 1 },
    ], 920))
    return () => animations.forEach(anim => anim.cancel())
  }, [pathname])

  const Icon = pathname === '/field' ? Compass : pathname === '/map' ? Crosshair : pathname === '/lab' ? Layers3 : Aperture
  return (
    <div className="atlas-transit" data-vertical={pathname === '/field' || pathname === '/vision'} ref={ref} aria-hidden="true" data-testid="route-telemetry-loader">
      {[0, 1].map(i => <div className="transit-leaf" key={i}>
        <div className="transit-plate">{station?.panorama && <img src={asset(station.panorama)} alt="" />}<i /></div>
      </div>)}
      <div className="transit-lock"><Icon size={25} strokeWidth={1.3} /><strong>{t(pages[pathname] ?? 'nav.overview')}</strong></div>
    </div>
  )
}
