import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { monthLabel, translate, type Lang } from './i18n'
import { readSharedView } from './shareState'

export type TtsEngine = 'edge' | 'cheerful' | 'gemini'

export function defaultTtsEngineForLang(lang: Lang): TtsEngine {
  if (lang === 'uz') return 'gemini'
  if (lang === 'ru') return 'cheerful'
  return 'edge'
}

export interface UserPrefs {
  lang: Lang
  ttsEngine: TtsEngine
  sfxEnabled: boolean
  bgmEnabled: boolean
  currency: 'USD' | 'UZS'
  uzsPerUsd: number
  hayPriceUsdTon: number
  meatPriceUzsKg: number
  autoSpeak: boolean
  aiStyle: 'concise' | 'detailed'
  default3dDem: boolean
  defaultAutoPan: boolean
  reduceMotion: boolean
  nuraLowPower: boolean
}

const STORAGE_KEY = 'agropulse_prefs_v8'

const DEFAULT_PREFS: UserPrefs = {
  lang: 'en',
  ttsEngine: 'edge',
  sfxEnabled: true,
  bgmEnabled: true,
  currency: 'USD',
  uzsPerUsd: 12850,
  hayPriceUsdTon: 145,
  meatPriceUzsKg: 94000,
  autoSpeak: false,
  aiStyle: 'concise',
  default3dDem: true,
  defaultAutoPan: false,
  reduceMotion: false,
  nuraLowPower: false,
}

function loadPrefs(): UserPrefs {
  try {
    const sharedLang = typeof window !== 'undefined' ? readSharedView(window.location.search)?.lang : undefined
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return sharedLang ? { ...DEFAULT_PREFS, lang: sharedLang, ttsEngine: defaultTtsEngineForLang(sharedLang) } : DEFAULT_PREFS
    const parsed = JSON.parse(raw) as Omit<Partial<UserPrefs>, 'ttsEngine'> & { ttsEngine?: string }
    const lang: Lang = sharedLang ?? (
      parsed.lang === 'uz' || parsed.lang === 'ru' || parsed.lang === 'kaa' || parsed.lang === 'en'
        ? parsed.lang
        : 'en'
    )
    const rawEng = parsed.ttsEngine
    const ttsEngine: TtsEngine =
      rawEng === 'cheerful' || rawEng === 'fish'
        ? 'cheerful'
        : rawEng === 'gemini' || rawEng === 'edge'
          ? rawEng
          : defaultTtsEngineForLang(lang)
    return { ...DEFAULT_PREFS, ...parsed, lang, ttsEngine }
  } catch {
    return DEFAULT_PREFS
  }
}

interface PrefsCtxValue {
  prefs: UserPrefs
  setLang: (lang: Lang) => void
  updatePrefs: (patch: Partial<UserPrefs>) => void
  resetPrefs: () => void
  t: (key: string, vars?: Record<string, string | number>) => string
  monthName: (idx: number) => string
  formatMoney: (usd: number) => string
}

const PrefsContext = createContext<PrefsCtxValue | null>(null)

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<UserPrefs>(() => loadPrefs())

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
    } catch {
      // ignore quota errors
    }
    document.documentElement.lang = prefs.lang
    document.documentElement.dataset.reduceMotion = prefs.reduceMotion ? 'true' : 'false'
  }, [prefs])

  const setLang = useCallback((lang: Lang) => {
    setPrefs((p) => ({ ...p, lang, ttsEngine: defaultTtsEngineForLang(lang) }))
  }, [])

  const updatePrefs = useCallback((patch: Partial<UserPrefs>) => {
    setPrefs((p) => ({ ...p, ...patch }))
  }, [])

  const resetPrefs = useCallback(() => {
    setPrefs(DEFAULT_PREFS)
  }, [])

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => translate(prefs.lang, key, vars),
    [prefs.lang],
  )

  const monthName = useCallback((idx: number) => monthLabel(prefs.lang, idx), [prefs.lang])

  const formatMoney = useCallback(
    (usd: number) => {
      if (prefs.currency === 'UZS') {
        const uzs = Math.round(usd * prefs.uzsPerUsd)
        if (Math.abs(uzs) >= 1_000_000) return `${(uzs / 1_000_000).toFixed(1)}M UZS`
        return `${uzs.toLocaleString()} UZS`
      }
      return `$${Math.round(usd).toLocaleString()}`
    },
    [prefs.currency, prefs.uzsPerUsd],
  )

  const value = useMemo<PrefsCtxValue>(
    () => ({ prefs, setLang, updatePrefs, resetPrefs, t, monthName, formatMoney }),
    [prefs, setLang, updatePrefs, resetPrefs, t, monthName, formatMoney],
  )

  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePrefs() {
  const c = useContext(PrefsContext)
  if (!c) throw new Error('usePrefs must be used inside PrefsProvider')
  return c
}
