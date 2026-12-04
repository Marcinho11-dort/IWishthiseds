import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { readSharedView } from './shareState'
import {
  api,
  type CompareResult,
  type EconomicsResult,
  type FieldMode,
  type FieldWaypointsResponse,
  type HealthInfo,
  type LivestockType,
  type PastureGeoResponse,
  type PasturesIndexResponse,
  type PastureSnapshot,
  type RoleMode,
  type ScienceProfile,
  type SimulationResult,
  type SoilWeatherResult,
} from './api'

export interface CameraTarget {
  center: [number, number]
  zoom: number
  pitch: number
  bearing: number
  seq: number
}

export type StoreSlotKey =
  | 'detail'
  | 'simulation'
  | 'economics'
  | 'waypoints'
  | 'science'
  | 'soil'
  | 'compare'
  | 'indexGeo'

export interface PreviousSimulationSnapshot {
  key: string
  pastureName: string
  monthLabel: string
  livestockLabel: string
  headCount: number
  value: SimulationResult
}

interface AppState {
  loading: boolean
  indexSyncing: boolean
  health: HealthInfo | null
  setHealth: (h: HealthInfo | null) => void
  index: PasturesIndexResponse | null
  geo: PastureGeoResponse | null
  selectedId: string
  selectPasture: (id: string, fly?: boolean) => void
  selectedDetail: PastureSnapshot | null
  monthIndex: number
  setMonthIndex: (m: number | ((prev: number) => number)) => void
  playingSeason: boolean
  setPlayingSeason: (b: boolean) => void
  role: RoleMode
  setRole: (r: RoleMode) => void
  livestockType: LivestockType
  setLivestockType: (lt: LivestockType) => void
  headCount: number
  setHeadCount: (n: number) => void
  hayPrice: number
  setHayPrice: (p: number) => void
  simulation: SimulationResult | null
  previousSimulation: PreviousSimulationSnapshot | null
  economics: EconomicsResult | null
  soilWeather: SoilWeatherResult | null
  soilLoading: boolean
  fieldWaypoints: FieldWaypointsResponse | null
  scienceProfile: ScienceProfile | null
  fieldMode: FieldMode
  setFieldMode: (m: FieldMode) => void
  terrain3d: boolean
  setTerrain3d: (b: boolean) => void
  compareTargetId: string
  setCompareTargetId: (id: string) => void
  compareResult: CompareResult | null
  cameraTarget: CameraTarget | null
  slotLoading: Record<StoreSlotKey, boolean>
  slotErrors: Record<StoreSlotKey, string | null>
  retrySlot: (slot?: StoreSlotKey) => void
  flyNational: () => void
  flyToPasture: (id: string) => void
  refreshAll: () => Promise<void>
}

const Ctx = createContext<AppState | null>(null)
// eslint-disable-next-line react-refresh/only-export-components
export const useApp = () => {
  const c = useContext(Ctx)
  if (!c) throw new Error('useApp outside AppProvider')
  return c
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [sharedView] = useState(() => readSharedView(window.location.search))
  const initialMonth = sharedView?.monthIndex ?? 4
  const [loading, setLoading] = useState(true)
  const [health, setHealth] = useState<HealthInfo | null>(null)
  const [index, setIndex] = useState<PasturesIndexResponse | null>(null)
  const [geo, setGeo] = useState<PastureGeoResponse | null>(null)
  const [selectedId, setSelectedId] = useState(sharedView?.pastureId ?? 'zaamin_alpine')
  const [selectedDetail, setSelectedDetail] = useState<PastureSnapshot | null>(null)
  const [monthIndex, setMonthIndex] = useState(initialMonth)
  const [playingSeason, setPlayingSeason] = useState(false)
  const [role, setRole] = useState<RoleMode>(sharedView?.role ?? 'pastoralist')
  const [livestockType, setLivestockType] = useState<LivestockType>(sharedView?.livestockType ?? 'sheep_goat')
  const [headCount, setHeadCount] = useState(sharedView?.headCount ?? 350)
  const [hayPrice, setHayPrice] = useState(145)
  const [simulation, setSimulation] = useState<SimulationResult | null>(null)
  const [economics, setEconomics] = useState<EconomicsResult | null>(null)
  const [soilWeather, setSoilWeather] = useState<SoilWeatherResult | null>(null)
  const [fieldWaypoints, setFieldWaypoints] = useState<FieldWaypointsResponse | null>(null)
  const [scienceProfile, setScienceProfile] = useState<ScienceProfile | null>(null)
  const [fieldMode, setFieldMode] = useState<FieldMode>('roam')
  const [terrain3d, setTerrain3d] = useState(true)
  const [compareTargetId, setCompareTargetIdState] = useState(sharedView?.compareTargetId ?? 'central_kyzylkum')
  const [compareResult, setCompareResult] = useState<CompareResult | null>(null)
  const [previousSimulation, setPreviousSimulation] = useState<PreviousSimulationSnapshot | null>(null)
  const [indexSyncing, setIndexSyncing] = useState(false)
  const [cameraTarget, setCameraTarget] = useState<CameraTarget | null>(null)
  const camSeq = useRef(0)
  const userSelectedPastureRef = useRef(false)
  const userSelectedCompareRef = useRef(false)
  const setCompareTargetId = useCallback((id: string) => {
    userSelectedCompareRef.current = true
    setCompareTargetIdState(id)
  }, [])

  const [slotLoading, setSlotLoading] = useState<Record<StoreSlotKey, boolean>>({
    detail: false,
    simulation: false,
    economics: false,
    waypoints: false,
    science: false,
    soil: false,
    compare: false,
    indexGeo: false,
  })
  const [slotErrors, setSlotErrors] = useState<Record<StoreSlotKey, string | null>>({
    detail: null,
    simulation: null,
    economics: null,
    waypoints: null,
    science: null,
    soil: null,
    compare: null,
    indexGeo: null,
  })
  const [retryCounters, setRetryCounters] = useState<Record<StoreSlotKey, number>>({
    detail: 0,
    simulation: 0,
    economics: 0,
    waypoints: 0,
    science: 0,
    soil: 0,
    compare: 0,
    indexGeo: 0,
  })

  const slotSeqRef = useRef<Record<StoreSlotKey, number>>({
    detail: 0,
    simulation: 0,
    economics: 0,
    waypoints: 0,
    science: 0,
    soil: 0,
    compare: 0,
    indexGeo: 0,
  })
  const slotKeysRef = useRef<Partial<Record<StoreSlotKey, string>>>({})
  const latestSimRef = useRef<SimulationResult | null>(null)

  useEffect(() => {
    latestSimRef.current = simulation
  }, [simulation])

  const retrySlot = useCallback((slot?: StoreSlotKey) => {
    setRetryCounters((prev) => {
      if (slot) return { ...prev, [slot]: prev[slot] + 1 }
      return {
        detail: prev.detail + 1,
        simulation: prev.simulation + 1,
        economics: prev.economics + 1,
        waypoints: prev.waypoints + 1,
        science: prev.science + 1,
        soil: prev.soil + 1,
        compare: prev.compare + 1,
        indexGeo: prev.indexGeo + 1,
      }
    })
  }, [])

  const runKeyedSlot = useCallback(
    <T,>(
      slot: StoreSlotKey,
      paramKey: string,
      signal: AbortSignal,
      fetcher: () => Promise<T>,
      onSuccess: (val: T) => void,
      onClear: () => void,
    ) => {
      slotSeqRef.current[slot] += 1
      const seq = slotSeqRef.current[slot]
      if (slotKeysRef.current[slot] !== paramKey) {
        onClear()
      }
      setSlotLoading((prev) => ({ ...prev, [slot]: true }))
      setSlotErrors((prev) => ({ ...prev, [slot]: null }))
      void fetcher()
        .then((res) => {
          if (signal.aborted || slotSeqRef.current[slot] !== seq) return
          slotKeysRef.current[slot] = paramKey
          onSuccess(res)
          setSlotLoading((prev) => ({ ...prev, [slot]: false }))
          setSlotErrors((prev) => ({ ...prev, [slot]: null }))
        })
        .catch((err) => {
          if (signal.aborted || (err instanceof Error && err.name === 'AbortError') || slotSeqRef.current[slot] !== seq) {
            return
          }
          delete slotKeysRef.current[slot]
          onClear()
          setSlotLoading((prev) => ({ ...prev, [slot]: false }))
          setSlotErrors((prev) => ({
            ...prev,
            [slot]: err instanceof Error ? err.message : String(err || 'Request failed'),
          }))
        })
    },
    [],
  )

  const soilLoading = slotLoading.soil || Boolean(index && selectedId && soilWeather?.pasture_id !== selectedId && !slotErrors.soil)

  const flyNational = useCallback(() => {
    const c = index?.country.center ?? [64.58, 41.38]
    camSeq.current += 1
    setCameraTarget({ center: c, zoom: 5.35, pitch: 28, bearing: 0, seq: camSeq.current })
  }, [index])

  const flyToPasture = useCallback((id: string) => {
    const found = index?.pastures.find(p => p.id === id)
    if (!found) return
    camSeq.current += 1
    setCameraTarget({ center: found.center, zoom: Math.max(10.8, found.zoom), pitch: 54, bearing: 18, seq: camSeq.current })
  }, [index])

  const selectPasture = useCallback((id: string, fly = true) => {
    userSelectedPastureRef.current = true
    setSelectedId(id)
    if (fly) flyToPasture(id)
  }, [flyToPasture])

  const refreshAll = useCallback(async () => {
    setLoading(true)
    try {
      const [hl, idx, g] = await Promise.all([api.health(), api.pastures(monthIndex), api.geo(monthIndex)])
      setHealth(hl)
      setIndex(idx)
      setGeo(g)
      const hasCurrent = idx.pastures.some(p => p.id === selectedId)
      const nextId = hasCurrent ? selectedId : (idx.pastures[0]?.id ?? '')
      if (nextId && nextId !== selectedId) setSelectedId(nextId)
      const other = idx.pastures.find(p => p.id !== nextId)
      if (other && (!idx.pastures.some(p => p.id === compareTargetId) || compareTargetId === nextId)) {
        setCompareTargetId(other.id)
      }
    } finally {
      setLoading(false)
    }
  }, [monthIndex, selectedId, compareTargetId])

  useEffect(() => {
    void (async () => {
      try {
        const [hl, idx, g] = await Promise.all([api.health(), api.pastures(initialMonth), api.geo(initialMonth)])
        setHealth(hl)
        setIndex(idx)
        setGeo(g)
        const selected = idx.pastures.find(p => p.id === sharedView?.pastureId)
          ?? idx.pastures.find(p => p.id === 'zaamin_alpine')
          ?? idx.pastures[0]
        if (selected && !userSelectedPastureRef.current) {
          setSelectedId(selected.id)
          if (!userSelectedCompareRef.current) {
            const compare = idx.pastures.find(p => p.id === sharedView?.compareTargetId && p.id !== selected.id)
              ?? idx.pastures.find(p => p.id !== selected.id)
            if (compare) setCompareTargetIdState(compare.id)
          }
        }
      } catch {
        // The startup screen offers a retry when the dataset cannot be loaded.
      } finally {
        setLoading(false)
      }
    })()
  }, [initialMonth, sharedView?.compareTargetId, sharedView?.pastureId])

  useEffect(() => {
    if (!playingSeason) return
    const t = window.setInterval(() => setMonthIndex(m => (m + 1) % 12), 1100)
    return () => window.clearInterval(t)
  }, [playingSeason])

  const datasetVersion = index?.version ?? ''
  const hasSelectedInIndex = Boolean(selectedId && index?.pastures.some(p => p.id === selectedId))
  const hasCompareInIndex = Boolean(compareTargetId && index?.pastures.some(p => p.id === compareTargetId))

  useEffect(() => {
    if (!index) return
    const ac = new AbortController()
    const key = `${datasetVersion}:m${monthIndex}`
    setIndexSyncing(true)
    slotSeqRef.current.indexGeo += 1
    const seq = slotSeqRef.current.indexGeo
    setSlotLoading((prev) => ({ ...prev, indexGeo: true }))
    setSlotErrors((prev) => ({ ...prev, indexGeo: null }))
    void Promise.all([api.pastures(monthIndex, ac.signal), api.geo(monthIndex, ac.signal)])
      .then(([idx, g]) => {
        if (ac.signal.aborted || slotSeqRef.current.indexGeo !== seq) return
        slotKeysRef.current.indexGeo = key
        setIndex(idx)
        setGeo(g)
        setIndexSyncing(false)
        setSlotLoading((prev) => ({ ...prev, indexGeo: false }))
      })
      .catch((err) => {
        if (ac.signal.aborted || (err instanceof Error && err.name === 'AbortError') || slotSeqRef.current.indexGeo !== seq) return
        setIndexSyncing(false)
        setSlotLoading((prev) => ({ ...prev, indexGeo: false }))
        setSlotErrors((prev) => ({ ...prev, indexGeo: err instanceof Error ? err.message : 'Index update failed' }))
      })
    return () => {
      ac.abort()
    }
  }, [monthIndex, retryCounters.indexGeo]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!hasSelectedInIndex) return
    const ac = new AbortController()
    const baseKey = `${datasetVersion}:${selectedId}:${monthIndex}`
    runKeyedSlot(
      'detail',
      baseKey,
      ac.signal,
      () => api.pasture(selectedId, monthIndex, ac.signal),
      (det) => setSelectedDetail(det),
      () => setSelectedDetail(null),
    )
    return () => {
      ac.abort()
    }
  }, [datasetVersion, hasSelectedInIndex, selectedId, monthIndex, retryCounters.detail, runKeyedSlot])

  useEffect(() => {
    if (!hasSelectedInIndex) return
    const ac = new AbortController()
    const simKey = `${datasetVersion}:${selectedId}:${monthIndex}:${livestockType}:${headCount}`
    const prev = latestSimRef.current
    if (prev && slotKeysRef.current.simulation && slotKeysRef.current.simulation !== simKey) {
      setPreviousSimulation({
        key: slotKeysRef.current.simulation,
        pastureName: prev.pasture_name,
        monthLabel: prev.month_label,
        livestockLabel: prev.livestock_label,
        headCount: prev.head_count,
        value: prev,
      })
    }
    runKeyedSlot(
      'simulation',
      simKey,
      ac.signal,
      () => api.simulate(selectedId, livestockType, headCount, monthIndex, ac.signal),
      (sim) => setSimulation(sim),
      () => setSimulation(null),
    )
    return () => {
      ac.abort()
    }
  }, [datasetVersion, hasSelectedInIndex, selectedId, monthIndex, livestockType, headCount, retryCounters.simulation, runKeyedSlot])

  useEffect(() => {
    if (!hasSelectedInIndex) return
    const ac = new AbortController()
    const econKey = `${datasetVersion}:${selectedId}:${monthIndex}:${livestockType}:${headCount}:${hayPrice}`
    runKeyedSlot(
      'economics',
      econKey,
      ac.signal,
      () => api.economics(selectedId, livestockType, headCount, monthIndex, hayPrice, ac.signal),
      (econ) => setEconomics(econ),
      () => setEconomics(null),
    )
    return () => {
      ac.abort()
    }
  }, [datasetVersion, hasSelectedInIndex, selectedId, monthIndex, livestockType, headCount, hayPrice, retryCounters.economics, runKeyedSlot])

  useEffect(() => {
    if (!hasSelectedInIndex) return
    const ac = new AbortController()
    const wpKey = `${datasetVersion}:${selectedId}:${monthIndex}`
    runKeyedSlot(
      'waypoints',
      wpKey,
      ac.signal,
      () => api.fieldWaypoints(selectedId, monthIndex, ac.signal),
      (fw) => setFieldWaypoints(fw),
      () => setFieldWaypoints(null),
    )
    return () => {
      ac.abort()
    }
  }, [datasetVersion, hasSelectedInIndex, selectedId, monthIndex, retryCounters.waypoints, runKeyedSlot])

  useEffect(() => {
    if (!hasSelectedInIndex) return
    const ac = new AbortController()
    const sciKey = `${datasetVersion}:${selectedId}:${monthIndex}`
    runKeyedSlot(
      'science',
      sciKey,
      ac.signal,
      () => api.scienceProfile(selectedId, monthIndex, ac.signal),
      (sp) => setScienceProfile(sp),
      () => setScienceProfile(null),
    )
    return () => {
      ac.abort()
    }
  }, [datasetVersion, hasSelectedInIndex, selectedId, monthIndex, retryCounters.science, runKeyedSlot])

  useEffect(() => {
    if (!hasSelectedInIndex) return
    const ac = new AbortController()
    const soilKey = `${datasetVersion}:${selectedId}`
    runKeyedSlot(
      'soil',
      soilKey,
      ac.signal,
      () => api.soilWeather(selectedId, ac.signal),
      (sw) => setSoilWeather(sw),
      () => setSoilWeather(null),
    )
    return () => {
      ac.abort()
    }
  }, [datasetVersion, hasSelectedInIndex, selectedId, retryCounters.soil, runKeyedSlot])

  useEffect(() => {
    if (!hasSelectedInIndex || !hasCompareInIndex) return
    const ac = new AbortController()
    const cmpKey = `${datasetVersion}:${selectedId}:${compareTargetId}:${monthIndex}`
    runKeyedSlot(
      'compare',
      cmpKey,
      ac.signal,
      () => api.compare(selectedId, compareTargetId, monthIndex, ac.signal),
      (r) => setCompareResult(r),
      () => setCompareResult(null),
    )
    return () => {
      ac.abort()
    }
  }, [datasetVersion, hasSelectedInIndex, hasCompareInIndex, selectedId, compareTargetId, monthIndex, retryCounters.compare, runKeyedSlot])

  const value = useMemo<AppState>(() => ({
    loading,
    indexSyncing,
    health,
    setHealth,
    index,
    geo,
    selectedId,
    selectPasture,
    selectedDetail,
    monthIndex,
    setMonthIndex,
    playingSeason,
    setPlayingSeason,
    role,
    setRole,
    livestockType,
    setLivestockType,
    headCount,
    setHeadCount,
    hayPrice,
    setHayPrice,
    simulation,
    previousSimulation,
    economics,
    soilWeather,
    soilLoading,
    fieldWaypoints,
    scienceProfile,
    fieldMode,
    setFieldMode,
    terrain3d,
    setTerrain3d,
    compareTargetId,
    setCompareTargetId,
    compareResult,
    cameraTarget,
    slotLoading,
    slotErrors,
    retrySlot,
    flyNational,
    flyToPasture,
    refreshAll,
  }), [
    loading, indexSyncing, health, index, geo, selectedId, selectPasture, selectedDetail, monthIndex, playingSeason,
    role, livestockType, headCount, hayPrice, simulation, previousSimulation, economics, soilWeather, soilLoading,
    fieldWaypoints, scienceProfile, fieldMode, terrain3d, compareTargetId, compareResult, cameraTarget,
    slotLoading, slotErrors, retrySlot, flyNational, flyToPasture, refreshAll,
  ])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
