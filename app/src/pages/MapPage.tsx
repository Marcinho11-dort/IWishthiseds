import { PastureMap } from '../components/PastureMap'

export function MapPage() {
  return (
    <div className="fullscreen-viewport" data-testid="map-page">
      <PastureMap floodFocus />
    </div>
  )
}
