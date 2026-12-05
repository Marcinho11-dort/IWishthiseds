export const API = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

export type RoleMode = 'pastoralist' | 'ministry'
export type LivestockType = 'sheep_goat' | 'cattle' | 'horse'
export type FieldMode = 'roam' | 'challenge'

export interface TtsEngineInfo {
  id: 'edge' | 'fish' | 'gemini' | string
  label: string
  model: string
  configured: boolean
  muxlisa_configured?: boolean
  muxlisa_status?: string
  default: boolean
  voices: Record<string, string>
}

export interface HealthInfo {
  ok: boolean
  app: string
  dataset_version: string
  dataset_status: string
  pasture_count: number
  llm: { provider: string; model: string; is_test_double: boolean; configured: boolean; key_slot: string }
  tts: { provider: string; voice: string }
  tts_engines?: TtsEngineInfo[]
  telegram_configured?: boolean
  telegram_bot?: string
  firms_configured?: boolean
  flood?: { available: boolean; challenge: string }
}

export interface FloodMetric {
  value: number | string
  unit: string
  notes: string
}

export interface FloodValidationPoint {
  point_id: string
  suggested_label: string
  model_output: string
  category: string
  lon: string
  lat: string
  stratum: string
  notes: string
}

export interface FloodPriorityLocation {
  location_id: string
  lat: number
  lon: number
  asset_type: string
  priority_rank: number
  priority_reason: string
  confidence: string
  notes: string
}

export interface FloodRoadClass {
  highway: string
  is_drivable: boolean
  exposed_km: number
}

export interface FloodSummary {
  ok: boolean
  available: boolean
  dataset: {
    challenge: string
    event: string
    breach_date: string
    pre_sar_date: string
    post_sar_date: string
    crs: string
    grid: { width: number; height: number; pixel_m: number }
  }
  metrics: Record<string, FloodMetric>
  validation: { points: FloodValidationPoint[]; counts: Record<string, number>; total: number }
  priority_count: number
  priority_locations?: FloodPriorityLocation[]
  roads_by_class: FloodRoadClass[]
  method: Record<string, string | number>
  limitations: string[]
  attribution: string[]
  outputs: string[]
}

export interface FloodBounds {
  bounds: [number, number, number, number]
  image_coordinates: [[number, number], [number, number], [number, number], [number, number]]
  crs: string
  source_crs: string
}


export interface EconomicsResult {
  ok: boolean
  pasture_id: string
  pasture_name: string
  month_label: string
  livestock_label: string
  head_count: number
  hay_price_usd_ton: number
  uzs_per_usd: number
  daily_feed_replacement_usd: number
  daily_feed_replacement_uzs: number
  monthly_hay_saved_usd: number
  monthly_hay_saved_uzs: number
  total_usable_forage_value_usd: number
  rotational_regrowth_dividend_usd: number
  avoidable_degradation_risk_usd: number
  sustainable_days: number
  risk_level: string
}

export interface FieldWaypoint {
  id: string
  index: number
  title: string
  role: string
  coordinates: [number, number]
  elevation_m: number
  ndvi: number
  note: string
  bearing_deg: number
  next_id: string
  next_title: string
  next_distance_m: number
  prev_id: string
  prev_title: string
}

export interface FieldWaypointsResponse {
  ok: boolean
  pasture_id: string
  pasture_name: string
  province: string
  month_label: string
  imagery_source: string
  waypoints: FieldWaypoint[]
}

export interface RegionPhoto {
  title: string
  url: string
  source_url?: string
}

export interface LivestockProfile {
  id: LivestockType
  label: string
  daily_dm_kg_per_head: number
  ae_equivalent: number
  water_l_per_day: number
  notes: string
}

export interface PastureSummary {
  id: string
  name: string
  province: string
  biome: string
  center: [number, number]
  zoom: number
  elevation_m: number
  area_ha: number
  panorama?: string
  panorama_yaw?: number
  ndvi: number
  condition: string
  mean_biomass_kg_ha: number
  usable_forage_kg: number
  degradation_pressure: number
  nearest_water_km: number | null
}

export interface WaterPoint {
  id: string
  pasture_id: string
  name: string
  kind: string
  status: string
  coordinates: [number, number]
  distance_km?: number
}

export interface PaddockInfo {
  id: string
  code: string
  name: string
  area_ha: number
  center: [number, number]
  ndvi: number
  biomass_kg_ha: number
  usable_forage_kg: number
  rest_recommended_days: number
  condition_tag: string
}

export interface PastureSnapshot {
  ok: boolean
  pasture_id: string
  name: string
  province: string
  biome: string
  center: [number, number]
  zoom: number
  elevation_m: number
  slope_deg: number
  soil_type: string
  dominant_flora: string
  primary_livestock: string
  area_ha: number
  panorama?: string
  panorama_yaw?: number
  month_index: number
  month_label: string
  ndvi: number
  condition: string
  mean_biomass_kg_ha: number
  usable_forage_kg: number
  degradation_pressure: number
  ndvi_by_month: number[]
  rotation_order: string[]
  rotation_route: [number, number][]
  nearest_water: WaterPoint | null
  waters: WaterPoint[]
  paddocks: PaddockInfo[]
  dataset_status: 'demo' | 'real'
  dataset_version: string
}

export interface PasturesIndexResponse {
  ok: boolean
  version: string
  status: 'demo' | 'real'
  title: string
  disclosure: string
  country: {
    name: string
    center: [number, number]
    bbox: [number, number, number, number]
    zoom: number
    border_ring: [number, number][]
    border_rings?: [number, number][][]
  }
  months: string[]
  month_index: number
  month_label: string
  livestock_profiles: Record<LivestockType, LivestockProfile>
  method: {
    proper_use_factor: number
    carrying_capacity_formula: string
    version: string
  }
  sources: { id: string; title: string; publisher: string; kind: string; url: string | null; notes: string }[]
  pastures: PastureSummary[]
}

export interface RotationStep {
  step: number
  paddock_id: string
  code: string
  name: string
  area_ha: number
  usable_forage_kg: number
  sustainable_days: number
  day_window: string
  move_by_day: number
  rest_days_after: number
}

export interface SimulationResult {
  ok: boolean
  result_id: string
  pasture_id: string
  pasture_name: string
  province: string
  month_label: string
  month_index: number
  livestock_type: string
  livestock_label: string
  head_count: number
  animal_units_ae: number
  daily_forage_demand_kg: number
  daily_water_demand_liters: number
  usable_forage_kg: number
  total_sustainable_days: number
  total_usable_exact_days?: number
  total_usable_exact_hours?: number
  baseline_sustainable_days?: number
  climate_stress_factor?: number
  rain_delta_pct?: number
  temp_delta_c?: number
  first_paddock_move_days: number
  max_recommended_heads_30d: number
  stocking_load_ratio: number
  risk_level: 'optimal' | 'caution' | 'overgrazing_alert'
  recommendation: string
  rotation_schedule: RotationStep[]
  nearest_water: WaterPoint | null
  proper_use_factor: number
  dataset_status: string
  dataset_version: string
}

export interface SoilWeatherDay {
  date: string
  et0_mm: number | null
  precip_mm: number | null
  temp_max_c: number | null
}

export interface SoilWeatherResult {
  ok: boolean
  live: boolean
  source?: string
  pasture_id: string
  pasture_name: string
  soil_moisture_0_7cm_m3?: number | null
  soil_moisture_7_28cm_m3?: number | null
  mean_et0_mm_day?: number
  forecast_precip_5d_mm?: number
  drought_status: string
  series: SoilWeatherDay[]
  error?: string
  cached?: boolean
}

export interface CompareResult {
  ok: boolean
  month_label: string
  month_index: number
  a: PastureSnapshot
  b: PastureSnapshot
  ndvi_diff: number
  forage_diff_kg: number
  healthier_pasture: string
  summary: string
}

export interface ScienceProfile {
  ok: boolean
  pasture_id: string
  pasture_name: string
  province: string
  month_label: string
  soil_horizon: {
    soil_type: string
    soil_moisture_0_7cm_m3: number
    soil_moisture_7_28cm_m3: number
    wilting_point_m3: number
    field_capacity_m3: number
    available_water_pct: number
    organic_carbon_pct: number
    bulk_density_g_cm3: number
    erosion_tonnes_ha_yr: number
    water_balance_mm_day: number
  }
  monthly_biomass: { month: string; ndvi: number; biomass_kg_ha: number }[]
  grazing_regimes: {
    id: string
    label: string
    stress: number
    residual_canopy_pct: number
    root_depth_cm: number
    erosion_mult: number
    recovery_months: number
    verdict: string
  }[]
  dominant_flora: string
  dataset_status: string
}

export interface NasaPowerSummary {
  live: boolean
  source: string
  solar_kwh_m2_day: number
  root_zone_wetness_0_1: number
  annual_precip_mm: number
  mean_temp_c: number
  wind_2m_ms: number
}

export interface CarbonResult {
  ok: boolean
  methodology: string
  pasture_id: string
  pasture_name: string
  province: string
  area_ha: number
  years: number
  management: string
  management_label: string
  carbon_price_usd: number
  gross_rate_tco2e_ha_yr: number
  net_vcu_rate_tco2e_ha_yr: number
  buffer_pool_pct: number
  total_vcu_tco2e: number
  gross_revenue_usd: number
  mrv_verification_cost_usd: number
  net_revenue_usd: number
  annual_avg_net_usd: number
  herder_cooperative_share_usd: number
  water_well_reinvestment_usd: number
  cars_off_road_equiv: number
  trajectory: {
    year: number
    annual_vcu_tco2e: number
    cumulative_vcu_tco2e: number
    cumulative_net_usd: number
    soc_pct: number
  }[]
}

export interface InsuranceResult {
  ok: boolean
  model: string
  pasture_id: string
  pasture_name: string
  province: string
  month_label: string
  livestock_type: string
  head_count: number
  insured_value_per_head_usd: number
  sum_insured_usd: number
  annual_premium_usd: number
  ministry_subsidy_usd: number
  herder_net_premium_usd: number
  strike_drop_pct: number
  simulated_drought_shock_pct: number
  effective_forage_drop_pct: number
  trigger_status: 'PAYOUT_TRIGGERED' | 'MONITORING_SAFE'
  payout_ratio_pct: number
  automatic_payout_usd: number
  emergency_hay_tonnes: number
  estimated_heads_rescued: number
  nasa_power: NasaPowerSummary
  verdict: string
}

export interface RationResult {
  ok: boolean
  pasture_id: string
  pasture_name: string
  month_label: string
  herd: { ewes: number; lambs: number; cattle: number }
  pasture_quality: {
    crude_protein_pct: number
    metabolizable_energy_mj_kg: number
    pasture_fill_pct: number
    protein_coverage_pct: number
    energy_coverage_pct: number
  }
  supplements: { name: string; daily_kg: number; unit_usd_kg: number; daily_usd: number; role: string }[]
  daily_cost_usd: number
  monthly_cost_usd: number
  daily_cost_uzs: number
  methane: { baseline_tco2e_yr: number; intensity_reduction_pct: number; saved_tco2e_yr: number }
  advisory: string
}

export interface DustRestorationResult {
  ok: boolean
  pasture_id: string
  pasture_name: string
  province: string
  degraded_ha: number
  dust_radar: {
    live: boolean
    source: string
    current_dust_ug_m3: number
    current_pm10_ug_m3: number
    current_pm2_5_ug_m3: number
    peak_72h_dust_ug_m3: number
    risk_level: 'SEVERE_SALT_DUST_STORM' | 'ELEVATED_DUST_PLUME' | 'LOW_CLEAR_AIR'
    series_72h: { time: string; date: string; dust_ug_m3: number; pm10_ug_m3: number }[]
  }
  nasa_power: NasaPowerSummary
  restoration: {
    zone_type: string
    windbreak_strip_spacing_m: number
    wind_erosion_reduction_pct: number
    est_cost_usd: number
    seed_mix: { species: string; local_name: string; kg_per_ha: number; total_kg: number; role: string }[]
    recovery_curve: { year: number; biomass_gain_pct: number; sand_capture_pct: number; stage: string }[]
  }
}

export interface TelegramStatusResult {
  ok: boolean
  configured: boolean
  bot_username: string
  bot_url?: string
  subscribers: { chat_id: string; name: string; username: string }[]
  error?: string
}

export interface TelegramSendResult {
  ok: boolean
  chat_id?: string
  message_id?: number
  voice_sent?: boolean
  bot_username?: string
  error?: string
}

export interface ThiGddResult {
  ok: boolean
  live: boolean
  pasture_id: string
  pasture_name: string
  province: string
  current_thi: number
  peak_24h_thi: number
  stress_level: 'EMERGENCY_HEAT_ALERT' | 'HIGH_CATTLE_STRESS' | 'MILD_MIDDAY_LOAD' | 'THERMAL_COMFORT'
  recommended_grazing_window: string
  daily_grass_growth_kg_ha_day: number
  weekly_forage_gain_kg_ha: number
  hourly_thi: { hour: string; temp_c: number; rh_pct: number; wind_kmh: number; thi: number }[]
  daily_gdd: { date: string; gdd: number; cum_gdd: number; growth_kg_ha_day: number; precip_mm: number; tmax_c: number }[]
  virtual_fence_savings_usd_km: number
}

export interface WildfireRadarResult {
  ok: boolean
  live: boolean
  firms_live: boolean
  firms_configured: boolean
  firms_national_count?: number
  pasture_id: string
  pasture_name: string
  province: string
  current_fwi: number
  peak_72h_fwi: number
  risk_tier: 'EXTREME_STEPPE_FIRE' | 'HIGH_IGNITION_RISK' | 'MODERATE_DRY_FUEL' | 'LOW_GREEN_CANOPY'
  dry_fuel_kg_ha: number
  dry_cure_pct: number
  peak_wind_kmh: number
  wind_from_deg: number
  spread_toward_deg: number
  recommended_action: string
  firms_hotspots: { lat: number; lon: number; frp_mw: number; date: string; confidence?: string; distance_km: number }[]
  series_72h: { time: string; temp_c: number; rh_pct: number; wind_kmh: number; wind_dir_deg: number; fwi: number }[]
}

export interface FirmsUzbekistanResult {
  ok: boolean
  firms_configured: boolean
  firms_live: boolean
  sensor: string
  window_days: number
  bbox: [number, number, number, number]
  count: number
  hotspots: { lat: number; lon: number; frp_mw: number; date: string; time_utc: string; confidence: string; daynight: string }[]
  geojson: GeoJSON.FeatureCollection
}

export interface UssdSmsResult {
  ok: boolean
  mode: 'ussd' | 'sms'
  pasture_id?: string
  reply: string
  chars: number
  risk_level?: string
}

export interface FirmsThreat {
  pasture_id: string
  pasture_name: string
  province: string
  severity: 'critical' | 'warning' | 'watch'
  nearby_count: number
  nearest_distance_km: number
  nearest_lat: number
  nearest_lon: number
  nearest_date: string
  max_frp_mw: number
  maps_url: string
}

export interface FirmsDispatchLogEntry {
  timestamp: string
  lang: string
  radius_km: number
  min_frp_mw: number
  threat_count: number
  sent_count: number
  failed_count: number
  top_zone: string
}

export interface FirmsThreatsResult {
  ok: boolean
  firms_live: boolean
  firms_configured: boolean
  sensor: string
  national_hotspots: number
  radius_km: number
  min_frp_mw: number
  threat_count: number
  critical_count: number
  threats: FirmsThreat[]
  dispatch_log: FirmsDispatchLogEntry[]
}

export interface FirmsDispatchResult {
  ok: boolean
  sent_count: number
  failed_count: number
  threat_count: number
  preview_text?: string
  log_entry?: FirmsDispatchLogEntry
  dispatch_log?: FirmsDispatchLogEntry[]
  error?: string
}

export interface SentinelObservation {
  ok: boolean
  live: boolean
  source: string
  copernicus_configured: boolean
  pasture_id: string
  pasture_name: string
  province: string
  scene_id: string
  platform: string
  grid_code: string
  acquired_at: string
  acquired_date: string
  cloud_cover_pct: number
  vegetation_pct: number
  bare_soil_pct: number
  snow_ice_pct: number
  water_pct: number
  surface_status: 'snow_covered' | 'lush_canopy' | 'moderate_steppe' | 'arid_dormant'
  thumbnail_url: string
  baseline_ndvi: number
  live_ndvi: number
  ndvi_delta: number
}

export interface SentinelSummaryResult {
  ok: boolean
  copernicus_configured: boolean
  total_zones: number
  live_synced: number
  avg_cloud_pct: number
  latest_pass: string
  zones: SentinelObservation[]
}

export interface DataProvenance {
  source_kind: string
  from_user: string[]
  computed: string[]
  synthesized: string[]
  missing: string[]
  paddocks_are_schematic?: boolean
  ndvi_curve_is_synthesized?: boolean
  geometry_is_schematic?: boolean
  water_is_missing?: boolean
}

export interface WaterPoint {
  seasonality?: string
  observed_date?: string | null
  source_type?: string
  usable_for_drinking?: boolean
  is_dry?: boolean
  distance_origin?: string
  origin_coordinates?: [number, number]
  measurement_method?: string
}

export interface PaddockInfo {
  is_schematic?: boolean
}

export interface PastureSummary {
  panorama_is_representative?: boolean
  water_availability_status?: 'available' | 'seasonal_only' | 'only_dry_sources' | 'no_data'
  provenance?: DataProvenance
}

export interface PastureSnapshot {
  panorama_is_representative?: boolean
  nearest_dry_water?: (WaterPoint & { id: string; name: string; status: string; distance_km: number; kind?: string }) | null
  water_availability_status?: 'available' | 'seasonal_only' | 'only_dry_sources' | 'no_data'
  provenance?: DataProvenance
}

export interface ExcludedPaddockStep {
  paddock_id: string
  code: string
  name: string
  area_ha: number
  usable_forage_kg: number
  sustainable_days: 0
  exact_days: number
  exact_hours: number
  paddock_load_pct: number
  reason: string
}

export interface RotationStep {
  exact_days?: number
  exact_hours?: number
}

export interface SimulationResult {
  total_usable_exact_days?: number
  total_usable_exact_hours?: number
  excluded_paddocks?: ExcludedPaddockStep[]
  nearest_dry_water?: PastureSnapshot['nearest_dry_water']
  water_availability_status?: PastureSnapshot['water_availability_status']
  provenance?: DataProvenance
}

export interface EconomicsResult {
  exact_days?: number
  sustainable_hours?: number
}

export interface CapabilityHealth {
  provider: string
  model: string
  configured: boolean
  reachable?: boolean | null
  last_verified_at?: string | null
  last_ok_at?: string | null
  last_error_code?: string | null
  last_error?: string | null
  latency_ms?: number | null
}

export interface HealthInfo {
  capabilities?: {
    chat?: CapabilityHealth
    stt?: CapabilityHealth
    tts?: CapabilityHealth
    telegram?: CapabilityHealth
  }
  telegram?: { configured: boolean; bot: string }
  firms?: { configured: boolean }
  copernicus?: { configured: boolean }
}

export interface IngestPreviewPasture {
  id: string
  name: string
  province: string
  center: [number, number]
  area_ha: number
  ndvi_peak: number
  peak_biomass_kg_ha: number
  paddock_count: number
  water_count: number
  provenance?: DataProvenance
}

export interface IngestPreviewResult {
  ok: boolean
  valid: boolean
  filename: string
  title?: string
  source_kind: string
  pasture_count: number
  errors: string[]
  warnings: string[]
  provenance_summary?: DataProvenance & {
    synthesized_12m_ndvi_count?: number
    schematic_paddock_count?: number
    schematic_geometry_count?: number
    missing_water_count?: number
  }
  preview_pastures: IngestPreviewPasture[]
}

export interface AdminAuthStatus {
  ok: boolean
  token_required: boolean
  loopback_only: boolean
  authorized: boolean
  client_host: string
}

export interface PastureGeoResponse {
  dataset_version: string
  month_index: number
  month_label: string
  country_border: GeoJSON.FeatureCollection
  pastures: GeoJSON.FeatureCollection
  paddocks: GeoJSON.FeatureCollection
  rotation_routes: GeoJSON.FeatureCollection
  waters: GeoJSON.FeatureCollection
}

const ADMIN_TOKEN_KEY = 'agropulse_owner_token'

export function getAdminToken(): string {
  try {
    return sessionStorage.getItem(ADMIN_TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

export function setAdminToken(token: string) {
  try {
    if (token.trim()) sessionStorage.setItem(ADMIN_TOKEN_KEY, token.trim())
    else sessionStorage.removeItem(ADMIN_TOKEN_KEY)
  } catch {
    // ignore
  }
}

async function jsonReq<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers || undefined)
  const tok = getAdminToken()
  if (tok && !headers.has('X-Admin-Token')) {
    headers.set('X-Admin-Token', tok)
  }
  const r = await fetch(API + url, { ...init, headers })
  if (!r.ok) {
    const txt = await r.text().catch(() => r.statusText)
    let msg = txt || `HTTP ${r.status}`
    try {
      const parsed = JSON.parse(txt)
      const detail = parsed?.detail ?? parsed
      if (typeof detail === 'string') msg = detail
      else if (detail?.message) msg = String(detail.message)
    } catch {
      // keep raw text
    }
    throw new Error(msg)
  }
  return r.json() as Promise<T>
}

export const api = {
  health: () => jsonReq<HealthInfo>('/api/health'),
  floodSummary: () => jsonReq<FloodSummary>('/api/flood/summary'),
  floodBounds: () => jsonReq<FloodBounds>('/api/flood/bounds'),
  floodLayer: (name: 'aoi' | 'flood_extent' | 'exposed_roads' | 'priority_locations' | 'validation_points') =>
    jsonReq<GeoJSON.FeatureCollection>(`/api/flood/layer/${name}`),
  floodRasterUrl: (name: 'pre_vv.png' | 'post_vv.png' | 'diff_vv.png' | 'flood_mask.png' | 'exposed_cropland.png') =>
    `${API}/api/flood/raster/${name}`,
  verifyAiHealth: (probe = true) =>
    jsonReq<HealthInfo>(`/api/health/verify-ai?probe=${probe ? 'true' : 'false'}`, { method: 'POST' }),
  adminAuthStatus: () => jsonReq<AdminAuthStatus>('/api/admin/auth-status'),
  verifyAdminToken: (token: string) =>
    jsonReq<{ ok: boolean; token_required: boolean; authorized: boolean }>('/api/admin/verify-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token },
      body: JSON.stringify({ token }),
    }),
  pastures: (month?: number, signal?: AbortSignal) =>
    jsonReq<PasturesIndexResponse>(`/api/pastures${month !== undefined ? `?month=${month}` : ''}`, { signal }),
  geo: (month?: number, signal?: AbortSignal) =>
    jsonReq<PastureGeoResponse>(`/api/pastures/geo${month !== undefined ? `?month=${month}` : ''}`, { signal }),
  pasture: (id: string, month?: number, signal?: AbortSignal) =>
    jsonReq<PastureSnapshot>(`/api/pastures/${encodeURIComponent(id)}${month !== undefined ? `?month=${month}` : ''}`, { signal }),
  soilWeather: (id: string, signal?: AbortSignal) =>
    jsonReq<SoilWeatherResult>(`/api/pastures/${encodeURIComponent(id)}/soil-weather`, { signal }),
  fieldWaypoints: (id: string, month?: number, signal?: AbortSignal) =>
    jsonReq<FieldWaypointsResponse>(`/api/pastures/${encodeURIComponent(id)}/field-waypoints${month !== undefined ? `?month=${month}` : ''}`, { signal }),
  scienceProfile: (id: string, month?: number, signal?: AbortSignal) =>
    jsonReq<ScienceProfile>(`/api/pastures/${encodeURIComponent(id)}/science-profile${month !== undefined ? `?month=${month}` : ''}`, { signal }),
  regionPhotos: (id: string) =>
    jsonReq<{ ok: boolean; pasture_id: string; photos: RegionPhoto[] }>(`/api/pastures/${encodeURIComponent(id)}/photos`),
  simulate: (
    pasture_id: string,
    livestock_type: LivestockType,
    head_count: number,
    month_index: number,
    signal?: AbortSignal,
    rain_delta_pct = 0,
    temp_delta_c = 0,
  ) =>
    jsonReq<SimulationResult>('/api/pastures/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pasture_id, livestock_type, head_count, month_index, rain_delta_pct, temp_delta_c }),
      signal,
    }),
  migrationRoutes: (pasture_id: string, month: number, livestock_type: LivestockType, head_count: number, limit = 3) =>
    jsonReq<MigrationResponse>(
      `/api/pastures/${encodeURIComponent(pasture_id)}/migration?month=${month}&livestock_type=${livestock_type}&head_count=${head_count}&limit=${limit}`,
    ),
  listVisits: (pasture_id?: string, version?: string, limit = 120) => {
    const qs = new URLSearchParams()
    if (pasture_id) qs.set('pasture_id', pasture_id)
    if (version) qs.set('version', version)
    qs.set('limit', String(limit))
    return jsonReq<{ ok: boolean; visits: FieldVisitRecord[]; stats: { total: number; by_source: Record<string, number> } }>(
      `/api/visits?${qs.toString()}`,
    )
  },
  createVisit: (payload: {
    id?: string
    dataset_version?: string
    pasture_id: string
    visit_date: string
    grass_height_cm?: number | null
    water_status: 'unknown' | 'available' | 'dry'
    note: string
    lat?: number | null
    lon?: number | null
    photo_b64?: string
    source?: string
    author?: string
  }) =>
    jsonReq<{ ok: boolean; visit: FieldVisitRecord }>('/api/visits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  deleteVisit: (id: string) => jsonReq<{ ok: boolean; deleted_id: string }>(`/api/visits/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  economics: (
    pasture_id: string,
    livestock_type: LivestockType,
    head_count: number,
    month_index: number,
    hay_price_usd_ton = 145,
    signal?: AbortSignal,
  ) =>
    jsonReq<EconomicsResult>('/api/pastures/economics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pasture_id, livestock_type, head_count, month_index, hay_price_usd_ton }),
      signal,
    }),
  compare: (a: string, b: string, month?: number, signal?: AbortSignal) =>
    jsonReq<CompareResult>(`/api/pastures/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}${month !== undefined ? `&month=${month}` : ''}`, { signal }),
  previewDataset: (filename: string, content: string, title?: string) =>
    jsonReq<IngestPreviewResult>('/api/ingest/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, content, title }),
    }),
  previewDatasetFile: (file: File, title?: string) => {
    const fd = new FormData()
    fd.append('file', file)
    if (title) fd.append('title', title)
    return jsonReq<IngestPreviewResult>('/api/ingest/preview-file', { method: 'POST', body: fd })
  },
  uploadDataset: (filename: string, content: string, title?: string) =>
    jsonReq<{ ok: boolean; version: string; status: string; title: string; pasture_count: number; disclosure?: string; provenance?: DataProvenance }>('/api/ingest/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, content, title }),
    }),
  uploadDatasetFile: (file: File, title?: string) => {
    const fd = new FormData()
    fd.append('file', file)
    if (title) fd.append('title', title)
    return jsonReq<{ ok: boolean; version: string; status: string; title: string; pasture_count: number; disclosure?: string; provenance?: DataProvenance }>('/api/ingest/file', {
      method: 'POST',
      body: fd,
    })
  },
  resetDataset: () =>
    jsonReq<{ ok: boolean; version: string }>('/api/ingest/reset', { method: 'POST' }),
  carbonCredits: (pasture_id: string, area_ha: number, years: number, carbon_price_usd: number, management: string) =>
    jsonReq<CarbonResult>('/api/innovation/carbon', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pasture_id, area_ha, years, carbon_price_usd, management }),
    }),
  droughtInsurance: (
    pasture_id: string,
    livestock_type: LivestockType,
    head_count: number,
    month_index: number,
    strike_drop_pct: number,
    simulated_drought_shock_pct: number,
  ) =>
    jsonReq<InsuranceResult>('/api/innovation/insurance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pasture_id,
        livestock_type,
        head_count,
        month_index,
        strike_drop_pct,
        simulated_drought_shock_pct,
      }),
    }),
  herdRation: (pasture_id: string, ewes: number, lambs: number, cattle: number, month_index: number) =>
    jsonReq<RationResult>('/api/innovation/ration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pasture_id, ewes, lambs, cattle, month_index }),
    }),
  dustRestoration: (pasture_id: string, degraded_ha: number) =>
    jsonReq<DustRestorationResult>(`/api/innovation/dust-restoration/${encodeURIComponent(pasture_id)}?degraded_ha=${degraded_ha}`),
  thiGdd: (pasture_id: string) =>
    jsonReq<ThiGddResult>(`/api/innovation/thi-gdd/${encodeURIComponent(pasture_id)}`),
  wildfire: (pasture_id: string) =>
    jsonReq<WildfireRadarResult>(`/api/innovation/wildfire/${encodeURIComponent(pasture_id)}`),
  firmsUzbekistan: () =>
    jsonReq<FirmsUzbekistanResult>('/api/innovation/firms-uzbekistan'),
  ussdSms: (text: string, pasture_id: string) =>
    jsonReq<UssdSmsResult>('/api/innovation/ussd-sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, pasture_id }),
    }),
  telegramStatus: () => jsonReq<TelegramStatusResult>('/api/alerts/telegram/status'),
  telegramSend: (chat_id: string, pasture_id: string, message: string, include_voice: boolean) =>
    jsonReq<TelegramSendResult>('/api/alerts/telegram/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id, pasture_id, message, include_voice }),
    }),
  firmsThreats: (radius_km = 45, min_frp_mw = 5) =>
    jsonReq<FirmsThreatsResult>(`/api/innovation/firms-threats?radius_km=${radius_km}&min_frp_mw=${min_frp_mw}`),
  firmsAlertDispatch: (payload: { radius_km?: number; min_frp_mw?: number; lang?: string; chat_id?: string; pasture_id?: string }) =>
    jsonReq<FirmsDispatchResult>('/api/innovation/firms-alert-dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  sentinelSummary: () => jsonReq<SentinelSummaryResult>('/api/sentinel/summary'),
  sentinelPasture: (pasture_id: string, force = false) =>
    jsonReq<SentinelObservation>(`/api/sentinel/pasture/${encodeURIComponent(pasture_id)}${force ? '?force=true' : ''}`),
  sentinelSyncAll: (force = false) =>
    jsonReq<SentinelSummaryResult>(`/api/sentinel/sync-all${force ? '?force=true' : ''}`, { method: 'POST' }),
  ttsEngines: () => jsonReq<{ ok: boolean; default_provider: string; engines: TtsEngineInfo[] }>('/api/tts/engines'),
  cbuFx: (force = false) => jsonReq<CbuFxResult>(`/api/fx/cbu${force ? '?force=true' : ''}`),
  soilgrids: (pasture_id: string, force = false) =>
    jsonReq<SoilGridsResult>(`/api/pastures/${encodeURIComponent(pasture_id)}/soilgrids${force ? '?force=true' : ''}`),
  riverDischarge: (pasture_id: string, force = false) =>
    jsonReq<RiverDischargeResult>(`/api/pastures/${encodeURIComponent(pasture_id)}/river-discharge${force ? '?force=true' : ''}`),
  gbifFlora: (pasture_id: string, force = false) =>
    jsonReq<GbifFloraResult>(`/api/pastures/${encodeURIComponent(pasture_id)}/flora${force ? '?force=true' : ''}`),
  freeApisCatalog: () => jsonReq<FreeApisCatalogResult>('/api/admin/free-apis'),
  testCopernicusOAuth: () =>
    jsonReq<CopernicusTestResult>('/api/admin/free-apis/test-copernicus', { method: 'POST' }),
}

export interface CbuFxResult {
  ok: boolean
  live: boolean
  cached: boolean
  source: string
  rate_date: string
  usd_uzs: number
  eur_uzs: number
  rub_uzs: number
  fetched_at: string
}

export interface SoilGridsResult {
  ok: boolean
  live: boolean
  cached: boolean
  source: string
  pasture_id: string
  pasture_name: string
  depth_cm: string
  soil_ph: number
  alkalinity_status: string
  soc_g_kg: number
  topsoil_carbon_t_ha: number
  nitrogen_g_kg: number
  clay_pct: number
  sand_pct: number
  silt_pct: number
  texture_class: string
}

export interface RiverDischargeResult {
  ok: boolean
  live: boolean
  cached: boolean
  source: string
  pasture_id: string
  pasture_name: string
  current_m3s: number
  mean_m3s: number
  peak_10d_m3s: number
  anomaly_pct: number
  status: string
  daily_series: Array<{ date: string; discharge_m3s: number; mean_m3s: number; max_m3s: number }>
}

export interface GbifSpeciesItem {
  scientific_name: string
  family: string
  year?: number | null
  lat?: number | null
  lon?: number | null
  occurrences: number
  toxic_watch: boolean
  toxic_note: string
}

export interface GbifFloraResult {
  ok: boolean
  live: boolean
  cached: boolean
  source: string
  pasture_id: string
  pasture_name: string
  total_gbif_records: number
  species_count: number
  species: GbifSpeciesItem[]
  toxic_watch_alerts: string[]
}

export interface FreeApiZeroKeyItem {
  id: string
  name: string
  cost: string
  limit: string
  active: boolean
  used_in: string
}

export interface FreeApiKeyItem {
  id: string
  name: string
  cost: string
  quota: string
  env_keys: string[]
  configured: boolean
  signup_url: string
}

export interface FreeApisCatalogResult {
  ok: boolean
  paid_apis_count: number
  zero_key_count: number
  free_key_count: number
  free_key_configured_count: number
  zero_key_apis: FreeApiZeroKeyItem[]
  free_key_apis: FreeApiKeyItem[]
}

export interface CopernicusTestResult {
  ok: boolean
  configured: boolean
  token_ok?: boolean
  sample_indices?: { ndvi: number; ndwi?: number; ndmi?: number } | null
  message: string
}

export interface MigrationCandidate {
  rank: number
  pasture_id: string
  pasture_name: string
  province: string
  center: [number, number]
  distance_km: number
  travel_days: number
  dest_ndvi: number
  dest_elevation_m: number
  dest_usable_forage_kg: number
  dest_sustainable_days: number
  gain_days: number
  has_potable_water: boolean
  water_name: string
  water_distance_km: number | null
  water_status: string
  water_stops: { name: string; coordinates: [number, number]; status: string }[]
  corridor_coords: [number, number][]
}

export interface MigrationResponse {
  ok: boolean
  origin: {
    pasture_id: string
    pasture_name: string
    province: string
    center: [number, number]
    ndvi: number
    elevation_m: number
    sustainable_days: number
    water_availability_status: string
  }
  month_index: number
  month_label: string
  livestock_type: string
  head_count: number
  routes: MigrationCandidate[]
  dataset_version: string
}

export interface FieldVisitRecord {
  id: string
  dataset_version: string
  pasture_id: string
  pasture_name: string
  visit_date: string
  grass_height_cm: number | null
  water_status: 'unknown' | 'available' | 'dry'
  note: string
  lat: number | null
  lon: number | null
  photo_b64: string
  source: string
  author: string
  created_at: string
}
