import { useCallback, useEffect, useRef, useState } from 'react'
import {
  API,
  type PastureSnapshot,
  type PastureSummary,
  type SentinelObservation,
  type SimulationResult,
  type SoilWeatherResult,
} from './api'
import { translate, type Lang } from './i18n'
import { usePrefs, type TtsEngine } from './prefs'
import { sentinelMethod } from './sentinelMethod'

export interface BriefingContext {
  lang: Lang
  pasture: PastureSnapshot
  simulation: SimulationResult | null
  soilWeather: SoilWeatherResult | null
  sentinel: SentinelObservation | null
  nearestFireKm?: number | null
  monthLabel: string
}

export function buildShepherdBriefingText(ctx: BriefingContext): string {
  const { lang, pasture, simulation, soilWeather, sentinel, nearestFireKm, monthLabel } = ctx
  const water = pasture.nearest_water
  const dryWater = pasture.nearest_dry_water
  const waterStatus = pasture.water_availability_status
  const firstPad = simulation?.rotation_schedule?.[0]
  const days = simulation?.total_sustainable_days ?? null
  const exactHours = simulation?.total_usable_exact_hours
  const heads = simulation?.head_count ?? 350

  const waterLine = (() => {
    if (water) {
      const obs = water.observed_date ? `, ${water.observed_date}` : ''
      if (lang === 'uz') {
        return `Markaz nuqtadan eng yaqin ichimlik suv manbai ${water.name}, ${water.distance_km} kilometr masofada (${water.status}${obs}).`
      }
      if (lang === 'ru') {
        return `Ближайший питьевой источник от центра зоны: ${water.name}, ${water.distance_km} км (${water.status}${obs}).`
      }
      return `Nearest drinking water from zone centroid is ${water.name} at ${water.distance_km} kilometers (${water.status}${obs}).`
    }
    if (waterStatus === 'only_dry_sources' && dryWater) {
      if (lang === 'uz') {
        return `Diqqat! Eng yaqin suv nuqtasi ${dryWater.name} (${dryWater.distance_km} kilometr) qurigan yoki ichimlikka yaroqsiz. Boshqa suv manbai yoki tashib keltirishni rejalashtiring.`
      }
      if (lang === 'ru') {
        return `Внимание! Ближайший источник ${dryWater.name} (${dryWater.distance_km} км) пересох и не пригоден для водопоя. Планируйте подвоз воды.`
      }
      return `Warning: nearest charted water source ${dryWater.name} (${dryWater.distance_km} km) is reported dry or non-potable. Arrange alternative water.`
    }
    if (lang === 'uz') {
      return `Suv manbai bo‘yicha aniq o‘lchov ma’lumoti yo‘q — joyida tekshirish talab etiladi.`
    }
    if (lang === 'ru') {
      return `Данных о ближайшем водопое нет — требуется проверка на месте.`
    }
    return `No verified drinking water distance recorded for this zone — field verification required.`
  })()

  if (lang === 'uz') {
    const parts = [
      `Assalomu alaykum! ${pasture.name} yaylovi, ${pasture.province} bo‘yicha ${monthLabel} oyi brifingi.`,
      `Joriy NDVI indeksi ${pasture.ndvi.toFixed(2)}, o‘rtacha biomassa gektariga ${Math.round(pasture.mean_biomass_kg_ha)} kilogramm.`,
    ]
    if (sentinel?.live) {
      parts.push(
        `Sentinel-2 tasviri ${sentinel.acquired_date} sanasidan, bulutlilik ${sentinel.cloud_cover_pct} foiz. ${translate(lang, sentinelMethod(sentinel))} — ${sentinel.live_ndvi.toFixed(2)}.`,
      )
    }
    if (days !== null && days === 0) {
      const hNote = exactHours !== undefined ? ` (taxminan ${exactHours} soatlik yem zaxirasi)` : ''
      parts.push(
        `Diqqat! ${heads} bosh poda uchun birorta uchastkada to‘liq 1 kunlik xavfsiz o‘tlatish zaxirasi yo‘q${hNote}. Qo‘shimcha yem bering yoki boshqa yaylovga ko‘ching.`,
      )
    } else if (firstPad && days !== null) {
      parts.push(
        `${heads} bosh poda uchun ${days} to‘liq kunlik xavfsiz mavsum mavjud. Birinchi navbatda ${firstPad.name} uchastkasida ${firstPad.move_by_day}-kungacha o‘tlating, so‘ng keyingi uchastkaga ko‘ching.`,
      )
    }
    parts.push(waterLine)
    if (soilWeather?.ok && soilWeather.soil_moisture_0_7cm_m3 !== undefined && soilWeather.soil_moisture_0_7cm_m3 !== null) {
      parts.push(`Tuproq namligi ${soilWeather.soil_moisture_0_7cm_m3}, besh kunlik yomg‘ir prognozi ${soilWeather.forecast_precip_5d_mm ?? 0} millimetr.`)
    }
    if (typeof nearestFireKm === 'number' && nearestFireKm <= 60) {
      parts.push(`Diqqat! NASA FIRMS sun’iy yo‘ldoshi ${nearestFireKm} kilometr uzoqlikda issiqlik o‘chog‘ini aniqladi. Ehtiyot choralarini ko‘ring.`)
    }
    return parts.join(' ')
  }

  if (lang === 'ru') {
    const parts = [
      `Полевая сводка по пастбищу ${pasture.name}, ${pasture.province}, месяц ${monthLabel}.`,
      `Текущий индекс NDVI ${pasture.ndvi.toFixed(2)}, биомасса ${Math.round(pasture.mean_biomass_kg_ha)} килограммов на гектар.`,
    ]
    if (sentinel?.live) {
      parts.push(
        `Снимок Sentinel-2 от ${sentinel.acquired_date}, облачность ${sentinel.cloud_cover_pct} процентов. ${translate(lang, sentinelMethod(sentinel))} — ${sentinel.live_ndvi.toFixed(2)}.`,
      )
    }
    if (days !== null && days === 0) {
      const hNote = exactHours !== undefined ? ` (около ${exactHours} часов запаса корма)` : ''
      parts.push(
        `Тревога! Для стада ${heads} голов нет ни одного целого безопасного дня выпаса${hNote}. Требуется подкормка или перевод стада.`,
      )
    } else if (firstPad && days !== null) {
      parts.push(
        `Для стада ${heads} голов доступен безопасный сезон ${days} дней. Начинайте выпас на загоне ${firstPad.name} до ${firstPad.move_by_day}-го дня, затем переходите на следующий участок.`,
      )
    }
    parts.push(waterLine)
    if (soilWeather?.ok && soilWeather.soil_moisture_0_7cm_m3 !== undefined && soilWeather.soil_moisture_0_7cm_m3 !== null) {
      parts.push(`Влажность почвы ${soilWeather.soil_moisture_0_7cm_m3}, прогноз осадков на 5 дней ${soilWeather.forecast_precip_5d_mm ?? 0} мм.`)
    }
    if (typeof nearestFireKm === 'number' && nearestFireKm <= 60) {
      parts.push(`Внимание! Спутник NASA FIRMS зафиксировал термальную точку в ${nearestFireKm} километрах от зоны. Соблюдайте пожарную готовность.`)
    }
    return parts.join(' ')
  }

  if (lang === 'kaa') {
    const parts = [
      `${pasture.name} jaylawı, ${pasture.province}, ${monthLabel} ayı boyınsha dala maǵlıwmatı.`,
      `Házirgi NDVI ${pasture.ndvi.toFixed(2)}, quruq biomassa gektarına ${Math.round(pasture.mean_biomass_kg_ha)} kilogramm.`,
    ]
    if (days !== null && days === 0) {
      parts.push(`${heads} bas mal ushın qáwipsiz jaydırıw kúni joq. Basqa jaylawǵa kóshiriw yamasa qosımsha azıq beriw kerek.`)
    } else if (firstPad && days !== null) {
      parts.push(`${heads} bas mal ushın ${days} kún qáwipsiz jaydırıw múddeti bar. Dáslep ${firstPad.name} paddogın paydalanıń.`)
    }
    if (water) {
      parts.push(`Eń jaqın suw deregi: ${water.name}, ${water.distance_km} kilometr aralıqta (${water.status}).`)
    } else {
      parts.push('Suw deregi haqqında dálillengen maǵlıwmat joq — dalada tekseriw kerek.')
    }
    return parts.join(' ')
  }

  const parts = [
    `Shepherd briefing for ${pasture.name}, ${pasture.province}, ${monthLabel}.`,
    `Current NDVI is ${pasture.ndvi.toFixed(2)} with ${Math.round(pasture.mean_biomass_kg_ha)} kilograms per hectare of dry biomass.`,
  ]
  if (sentinel?.live) {
    parts.push(
      `Sentinel-2 scene dated ${sentinel.acquired_date}, with ${sentinel.cloud_cover_pct} percent cloud cover. ${translate(lang, sentinelMethod(sentinel))}, ${sentinel.live_ndvi.toFixed(2)}.`,
    )
  }
  if (days !== null && days === 0) {
    const hNote = exactHours !== undefined ? ` (${exactHours} hours exact forage margin)` : ''
    parts.push(
      `Alert: zero full grazing days available for ${heads} head${hNote}. Relocate or provide supplemental feed immediately.`,
    )
  } else if (firstPad && days !== null) {
    parts.push(
      `Your ${heads}-head herd has a safe ${days}-day rotational window. Start in ${firstPad.name} and rotate by day ${firstPad.move_by_day}.`,
    )
  }
  parts.push(waterLine)
  if (soilWeather?.ok && soilWeather.soil_moisture_0_7cm_m3 !== undefined && soilWeather.soil_moisture_0_7cm_m3 !== null) {
    parts.push(`Soil moisture is ${soilWeather.soil_moisture_0_7cm_m3}, with ${soilWeather.forecast_precip_5d_mm ?? 0} millimeters forecast precipitation over 5 days.`)
  }
  if (typeof nearestFireKm === 'number' && nearestFireKm <= 60) {
    parts.push(`Alert: NASA FIRMS satellite detected a thermal hotspot ${nearestFireKm} kilometers away. Keep herds near water and firebreaks.`)
  }
  return parts.join(' ')
}

export interface VoiceCommandAction {
  type: 'select_pasture' | 'open_360' | 'toggle_fire' | 'play_briefing' | 'unknown'
  pastureId?: string
  transcript: string
}

const VOICE_ALIASES: Record<string, string> = {
  zomin: 'zaamin_alpine',
  zaamin: 'zaamin_alpine',
  заамин: 'zaamin_alpine',
  buxoro: 'bukhara_karakul',
  bukhara: 'bukhara_karakul',
  qorakol: 'bukhara_karakul',
  бухара: 'bukhara_karakul',
  qizilqum: 'central_kyzylkum',
  kyzylkum: 'central_kyzylkum',
  кызылкум: 'central_kyzylkum',
  nurota: 'nuratau_piedmont',
  nuratau: 'nuratau_piedmont',
  нурата: 'nuratau_piedmont',
  boysun: 'boysun_mountains',
  байсун: 'boysun_mountains',
  ustyurt: 'ustyurt_plateau',
  устюрт: 'ustyurt_plateau',
  xorazm: 'khorezm_oasis',
  khorezm: 'khorezm_oasis',
  хорезм: 'khorezm_oasis',
  fargona: 'fergana_piedmont',
  fergana: 'fergana_piedmont',
  фергана: 'fergana_piedmont',
  chimgan: 'chimgan_bostanliq',
  чимган: 'chimgan_bostanliq',
  samarqand: 'samarkand_zarafshan',
  samarkand: 'samarkand_zarafshan',
  самарканд: 'samarkand_zarafshan',
  aydar: 'aidar_arnasay',
  aidar: 'aidar_arnasay',
  айдар: 'aidar_arnasay',
  guzor: 'guzor_steppe',
  dehqonobod: 'dehqonobod_uplands',
  orol: 'aralkum_buffer',
  aral: 'aralkum_buffer',
}

export function parseShepherdVoiceCommand(transcript: string, pastures: PastureSummary[]): VoiceCommandAction {
  const low = transcript.toLowerCase().replace(/[‘’'`]/g, '').trim()
  if (/360|maydon|panorama|панорам|sayr/.test(low)) {
    return { type: 'open_360', transcript }
  }
  if (/yongin|olov|fire|пожар|firms/.test(low)) {
    return { type: 'toggle_fire', transcript }
  }
  if (/brifing|briefing|gapir|eshit|озвуч|сводк/.test(low)) {
    return { type: 'play_briefing', transcript }
  }
  for (const [k, pid] of Object.entries(VOICE_ALIASES)) {
    if (low.includes(k)) return { type: 'select_pasture', pastureId: pid, transcript }
  }
  for (const p of pastures) {
    const first = p.name.split(' ')[0].toLowerCase()
    const prov = p.province.split(' ')[0].toLowerCase()
    if ((first.length >= 4 && low.includes(first)) || (prov.length >= 4 && low.includes(prov))) {
      return { type: 'select_pasture', pastureId: p.id, transcript }
    }
  }
  return { type: 'unknown', transcript }
}

export function useVoiceShepherd() {
  const { prefs } = usePrefs()
  const [speaking, setSpeaking] = useState(false)
  const [loadingAudio, setLoadingAudio] = useState(false)
  const [voiceName, setVoiceName] = useState('')
  const [rate, setRate] = useState<number>(1.0)
  const [lastScript, setLastScript] = useState('')
  const [listening, setListening] = useState(false)
  const [lastHeard, setLastHeard] = useState('')

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const urlRef = useRef<string | null>(null)

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current = null
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
      urlRef.current = null
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
      } catch {
        // ignore
      }
    }
    setSpeaking(false)
    setLoadingAudio(false)
  }, [])

  useEffect(() => stop, [stop])

  const cycleRate = useCallback(() => {
    setRate(prev => {
      const next = prev === 1.0 ? 1.15 : prev === 1.15 ? 0.9 : 1.0
      if (audioRef.current) audioRef.current.playbackRate = next
      return next
    })
  }, [])

  const speak = useCallback(
    async (text: string, lang: Lang, provider?: TtsEngine) => {
      stop()
      setLastScript(text)
      if (lang === 'kaa') {
        setVoiceName('Qaraqalpaq tilinde dawıslı oqıw qollanılmaydı')
        return
      }
      setLoadingAudio(true)
      const activeProvider = provider ?? prefs.ttsEngine
      try {
        const r = await fetch(`${API}/api/tts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: text.slice(0, 1150), lang, provider: activeProvider, scope: 'data' }),
        })
        if (r.ok) {
          const hdrVoice =
            r.headers.get('X-TTS-Voice') ||
            (lang === 'uz' ? 'uz-UZ-MadinaNeural' : lang === 'ru' ? 'ru-RU-SvetlanaNeural' : 'en-US-AvaMultilingualNeural')
          setVoiceName(hdrVoice)
          const blob = await r.blob()
          const url = URL.createObjectURL(blob)
          urlRef.current = url
          const audio = new Audio(url)
          audio.playbackRate = rate
          audioRef.current = audio
          audio.onended = () => {
            setSpeaking(false)
            setLoadingAudio(false)
          }
          audio.onerror = () => {
            setSpeaking(false)
            setLoadingAudio(false)
          }
          setLoadingAudio(false)
          setSpeaking(true)
          await audio.play()
          return
        }
      } catch {
        // Fallback to browser Web Speech API when offline
      }

      setLoadingAudio(false)
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const u = new SpeechSynthesisUtterance(text)
        u.lang = lang === 'uz' ? 'uz-UZ' : lang === 'ru' ? 'ru-RU' : 'en-US'
        u.rate = rate
        setVoiceName(`WebSpeech (${u.lang})`)
        u.onend = () => setSpeaking(false)
        u.onerror = () => setSpeaking(false)
        setSpeaking(true)
        window.speechSynthesis.speak(u)
      }
    },
    [prefs.ttsEngine, rate, stop],
  )

  const listenCommand = useCallback(
    (lang: Lang, pastures: PastureSummary[], onAction: (act: VoiceCommandAction) => void) => {
      type SRWindow = Window & {
        SpeechRecognition?: new () => {
          lang: string
          interimResults: boolean
          maxAlternatives: number
          onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
          onerror: (() => void) | null
          onend: (() => void) | null
          start: () => void
        }
        webkitSpeechRecognition?: new () => {
          lang: string
          interimResults: boolean
          maxAlternatives: number
          onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
          onerror: (() => void) | null
          onend: (() => void) | null
          start: () => void
        }
      }
      const w = window as unknown as SRWindow
      const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition
      if (lang === 'kaa') {
        setLastHeard('Qaraqalpaq tilinde dawıslı kiritiw qollanılmaydı')
        return
      }
      if (!Ctor) {
        setLastHeard(lang === 'uz' ? 'Brauzer ovozli buyruqni qo‘llamaydi' : lang === 'ru' ? 'Голос не поддерживается' : 'Browser speech unavailable')
        return
      }
      try {
        const rec = new Ctor()
        rec.lang = lang === 'uz' ? 'uz-UZ' : lang === 'ru' ? 'ru-RU' : 'en-US'
        rec.interimResults = false
        rec.maxAlternatives = 1
        setListening(true)
        rec.onresult = ev => {
          const transcript = ev.results?.[0]?.[0]?.transcript || ''
          setLastHeard(transcript)
          if (transcript) {
            onAction(parseShepherdVoiceCommand(transcript, pastures))
          }
        }
        rec.onerror = () => setListening(false)
        rec.onend = () => setListening(false)
        rec.start()
      } catch {
        setListening(false)
      }
    },
    [],
  )

  return {
    speaking,
    loadingAudio,
    voiceName,
    rate,
    lastScript,
    listening,
    lastHeard,
    speak,
    stop,
    cycleRate,
    listenCommand,
  }
}
