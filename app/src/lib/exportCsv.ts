import type {
  FirmsThreat,
  PastureSnapshot,
  PastureSummary,
  SentinelObservation,
  SimulationResult,
} from './api'
import { translate, type Lang } from './i18n'
import { sentinelMethod } from './sentinelMethod'

function csvEscape(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return ''
  let s = String(v)
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) {
    s = "'" + s
  }
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

export function downloadUtf8BomCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const csv = '\uFEFF' + rows.map(r => r.map(csvEscape).join(',')).join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1200)
}

export function exportNationalPasturesCsv(
  pastures: PastureSummary[],
  monthLabel: string,
  lang: Lang,
  sentinelList: SentinelObservation[] = [],
  threats: FirmsThreat[] = [],
) {
  const sMap = new Map(sentinelList.map(s => [s.pasture_id, s]))
  const tMap = new Map(threats.map(t => [t.pasture_id, t]))

  const headers =
    lang === 'uz'
      ? [
          'Zona ID',
          'Yaylov nomi',
          'Viloyat',
          'Biom',
          'Balandlik (m)',
          'Maydon (ga)',
          `NDVI (${monthLabel})`,
          'Holat',
          'Biomassa (kg/ga)',
          'Foydali yem-xashak (kg)',
          'Degradatsiya xavfi (0-100)',
          'Eng yaqin suv (km)',
          'Suv holati',
          'Ma’lumot manbai',
          'Sentinel-2 sana',
          'Sentinel-2 bulut (%)',
          'NDVI', 'NDVI manbai',
          'NASA FIRMS eng yaqin yongin (km)',
          'NASA FIRMS quvvat (MW)',
        ]
      : lang === 'ru'
        ? [
            'ID зоны',
            'Название пастбища',
            'Регион',
            'Биом',
            'Высота (м)',
            'Площадь (га)',
            `NDVI (${monthLabel})`,
            'Состояние',
            'Биомасса (кг/га)',
            'Доступный корм (кг)',
            'Риск деградации (0-100)',
            'Ближ. вода (км)',
            'Статус водопоя',
            'Происхождение данных',
            'Дата Sentinel-2',
            'Облачность Sentinel-2 (%)',
            'NDVI', 'Источник NDVI',
            'NASA FIRMS ближ. пожар (км)',
            'NASA FIRMS мощность (МВт)',
          ]
        : [
            'Zone ID',
            'Pasture Name',
            'Province',
            'Biome',
            'Elevation (m)',
            'Area (ha)',
            `NDVI (${monthLabel})`,
            'Condition',
            'Biomass (kg/ha)',
            'Usable Forage (kg)',
            'Degradation Risk (0-100)',
            'Nearest Water (km)',
            'Water Status',
            'Provenance',
            'Sentinel-2 Pass Date',
            'Sentinel-2 Cloud (%)',
            'NDVI', 'NDVI source',
            'Nearest NASA FIRMS Fire (km)',
            'NASA FIRMS Peak FRP (MW)',
          ]

  const rows: (string | number | null | undefined)[][] = [headers]
  for (const p of pastures) {
    const s = sMap.get(p.id)
    const th = tMap.get(p.id)
    rows.push([
      p.id,
      p.name,
      p.province,
      p.biome,
      p.elevation_m,
      p.area_ha,
      p.ndvi.toFixed(3),
      p.condition,
      p.mean_biomass_kg_ha,
      p.usable_forage_kg,
      p.degradation_pressure,
      p.nearest_water_km ?? '',
      p.water_availability_status ?? '',
      p.provenance?.source_kind ?? '',
      s?.live ? s.acquired_date : '',
      s?.live ? s.cloud_cover_pct : '',
      s ? s.live_ndvi.toFixed(3) : '',
      s ? translate(lang, sentinelMethod(s)) : '',
      th ? th.nearest_distance_km : '',
      th ? th.max_frp_mw : '',
    ])
  }

  const stamp = new Date().toISOString().slice(0, 10)
  downloadUtf8BomCsv(`agropulse-uzbekistan-${pastures.length}-zones-${stamp}.csv`, rows)
}

export function exportPaddockScheduleCsv(
  pasture: PastureSnapshot,
  sim: SimulationResult,
  lang: Lang,
) {
  const headers =
    lang === 'uz'
      ? ['Bosqich', 'Uchastka', 'Maydon (ga)', 'Foydali yem (kg)', 'To‘liq kun', 'Aniq soat', 'Kun oraligi', 'Keyingi dam (kun)', 'Izoh']
      : lang === 'ru'
        ? ['Шаг', 'Загон', 'Площадь (га)', 'Корм (кг)', 'Полных дней', 'Точно (часы)', 'Окно дней', 'Отдых (дн.)', 'Примечание']
        : ['Step', 'Paddock', 'Area (ha)', 'Usable Forage (kg)', 'Full Days', 'Exact Hours', 'Day Window', 'Rest After (days)', 'Note']

  const exactHours = sim.total_usable_exact_hours ?? 0
  const waterInfo = pasture.nearest_water
    ? `${pasture.nearest_water.name} (${pasture.nearest_water.distance_km} km, ${pasture.nearest_water.status})`
    : pasture.water_availability_status === 'only_dry_sources' && pasture.nearest_dry_water
      ? `DRY: ${pasture.nearest_dry_water.name} (${pasture.nearest_dry_water.distance_km} km)`
      : 'no_water_data'

  const rows: (string | number | null | undefined)[][] = [
    [
      pasture.name,
      pasture.province,
      `NDVI ${pasture.ndvi.toFixed(2)}`,
      `${sim.head_count} ${sim.livestock_label}`,
      `${sim.total_sustainable_days}d (${exactHours}h)`,
      `${sim.daily_water_demand_liters} L/d`,
      waterInfo,
      pasture.dataset_status,
      sim.dataset_version,
    ],
    headers,
    ...sim.rotation_schedule.map(s => [
      s.step,
      s.name,
      s.area_ha,
      s.usable_forage_kg,
      s.sustainable_days,
      s.exact_hours ?? Math.round((s.exact_days ?? s.sustainable_days) * 240) / 10,
      s.day_window,
      s.rest_days_after,
      'scheduled',
    ]),
    ...(sim.excluded_paddocks ?? []).map(ex => [
      'excluded',
      ex.name,
      ex.area_ha,
      ex.usable_forage_kg,
      0,
      ex.exact_hours,
      '0 full days (< 24h forage)',
      0,
      ex.reason,
    ]),
  ]

  downloadUtf8BomCsv(`agropulse-rotation-${pasture.pasture_id}.csv`, rows)
}
