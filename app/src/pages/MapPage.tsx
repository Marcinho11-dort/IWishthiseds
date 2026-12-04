import { PastureMap } from '../components/PastureMap'
import { PasturePanel } from '../components/PasturePanel'
import { SeasonDock } from '../components/SeasonDock'

export function MapPage() {
  return (
    <div className="fullscreen-viewport" data-testid="map-page">
      <PastureMap />
      <PasturePanel />
      <SeasonDock />
    </div>
  )
}
