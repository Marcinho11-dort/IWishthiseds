import type { Lang } from './i18n'
import type { TtsEngine } from './prefs'

/** Translate raw dataset provenance tags into clean human-readable labels. */
export function formatSourceKind(raw: string | null | undefined, lang: Lang): string {
  const k = (raw || '').trim().toLowerCase()
  if (k === 'built_in_demo' || k === 'demo' || k === 'sample') {
    return lang === 'uz' ? 'Namuna to‘plam' : lang === 'ru' ? 'Демо-набор' : 'Demo dataset'
  }
  if (k === 'user_upload' || k === 'uploaded' || k === 'real' || k === 'official') {
    return lang === 'uz' ? 'Yuklangan ma’lumot' : lang === 'ru' ? 'Загруженные данные' : 'Uploaded dataset'
  }
  if (k === 'geojson') return 'GeoJSON'
  if (k === 'csv') return 'CSV'
  return raw || (lang === 'uz' ? 'Lokal ma’lumot' : lang === 'ru' ? 'Локальный набор' : 'Local dataset')
}

/** Translate water source status / seasonality tags across all UI views and map popups. */
export function formatWaterStatus(raw: string | null | undefined, lang: Lang): string {
  const k = (raw || '').trim().toLowerCase()
  const map: Record<string, Partial<Record<Lang, string>>> = {
    perennial: { en: 'Perennial', uz: 'Doimiy', ru: 'Постоянный' },
    year_round: { en: 'Year-round', uz: 'Yil davomida', ru: 'Круглый год' },
    seasonal: { en: 'Seasonal', uz: 'Mavsumiy', ru: 'Сезонный' },
    spring_early_summer: { en: 'Spring–early summer', uz: 'Bahor–erta yoz', ru: 'Весна–начало лета' },
    ephemeral: { en: 'Ephemeral', uz: 'Vaqtinchalik', ru: 'Временный' },
    dry: { en: 'Dry', uz: 'Qurigan', ru: 'Пересохший' },
    dried: { en: 'Dry', uz: 'Qurigan', ru: 'Пересохший' },
    depleted: { en: 'Depleted', uz: 'Suvsizlangan', ru: 'Истощён' },
    non_potable: { en: 'Non-potable', uz: 'Ichishga yaroqsiz', ru: 'Непригоден' },
    available: { en: 'Available', uz: 'Mavjud', ru: 'Доступна' },
    unavailable: { en: 'Unavailable', uz: 'Mavjud emas', ru: 'Недоступна' },
    only_dry_sources: { en: 'Only dry sources', uz: 'Faqat qurigan manba', ru: 'Только пересохшие источники' },
    unverified: { en: 'Unverified', uz: 'Tasdiqlanmagan', ru: 'Не подтверждён' },
    unknown: { en: 'Unknown', uz: 'Noma’lum', ru: 'Неизвестно' },
  }
  if (map[k]) return map[k][lang] ?? map[k].en ?? raw ?? 'Unknown'
  if (k.includes('dry')) return map.dry[lang] ?? map.dry.en ?? 'Dry'
  return raw || map.available[lang] || map.available.en || 'Available'
}

/** Translate backend English pasture condition labels cleanly for all 3 UI languages. */
export function formatConditionLabel(raw: string | null | undefined, lang: Lang): string {
  const val = (raw || '').trim()
  const low = val.toLowerCase()
  if (lang === 'en') return val || 'Monitored'
  if (low.includes('lush') || low.includes('peak')) {
    return lang === 'uz' ? 'Zich va yashil yaylov' : lang === 'kaa' ? 'Qalıń hám jasıl jaylaw' : 'Обильный травостой'
  }
  if (low.includes('healthy') || low.includes('active')) {
    return lang === 'uz' ? 'Sog‘lom faol o‘sish' : lang === 'kaa' ? 'Salamat belsendi ósiw' : 'Здоровый рост'
  }
  if (low.includes('moderate') || low.includes('transition')) {
    return lang === 'uz' ? 'O‘rtacha · qurishga o‘tish' : lang === 'kaa' ? 'Orta · qurǵaq dáwirge ótiw' : 'Умеренное · сухой переход'
  }
  if (low.includes('sparse') || low.includes('dry steppe')) {
    return lang === 'uz' ? 'Siyrak · quruq dasht' : lang === 'kaa' ? 'Seyrek · quruq dala' : 'Разреженная сухая степь'
  }
  if (low.includes('severe') || low.includes('critical') || low.includes('bare')) {
    return lang === 'uz' ? 'Kuchli degradatsiya / taqir' : lang === 'kaa' ? 'Kúshli degradaciya / taqır' : 'Сильная деградация'
  }
  if (low.includes('monitored') || !low) {
    return lang === 'uz' ? 'Kuzatuvda' : lang === 'kaa' ? 'Baqlawda' : 'Под наблюдением'
  }
  return val
}

/** Return clean friendly persona name for NURA's voice switcher (hides internal vendor slugs from regular users). */
export function getFriendlyVoiceName(engine: TtsEngine | string, lang: Lang): string {
  if (lang === 'kaa') return 'Unavailable'
  if (engine === 'cheerful' || engine === 'fish') return 'Emma'
  if (engine === 'gemini') return 'Kore'
  return lang === 'uz' ? 'Madina' : lang === 'ru' ? 'Svetlana' : 'Ava'
}
