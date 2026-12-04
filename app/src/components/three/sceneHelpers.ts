export interface PaddockStatus {
  code: string
  health: number
  grazingNow: boolean
}

export interface TranshumanceStop {
  month: string
  elevationM: number
  snowlineM: number
  zoneName: string
  pastureId: string
  band: string
  xPos: number
  advisory: string
}

export function ndviToHex(ndvi: number): string {
  if (ndvi >= 0.58) return '#10b981'
  if (ndvi >= 0.42) return '#34d399'
  if (ndvi >= 0.26) return '#fbbf24'
  return '#f87171'
}

export function seededRand(seed: number): () => number {
  let s = (seed >>> 0) || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

export function computePaddockHealth(
  day: number,
  mode: 'rotational' | 'continuous',
  baseNdvi: number,
  headCount: number,
): PaddockStatus[] {
  const clampDay = Math.max(1, Math.min(120, day))
  const loadFactor = Math.min(1.35, Math.max(0.65, headCount / 450))
  const basePeak = Math.min(0.98, Math.max(0.42, baseNdvi / 0.72))

  if (mode === 'continuous') {
    const drop = (clampDay / 120) * 0.72 * loadFactor
    const h = Math.max(0.12, basePeak - drop)
    return ['A', 'B', 'C', 'D'].map((code) => ({
      code,
      health: Number(h.toFixed(2)),
      grazingNow: true,
    }))
  }

  const activeIdx = Math.min(3, Math.floor((clampDay - 1) / 30))
  return ['A', 'B', 'C', 'D'].map((code, idx) => {
    const pStart = idx * 30 + 1
    const pEnd = (idx + 1) * 30
    let h = basePeak
    if (clampDay >= pStart && clampDay <= pEnd) {
      const progress = (clampDay - pStart) / 30
      h = Math.max(0.48, basePeak - progress * 0.34 * loadFactor)
    } else if (clampDay > pEnd) {
      const restProgress = Math.min(1, (clampDay - pEnd) / 65)
      const trough = Math.max(0.48, basePeak - 0.34 * loadFactor)
      h = trough + (basePeak * 0.96 - trough) * restProgress
    }
    return {
      code,
      health: Number(Math.min(1, h).toFixed(2)),
      grazingNow: idx === activeIdx,
    }
  })
}

export const SEASONAL_TRANSHUMANCE: TranshumanceStop[] = [
  { month: 'Jan', elevationM: 252, snowlineM: 1050, zoneName: 'Central Kyzylkum Range', pastureId: 'central_kyzylkum', band: 'Winter Desert Range', xPos: -2.4, advisory: 'Shelter karakul flocks in Kyzylkum saxaul basins below frost ridges.' },
  { month: 'Feb', elevationM: 260, snowlineM: 1180, zoneName: 'Ustyurt & Muynak Steppe', pastureId: 'ustyurt_muynak', band: 'Late Winter Desert', xPos: -2.2, advisory: 'Early Carex shoots emerge on low sandy plains around perennial artesian wells.' },
  { month: 'Mar', elevationM: 528, snowlineM: 1450, zoneName: 'Guzor Dry Karakul Belt', pastureId: 'guzor_steppe', band: 'Early Ephemeral Plains', xPos: -1.35, advisory: 'Spring ephemerals peak quickly; transition herds out of winter desert quarters.' },
  { month: 'Apr', elevationM: 695, snowlineM: 1780, zoneName: 'Nuratau Piedmont Steppe', pastureId: 'nuratau_piedmont', band: 'Spring Adyr Foothills', xPos: -0.65, advisory: 'Lush Poa bulbosa & foothill springs support calving & lambing on piedmont belts.' },
  { month: 'May', elevationM: 1245, snowlineM: 2250, zoneName: 'Dehqonobod Juniper Uplands', pastureId: 'dehqonobod_uplands', band: 'Mid-Elevation Ascent', xPos: 0.35, advisory: 'Climb into juniper uplands as foothill ephemerals begin drying out.' },
  { month: 'Jun', elevationM: 1940, snowlineM: 2780, zoneName: 'Zaamin Sub-Alpine Yaylov', pastureId: 'zaamin_alpine', band: 'Sub-Alpine Summer Yaylov', xPos: 1.55, advisory: 'Peak Festuca & clover biomass above 1,900m keeps herds cool and hydrated.' },
  { month: 'Jul', elevationM: 2160, snowlineM: 3150, zoneName: 'Kamchik–Pap Ridge Yaylov', pastureId: 'kamchik_highland', band: 'Peak Alpine Ridge', xPos: 2.25, advisory: 'High glacial meadows provide vital summer protein while lowlands bake above 40°C.' },
  { month: 'Aug', elevationM: 1680, snowlineM: 3000, zoneName: 'Boysun Mountain Meadow', pastureId: 'boysun_mountains', band: 'Highland Rotated Meadows', xPos: 1.25, advisory: 'Rotate off early grazed ridges before late-summer drought tightens grass regrowth.' },
  { month: 'Sep', elevationM: 1340, snowlineM: 2550, zoneName: 'Ohangaron Chatkal Slope', pastureId: 'ohangaron_foothills', band: 'Early Autumn Descent', xPos: 0.6, advisory: 'Descend smoothly before early ridge frosts; utilize tallgrass foothills.' },
  { month: 'Oct', elevationM: 1160, snowlineM: 2050, zoneName: 'Sokh Valley Terraces', pastureId: 'sokh_piedmont', band: 'Piedmont Autumn Stubble', xPos: 0.1, advisory: 'Piedmont alluvial terraces & aftermath residues buffer herds ahead of winter.' },
  { month: 'Nov', elevationM: 785, snowlineM: 1550, zoneName: 'Kushrabat Rolling Steppe', pastureId: 'kushrabat_steppe', band: 'Lower Foothill Transition', xPos: -0.8, advisory: 'Step down to sheltered foothills; autumn rain renews hardy perennials.' },
  { month: 'Dec', elevationM: 258, snowlineM: 1120, zoneName: 'Aidar–Arnasay Shore Range', pastureId: 'aidar_arnasay', band: 'Winter Riparian Reserve', xPos: -2.0, advisory: 'Winter riparian reed belts and saline shrubs near Aidar Bay sustain maintenance rations.' },
]
