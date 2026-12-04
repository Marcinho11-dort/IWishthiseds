import type { SentinelObservation } from './api'

export function sentinelMethod(observation: SentinelObservation) {
  if (!observation.live) return 'conditions.base'
  return observation.source.includes('CDSE') ? 'conditions.band' : 'conditions.estimate'
}
