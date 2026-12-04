import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cpu,
  List,
  Maximize2,
  MessageCircleQuestion,
  Mic,
  MicOff,
  Minimize2,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { API } from '../lib/api'
import { getFriendlyVoiceName } from '../lib/formatLabels'
import type { Lang } from '../lib/i18n'
import { usePrefs } from '../lib/prefs'
import { useApp } from '../lib/store'
import { asset } from '../lib/asset'
import { tourSfx } from '../lib/tourSfx'
import { NuraRobot3D, preloadNuraModel, type NuraEmotion, type NuraGesture } from './three/NuraRobot3D'

const RECENT_ROUTES_KEY = 'agropulse_nura_recent_routes_v1'

function clampNum(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

function plainSpeechText(s: string): string {
  return (s || '')
    .replace(/[*_`#]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function queryFirstMatching(selectorList: string): HTMLElement | null {
  for (const part of selectorList.split(',')) {
    const trimmed = part.trim()
    if (!trimmed) continue
    const el = document.querySelector(trimmed) as HTMLElement | null
    if (el) return el
  }
  return null
}

function scrollTargetIntoSafeView(el: HTMLElement, behavior: ScrollBehavior) {
  const r = el.getBoundingClientRect()
  if (r.height > window.innerHeight * 0.52) {
    window.scrollTo({ top: Math.max(0, window.scrollY + r.top - 84), behavior })
  } else {
    el.scrollIntoView({ behavior, block: 'center' })
  }
}

type TourPhase = 'confirm' | 'preparing' | 'touring' | 'answering' | 'ending' | 'farewell'

export interface DynamicTourStop {
  id: string
  route: string
  nav_testid: string
  target_selector: string
  secondary_selector: string
  action_type: string
  emotion: NuraEmotion
  pasture_id: string
  compare_target_id?: string
  center?: [number, number]
  month_index: number
  head_count: number
  livestock_type?: 'sheep_goat' | 'cattle' | 'horse'
  map_mode?: string
  hub_tab?: string
  lab_scene?: string
  title: string
  speech: string
}

interface DynamicTourPlan {
  stops: DynamicTourStop[]
  ending_line: string
  farewell_line: string
  source: string
}

const CLIENT_FALLBACK_LINES: Partial<Record<Lang, DynamicTourPlan[]>> = {
  uz: [
    {
      source: 'client_fallback',
      ending_line: 'Savollaringiz bormi? Pastga yozing — jonli javob beraman.',
      farewell_line: 'Yordam berganimdan xursandman! Endi burchakda kutib turaman.',
      stops: [
        {
          id: 'fb_uz_1_home',
          route: '/',
          nav_testid: 'nav-home',
          target_selector: '[data-testid="home-kpi-ledger"], [data-testid="home-page"]',
          secondary_selector: '[data-testid="hero-satellite-3d"]',
          action_type: 'scroll_inspect',
          emotion: 'happy',
          pasture_id: 'zaamin_alpine',
          month_index: 6,
          head_count: 350,
          title: 'Milliy yaylov balansi',
          speech: 'Salom, men NURA! Bu bosh sahifada 24 ta yaylovning yem va suv holati jamlangan.',
        },
        {
          id: 'fb_uz_2_cond',
          route: '/conditions',
          nav_testid: 'nav-conditions',
          target_selector: '.condition-table tbody tr[data-selected="true"], .condition-table tbody tr:first-child, .condition-table',
          secondary_selector: '.condition-notebook',
          action_type: 'select_row',
          emotion: 'pointing',
          pasture_id: 'nuratau_piedmont',
          month_index: 6,
          head_count: 350,
          title: 'Yaylov holati va suv',
          speech: 'Yaylov holatida qayerga birinchi borish va suv manbasini tekshirish aniq ko‘rinadi.',
        },
        {
          id: 'fb_uz_3_plan',
          route: '/planner',
          nav_testid: 'nav-planner',
          target_selector: '[data-testid="planner-head-slider"]',
          secondary_selector: '[data-testid="planner-comparison"], [data-testid="planner-schedule"]',
          action_type: 'slide_herd',
          emotion: 'talking',
          pasture_id: 'nuratau_piedmont',
          month_index: 6,
          head_count: 650,
          title: 'Poda va ko‘chish rejasi',
          speech: 'Rejada poda sonini o‘zgartirib, yem necha to‘liq kunga yetishini darhol hisoblaymiz.',
        },
        {
          id: 'fb_uz_4_vis',
          route: '/vision',
          nav_testid: 'nav-vision',
          target_selector: '[data-testid="vision-run-btn"], [data-testid="vision-visual-stage"]',
          secondary_selector: '[data-testid="vision-visual-stage"]',
          action_type: 'vision_scan',
          emotion: 'thinking',
          pasture_id: 'central_kyzylkum',
          month_index: 6,
          head_count: 350,
          title: 'Vision AI tahlili',
          speech: 'Vision AI maydon surati orqali yashil qoplam va xavfsiz yuklamani soniyada baholaydi.',
        },
        {
          id: 'fb_uz_5_map',
          route: '/map',
          nav_testid: 'nav-map',
          target_selector: '.pasture-panel, [data-testid="pasture-map"]',
          secondary_selector: '[data-testid="btn-toggle-firms"], [data-testid="btn-toggle-3d"]',
          action_type: 'toggle_map_layer',
          emotion: 'pointing',
          pasture_id: 'boysun_mountains',
          month_index: 6,
          head_count: 350,
          title: '3D Yaylov atlasi',
          speech: '3D xaritada relyef, suv quduqlari masofasi va yong‘in xavfi qatlamlarini boshqarasiz.',
        },
      ],
    },
  ],
  ru: [
    {
      source: 'client_fallback',
      ending_line: 'Есть вопросы? Напишите ниже — я сразу отвечу.',
      farewell_line: 'Рада помочь! Возвращаюсь в угол экрана.',
      stops: [
        {
          id: 'fb_ru_1_cond',
          route: '/conditions',
          nav_testid: 'nav-conditions',
          target_selector: '.condition-table tbody tr[data-selected="true"], .condition-table tbody tr:first-child, .condition-table',
          secondary_selector: '.condition-notebook',
          action_type: 'select_row',
          emotion: 'pointing',
          pasture_id: 'nuratau_piedmont',
          month_index: 6,
          head_count: 350,
          title: 'Состояние пастбищ',
          speech: 'Здесь видно, какой участок проверить первым и есть ли рядом питьевая вода.',
        },
        {
          id: 'fb_ru_2_plan',
          route: '/planner',
          nav_testid: 'nav-planner',
          target_selector: '[data-testid="planner-head-slider"]',
          secondary_selector: '[data-testid="planner-comparison"], [data-testid="planner-schedule"]',
          action_type: 'slide_herd',
          emotion: 'talking',
          pasture_id: 'nuratau_piedmont',
          month_index: 6,
          head_count: 700,
          title: 'План выпаса и корма',
          speech: 'Двигаем размер стада и сразу видим, на сколько полных дней хватит корма.',
        },
        {
          id: 'fb_ru_3_cmp',
          route: '/compare',
          nav_testid: 'nav-compare',
          target_selector: '[data-testid="compare-page"] .glass-surface:first-of-type, [data-testid="compare-page"]',
          secondary_selector: '[data-testid="compare-page"] table',
          action_type: 'click_compare',
          emotion: 'thinking',
          pasture_id: 'zaamin_alpine',
          month_index: 6,
          head_count: 350,
          title: 'Сравнение пастбищ',
          speech: 'На экране сравнения можно сопоставить два пастбища по корму, риску и воде.',
        },
        {
          id: 'fb_ru_4_map',
          route: '/map',
          nav_testid: 'nav-map',
          target_selector: '.pasture-panel, [data-testid="pasture-map"]',
          secondary_selector: '[data-testid="btn-toggle-firms"], [data-testid="btn-toggle-3d"]',
          action_type: 'toggle_map_layer',
          emotion: 'pointing',
          pasture_id: 'boysun_mountains',
          month_index: 6,
          head_count: 350,
          title: '3D Карта пастбищ',
          speech: 'Интерактивная 3D-карта показывает рельеф, загоны, водопои и очаги пожаров.',
        },
        {
          id: 'fb_ru_5_hub',
          route: '/hub',
          nav_testid: 'nav-hub',
          target_selector: '[data-testid="innovation-hub-page"] .segmented, [data-testid="innovation-hub-page"]',
          secondary_selector: '[data-testid="hub-panel-vf"], [data-testid="innovation-hub-page"]',
          action_type: 'switch_hub_tab',
          emotion: 'happy',
          pasture_id: 'zaamin_alpine',
          month_index: 6,
          head_count: 350,
          title: 'Климат и *777#',
          speech: 'В хабе работают радар пожаров, индексы засухи и офлайн-сервис *777# для чабанов.',
        },
      ],
    },
  ],
  en: [
    {
      source: 'client_fallback',
      ending_line: 'Have questions about any feature? Ask below anytime.',
      farewell_line: 'Happy to help! I will wait quietly in the corner.',
      stops: [
        {
          id: 'fb_en_1_home',
          route: '/',
          nav_testid: 'nav-home',
          target_selector: '[data-testid="home-kpi-ledger"], [data-testid="home-page"]',
          secondary_selector: '[data-testid="hero-satellite-3d"]',
          action_type: 'scroll_inspect',
          emotion: 'happy',
          pasture_id: 'zaamin_alpine',
          month_index: 6,
          head_count: 350,
          title: 'National Overview',
          speech: 'Hi, I am NURA! Here you see live forage and drought readiness across Uzbekistan.',
        },
        {
          id: 'fb_en_2_cond',
          route: '/conditions',
          nav_testid: 'nav-conditions',
          target_selector: '.condition-table tbody tr[data-selected="true"], .condition-table tbody tr:first-child, .condition-table',
          secondary_selector: '.condition-notebook',
          action_type: 'select_row',
          emotion: 'pointing',
          pasture_id: 'nuratau_piedmont',
          month_index: 6,
          head_count: 350,
          title: 'Pasture Conditions',
          speech: 'Conditions ranks steep greenness drops first so rangers verify stressed steppes and water early.',
        },
        {
          id: 'fb_en_3_plan',
          route: '/planner',
          nav_testid: 'nav-planner',
          target_selector: '[data-testid="planner-head-slider"]',
          secondary_selector: '[data-testid="planner-comparison"], [data-testid="planner-schedule"]',
          action_type: 'slide_herd',
          emotion: 'talking',
          pasture_id: 'nuratau_piedmont',
          month_index: 6,
          head_count: 700,
          title: 'Grazing & Feed Planner',
          speech: 'In the Planner, adjust herd size to see exact safe grazing days and when to rotate.',
        },
        {
          id: 'fb_en_4_vis',
          route: '/vision',
          nav_testid: 'nav-vision',
          target_selector: '[data-testid="vision-run-btn"], [data-testid="vision-visual-stage"]',
          secondary_selector: '[data-testid="vision-visual-stage"]',
          action_type: 'vision_scan',
          emotion: 'thinking',
          pasture_id: 'central_kyzylkum',
          month_index: 6,
          head_count: 350,
          title: 'Vision AI Diagnostics',
          speech: 'Vision AI scans field grass photos to estimate biomass density and safe stocking limits.',
        },
        {
          id: 'fb_en_5_map',
          route: '/map',
          nav_testid: 'nav-map',
          target_selector: '.pasture-panel, [data-testid="pasture-map"]',
          secondary_selector: '[data-testid="btn-toggle-firms"], [data-testid="btn-toggle-3d"]',
          action_type: 'toggle_map_layer',
          emotion: 'pointing',
          pasture_id: 'boysun_mountains',
          month_index: 6,
          head_count: 350,
          title: '3D Satellite Atlas',
          speech: 'Our 3D Atlas unites terrain, rotational paddocks, drinking water points, and fire alerts.',
        },
      ],
    },
  ],
}

const UI_COPY: Partial<Record<
  Lang,
  {
    menuTitle: string
    menuDesc: string
    startSingleBtn: string
    startSingleSub: string
    preparing: string
    prepStepPlan: string
    prepStepModel: string
    prepStepAudio: string
    prepReady: string
    leavePrompt: string
    leaveConfirm: string
    leaveStay: string
    askBtn: string
    askPlaceholder: string
    askTitle: string
    endTitle: string
    endSub: string
    yesQuestion: string
    noFinish: string
    retryQa: string
    lowPowerLabel: string
    musicLabel: string
    qaPreparing: string
    qaAnsweredStatus: string
    navClickPrefix: string
    chaptersLabel: string
    minimizeLabel: string
    expandLabel: string
    sampleQuestions: string[]
  }
>> = {
  en: {
    menuTitle: 'NURA — Autonomous 3D Guide',
    menuDesc: 'Every tour covers all AgroPulse tools cleanly, with voice, music, and SFX pre-loaded upfront.',
    startSingleBtn: 'Start Full NURA Tour',
    startSingleSub: 'AI prepares the full site tour & all speech upfront',
    preparing: 'Preparing NURA’s full tour, 3D model & voice…',
    prepStepPlan: 'Mapping all AgroPulse core modules',
    prepStepModel: 'Loading 28-part 3D NURA robot',
    prepStepAudio: 'Pre-generating all speech clips & soundtrack',
    prepReady: 'Ready — NURA is taking off!',
    leavePrompt: 'Exit NURA guided tour?',
    leaveConfirm: 'Exit Tour',
    leaveStay: 'Resume',
    askBtn: 'Ask NURA',
    askPlaceholder: 'Ask NURA anything — I will open the exact screen & show proof…',
    askTitle: 'Questions About the Site',
    endTitle: 'Any questions for NURA?',
    endSub: 'Ask about any feature, Settings detail, formula, or pasture — I will show it live.',
    yesQuestion: 'Yes, ask a question',
    noFinish: 'No, finish tour',
    retryQa: 'Retry',
    lowPowerLabel: 'Lite 3D',
    musicLabel: 'Music',
    qaPreparing: 'Preparing visual demonstration & voice…',
    qaAnsweredStatus: 'Shown live on page — ask another question anytime.',
    navClickPrefix: 'Opening',
    chaptersLabel: 'Chapters',
    minimizeLabel: 'Minimize bar',
    expandLabel: 'Expand bar',
    sampleQuestions: [
      'Show Zaamin elevation on the 3D map',
      'Explain every feature in Settings step by step',
      'Compare the highest and lowest pastures',
    ],
  },
  uz: {
    menuTitle: 'NURA — Aqlli 3D Yo‘lboshchi',
    menuDesc: 'NURA butun sayt bo‘ylab qisqa va aniq sayr tuzadi hamda ovoz bilan musiqani oldindan tayyorlaydi.',
    startSingleBtn: 'To‘liq NURA Turini Boshlash',
    startSingleSub: 'AI butun sayt bo‘yicha yo‘nalish va ovozni oldindan tayyorlaydi',
    preparing: 'NURA to‘liq sayri, 3D model va ovozlar tayyorlanmoqda…',
    prepStepPlan: 'Saytning barcha bo‘limlari bo‘yicha aniq reja tuzish',
    prepStepModel: '28-qismli 3D NURA robotini yuklash',
    prepStepAudio: 'Barcha ovoz va musiqani oldindan tayyorlash',
    prepReady: 'Hammasi tayyor — NURA uchib chiqmoqda!',
    leavePrompt: 'NURA sayrini yakunlaysizmi?',
    leaveConfirm: 'Chiqish',
    leaveStay: 'Davom etish',
    askBtn: 'NURA’dan so‘rash',
    askPlaceholder: 'Savol bering — sahifani ochib birma-bir ko‘rsataman…',
    askTitle: 'Sayt bo‘yicha savolingiz bormi?',
    endTitle: 'Savolingiz bormi?',
    endSub: 'Istalgan bo‘lim, Sozlamalar detali yoki yaylov hisobini jonli ko‘rsataman.',
    yesQuestion: 'Ha, savolim bor',
    noFinish: 'Yo‘q, tugatish',
    retryQa: 'Qayta urinish',
    lowPowerLabel: 'Yengil 3D',
    musicLabel: 'Musiqa',
    qaPreparing: 'Savolingiz o‘rganilib, jonli ko‘rsatish tayyorlanmoqda…',
    qaAnsweredStatus: 'Saytda ko‘rsatib berildi — yana savol bering.',
    navClickPrefix: 'Ochilmoqda',
    chaptersLabel: 'Bo‘limlar',
    minimizeLabel: 'Kichraytirish',
    expandLabel: 'Ochish',
    sampleQuestions: [
      'Settingdagi barcha detallarni funksiyalarni tushuntirib ber',
      'Eng baland va eng past yaylovni taqqoslab ko‘rsatib ber',
      'Ustyurtda yanvar oyida 20000 qoramolga yem necha kunga yetadi?',
    ],
  },
  ru: {
    menuTitle: 'NURA — Умный 3D-Гид',
    menuDesc: 'NURA проводит краткий обзор всех разделов сайта и заранее подготавливает озвучку и музыку.',
    startSingleBtn: 'Запустить полный тур NURA',
    startSingleSub: 'ИИ планирует маршрут по сайту и заранее готовит озвучку',
    preparing: 'Готовим полный маршрут, 3D-модель NURA и озвучку…',
    prepStepPlan: 'Составление краткого маршрута по всем разделам',
    prepStepModel: 'Загрузка 28-составной 3D-модели NURA',
    prepStepAudio: 'Предварительный синтез речи и музыки',
    prepReady: 'Всё готово — NURA взлетает!',
    leavePrompt: 'Завершить тур с NURA?',
    leaveConfirm: 'Выйти',
    leaveStay: 'Продолжить',
    askBtn: 'Спросить NURA',
    askPlaceholder: 'Задайте вопрос — открою страницу и докажу наглядно…',
    askTitle: 'Есть вопросы по сайту?',
    endTitle: 'Есть вопросы для NURA?',
    endSub: 'Открою любой раздел, настройки или расчёт и покажу на экране.',
    yesQuestion: 'Да, задать вопрос',
    noFinish: 'Нет, завершить',
    retryQa: 'Повторить',
    lowPowerLabel: 'Лайт 3D',
    musicLabel: 'Музыка',
    qaPreparing: 'Готовлю наглядный показ и озвучку…',
    qaAnsweredStatus: 'Показано на странице — задайте следующий вопрос.',
    navClickPrefix: 'Открываю',
    chaptersLabel: 'Разделы',
    minimizeLabel: 'Свернуть',
    expandLabel: 'Развернуть',
    sampleQuestions: [
      'Объясни все функции в настройках шаг за шагом',
      'Сравни самое высокое и самое низкое пастбище',
      'Сколько дней корма для 20000 голов КРС на Устюрте в январе?',
    ],
  },
}

interface AnchorState {
  baseX: number
  baseY: number
  scale: number
  tCx: number
  tCy: number
  hasLaser: boolean
  seedPhase: number
  patrolScale: number
  dockLeft: number
  dockTop: number
  dockRight: number
  dockBottom: number
  dockWidth: number
  vpW: number
  vpH: number
  immediate?: boolean
}

export function DemoTourOverlay({
  active: _active,
  onClose,
  onTourModeChange,
}: {
  active?: boolean
  onClose: () => void
  onTourModeChange?: (tourRunning: boolean) => void
}) {
  void _active
  const { prefs, updatePrefs, t } = usePrefs()
  const lang: Lang = prefs.lang
  const copy = UI_COPY[lang] ?? UI_COPY.en!
  const navigate = useNavigate()
  const location = useLocation()
  const app = useApp()

  const [phase, setPhase] = useState<TourPhase>('confirm')
  const [stops, setStops] = useState<DynamicTourStop[]>([])
  const [stepIdx, setStepIdx] = useState(0)
  const [paused, setPaused] = useState(false)
  const [muted, setMuted] = useState(false)
  const [bgmMuted, setBgmMuted] = useState(!prefs.bgmEnabled)
  const [speaking, setSpeaking] = useState(false)
  const [audioLevel, setAudioLevel] = useState(0)
  const [emotion, setEmotion] = useState<NuraEmotion>('happy')
  const [gesture, setGesture] = useState<NuraGesture>('wave')
  const [titleText, setTitleText] = useState(copy.menuTitle)
  const [captionText, setCaptionText] = useState('')
  const [pressPulseKey, setPressPulseKey] = useState(0)
  const [clickBurstPos, setClickBurstPos] = useState<{ x: number; y: number } | null>(null)
  const [askExitConfirm, setAskExitConfirm] = useState(false)

  // Pre-Tour 100% Asset Preparation Progress State
  const [prepStage, setPrepStage] = useState(0)
  const [prepProgress, setPrepProgress] = useState(0)
  const [prepCounts, setPrepCounts] = useState({ done: 0, total: 7 })
  const [activePlan, setActivePlan] = useState<DynamicTourPlan | null>(null)

  // Q&A visual proof state (ultra-slim dock + collapsible command bar — never blocks content!)
  const [qaInput, setQaInput] = useState('')
  const [lastQuestion, setLastQuestion] = useState('')
  const [qaBusy, setQaBusy] = useState(false)
  const [qaError, setQaError] = useState<string | null>(null)
  const [qaProofMode, setQaProofMode] = useState(false)
  const [qaDrawerOpen, setQaDrawerOpen] = useState(false)
  const [chaptersOpen, setChaptersOpen] = useState(false)
  const [dockMinimized, setDockMinimized] = useState(false)
  const [micListening, setMicListening] = useState(false)
  const mediaRecRef = useRef<MediaRecorder | null>(null)
  const micStreamRef = useRef<MediaStream | null>(null)
  const speechRecRef = useRef<{ stop: () => void } | null>(null)

  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }))
  const [targetRect, setTargetRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const [dockBounds, setDockBounds] = useState<{ left: number; top: number; right: number; bottom: number; width: number }>({
    left: typeof window !== 'undefined' ? Math.max(80, window.innerWidth * 0.5 - 320) : 320,
    top: typeof window !== 'undefined' ? Math.max(200, window.innerHeight - 96) : 704,
    right: typeof window !== 'undefined' ? Math.min(window.innerWidth - 16, window.innerWidth * 0.5 + 360) : 1000,
    bottom: typeof window !== 'undefined' ? window.innerHeight - 12 : 788,
    width: 680,
  })
  const [flightState, setFlightState] = useState<{
    bankX: number
    bankY: number
    speed: number
    flying: boolean
    lookX: number
    lookY: number
  }>({
    bankX: 0,
    bankY: 0,
    speed: 0,
    flying: false,
    lookX: 0.15,
    lookY: -0.05,
  })

  const [approachSide, setApproachSide] = useState<'right' | 'left' | 'top'>('right')
  const [stepSeed, setStepSeed] = useState(1)
  const [navTargeting, setNavTargeting] = useState(false)

  const runSeqRef = useRef(0)
  const pausedRef = useRef(false)
  const mutedRef = useRef(false)
  const bgmMutedRef = useRef(!prefs.bgmEnabled)
  const sfxEnabledRef = useRef(prefs.sfxEnabled)
  const activeSelectorRef = useRef<string | null>(null)
  const forceTargetPosRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const blobUrlsRef = useRef<Record<string, string>>({})
  const ttsAbortRef = useRef<AbortController | null>(null)
  const qaAbortRef = useRef<AbortController | null>(null)
  const prepAbortRef = useRef<AbortController | null>(null)
  const dockRef = useRef<HTMLElement>(null)
  const actorElRef = useRef<HTMLDivElement>(null)
  const laserLineRef = useRef<SVGLineElement>(null)
  const laserDotRef = useRef<SVGCircleElement>(null)
  const appRef = useRef(app)
  const navRef = useRef(navigate)
  const locRef = useRef(location.pathname)

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    appRef.current = app
    navRef.current = navigate
    locRef.current = location.pathname
  }, [app, navigate, location.pathname])

  useEffect(() => {
    pausedRef.current = paused
  }, [paused])

  useEffect(() => {
    mutedRef.current = muted
    tourSfx.setMuted(muted)
  }, [muted])

  useEffect(() => {
    bgmMutedRef.current = bgmMuted
    tourSfx.setBgmMuted(bgmMuted)
  }, [bgmMuted])

  useEffect(() => {
    sfxEnabledRef.current = prefs.sfxEnabled
    tourSfx.setSfxMuted(!prefs.sfxEnabled)
  }, [prefs.sfxEnabled])

  const isTourRunning = phase !== 'confirm'

  useEffect(() => {
    onTourModeChange?.(isTourRunning)
    return () => onTourModeChange?.(false)
  }, [isTourRunning, onTourModeChange])

  const stopAudio = useCallback(() => {
    ttsAbortRef.current?.abort()
    ttsAbortRef.current = null
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.removeAttribute('src')
      audioRef.current.load()
      audioRef.current = null
    }
    tourSfx.duckBgm(false)
    setSpeaking(false)
    setAudioLevel(0)
  }, [])

  const finishTourNow = useCallback(() => {
    runSeqRef.current += 1
    qaAbortRef.current?.abort()
    prepAbortRef.current?.abort()
    stopAudio()
    tourSfx.stopBgm()
    window.dispatchEvent(new CustomEvent('nura:sidebar-hover', { detail: { open: false } }))
    Object.values(blobUrlsRef.current).forEach((u) => URL.revokeObjectURL(u))
    blobUrlsRef.current = {}
    onTourModeChange?.(false)
    onClose()
  }, [onClose, onTourModeChange, stopAudio])

  useEffect(() => {
    return () => {
      runSeqRef.current += 1
      qaAbortRef.current?.abort()
      ttsAbortRef.current?.abort()
      prepAbortRef.current?.abort()
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current = null
      }
      tourSfx.stopBgm()
      void audioCtxRef.current?.close().catch(() => {})
      Object.values(blobUrlsRef.current).forEach((u) => URL.revokeObjectURL(u))
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (qaDrawerOpen || chaptersOpen) {
          setQaDrawerOpen(false)
          setChaptersOpen(false)
          return
        }
        e.preventDefault()
        finishTourNow()
      } else if (e.key === '/' && isTourRunning) {
        const tag = (e.target as HTMLElement | null)?.tagName
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault()
          setDockMinimized(false)
          setChaptersOpen(false)
          setQaDrawerOpen((v) => !v)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [finishTourNow, qaDrawerOpen, chaptersOpen, isTourRunning])

  // Track highlighted DOM element bounding box (or explicit button override during sidebar clicks)
  useEffect(() => {
    let raf = 0
    const syncRect = () => {
      const fPos = forceTargetPosRef.current
      if (fPos) {
        setTargetRect((prev) =>
          prev &&
          Math.abs(prev.left - fPos.left) < 1 &&
          Math.abs(prev.top - fPos.top) < 1 &&
          Math.abs(prev.width - fPos.width) < 1 &&
          Math.abs(prev.height - fPos.height) < 1
            ? prev
            : fPos,
        )
        return
      }
      const sel = activeSelectorRef.current
      if (!sel) {
        setTargetRect((prev) => (prev === null ? prev : null))
        return
      }
      const el = queryFirstMatching(sel)
      if (!el) {
        setTargetRect((prev) => (prev === null ? prev : null))
        return
      }
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) {
        if (r.width > window.innerWidth * 0.92 && r.height > window.innerHeight * 0.85) {
          setTargetRect((prev) => (prev === null ? prev : null))
          return
        }
        setTargetRect((prev) =>
          prev &&
          Math.abs(prev.left - r.left) < 1 &&
          Math.abs(prev.top - r.top) < 1 &&
          Math.abs(prev.width - r.width) < 1 &&
          Math.abs(prev.height - r.height) < 1
            ? prev
            : { left: r.left, top: r.top, width: r.width, height: r.height },
        )
      }
    }
    const tick = () => {
      syncRect()
      raf = requestAnimationFrame(tick)
    }
    if (isTourRunning) raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [isTourRunning, stepIdx, phase])

  const waitForElement = useCallback(async (selector: string, myRun: number, timeoutMs = 4200): Promise<HTMLElement | null> => {
    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
      if (runSeqRef.current !== myRun) return null
      const el = queryFirstMatching(selector)
      if (el) {
        const r = el.getBoundingClientRect()
        if (r.width > 0 || r.height > 0) return el
      }
      await new Promise((r) => window.setTimeout(r, 75))
    }
    return queryFirstMatching(selector)
  }, [])

  const pauseableWait = useCallback(async (ms: number, myRun: number): Promise<boolean> => {
    let elapsed = 0
    const chunk = 85
    while (elapsed < ms) {
      if (runSeqRef.current !== myRun) return false
      await new Promise((r) => window.setTimeout(r, chunk))
      if (!pausedRef.current) elapsed += chunk
    }
    return runSeqRef.current === myRun
  }, [])

  const playClipOrTts = useCallback(
    async (
      clipKey: string | null,
      rawText: string,
      myRun: number,
      hooks?: {
        onAudioStart?: () => void
        onProgress?: (fraction: number) => void
        onAudioEnd?: () => void
      },
      explicitUrl?: string,
    ): Promise<void> => {
      stopAudio()
      if (!rawText.trim() || runSeqRef.current !== myRun) return

      const runSilentPaceClock = async (): Promise<void> => {
        if (runSeqRef.current !== myRun) return
        const words = rawText.trim().split(/\s+/).length
        const totalMs = clampNum(words * 290, 1700, 4200)
        hooks?.onAudioStart?.()
        let elapsed = 0
        const tickMs = 95
        while (elapsed < totalMs) {
          if (runSeqRef.current !== myRun) {
            hooks?.onAudioEnd?.()
            return
          }
          await new Promise((r) => window.setTimeout(r, tickMs))
          if (!pausedRef.current) elapsed += tickMs
          hooks?.onProgress?.(clampNum(elapsed / totalMs, 0, 1))
        }
        hooks?.onAudioEnd?.()
      }

      if (mutedRef.current) {
        await runSilentPaceClock()
        return
      }

      const engine = prefs.ttsEngine || 'edge'
      let srcUrl = explicitUrl || ''
      let tempUrl = false

      // 1) Pre-prepared 100%-ready bundle (scripted beats, Q&A proof steps, ending, farewell -> ZERO TTS generation wait!)
      if (!srcUrl && clipKey && blobUrlsRef.current[clipKey]) {
        srcUrl = blobUrlsRef.current[clipKey]
      }

      // 2) Live /api/tts ONLY for un-prebaked freeform clips; scripted tour stops with clipKey stay 100% pre-baked
      if (!srcUrl && !clipKey) {
        const ac = new AbortController()
        ttsAbortRef.current = ac
        try {
          const r = await fetch(API + '/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ac.signal,
            body: JSON.stringify({
              text: rawText.slice(0, 600),
              lang,
              provider: engine,
              scope: clipKey ? 'static' : 'data',
              allow_fallback: true,
            }),
          })
          if (r.ok) {
            const blob = await r.blob()
            if (blob.size > 0 && runSeqRef.current === myRun && !mutedRef.current) {
              srcUrl = URL.createObjectURL(blob)
              tempUrl = true
            }
          }
        } catch {
          srcUrl = ''
        }
      }

      if (runSeqRef.current !== myRun) {
        if (tempUrl && srcUrl) URL.revokeObjectURL(srcUrl)
        return
      }
      if (mutedRef.current || !srcUrl) {
        if (tempUrl && srcUrl) URL.revokeObjectURL(srcUrl)
        await runSilentPaceClock()
        return
      }

      const playbackResult = await new Promise<'played' | 'blocked'>((resolve) => {
        const a = new Audio(srcUrl)
        a.crossOrigin = 'anonymous'
        audioRef.current = a
        let started = false
        let settled = false

        let srcNode: MediaElementAudioSourceNode | null = null
        let analyser: AnalyserNode | null = null
        let rmsBuf: Uint8Array<ArrayBuffer> | null = null
        try {
          const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
          if (AC) {
            if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
              audioCtxRef.current = new AC()
            }
            const ctx = audioCtxRef.current
            if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
            srcNode = ctx.createMediaElementSource(a)
            analyser = ctx.createAnalyser()
            analyser.fftSize = 256
            rmsBuf = new Uint8Array(analyser.fftSize)
            srcNode.connect(analyser)
            analyser.connect(ctx.destination)
          }
        } catch {
          srcNode = null
          analyser = null
        }

        const fireStartOnce = () => {
          if (started || settled) return
          started = true
          tourSfx.duckBgm(true)
          setSpeaking(true)
          setAudioLevel(0.6)
          hooks?.onAudioStart?.()
        }

        const estTotalMs = clampNum(rawText.trim().split(/\s+/).length * 320, 1800, 6000)
        let phaseT = 0
        let fallbackMs = 0
        const pulseTimer = window.setInterval(() => {
          if (a.paused) {
            setAudioLevel(0)
            return
          }
          if (!started && a.currentTime > 0.01) fireStartOnce()
          fallbackMs += 65
          const frac =
            Number.isFinite(a.duration) && a.duration > 0.1
              ? clampNum(a.currentTime / a.duration, 0, 1)
              : clampNum(fallbackMs / estTotalMs, 0, 1)
          hooks?.onProgress?.(frac)

          if (analyser && rmsBuf) {
            analyser.getByteTimeDomainData(rmsBuf)
            let s = 0
            for (let i = 0; i < rmsBuf.length; i++) {
              const v = (rmsBuf[i] - 128) / 128
              s += v * v
            }
            const rms = Math.min(1, Math.sqrt(s / rmsBuf.length) * 3.8)
            if (rms > 0.03) {
              setAudioLevel(rms)
              return
            }
          }
          phaseT += 0.35
          setAudioLevel(0.45 + Math.abs(Math.sin(phaseT)) * 0.45)
        }, 65)

        const cleanup = (outcome: 'played' | 'blocked') => {
          if (settled) return
          settled = true
          window.clearInterval(pulseTimer)
          try {
            srcNode?.disconnect()
            analyser?.disconnect()
          } catch {
            // ignore
          }
          a.removeEventListener('playing', fireStartOnce)
          a.removeEventListener('ended', onEnded)
          a.removeEventListener('error', onErr)
          if (audioRef.current === a) {
            audioRef.current = null
            tourSfx.duckBgm(false)
            setSpeaking(false)
            setAudioLevel(0)
          }
          if (outcome === 'played') {
            hooks?.onProgress?.(1)
            hooks?.onAudioEnd?.()
          }
          if (tempUrl) URL.revokeObjectURL(srcUrl)
          resolve(outcome)
        }
        const onEnded = () => cleanup('played')
        const onErr = () => cleanup(started ? 'played' : 'blocked')
        a.addEventListener('playing', fireStartOnce, { once: true })
        a.addEventListener('ended', onEnded)
        a.addEventListener('error', onErr)
        a.play().catch(() => cleanup('blocked'))
      })

      if (playbackResult === 'blocked' && runSeqRef.current === myRun) {
        await runSilentPaceClock()
      }
    },
    [lang, prefs.ttsEngine, stopAudio],
  )

  const prepareAllTourAssets = useCallback(
    async (myRun: number): Promise<DynamicTourPlan | null> => {
      prepAbortRef.current?.abort()
      const ac = new AbortController()
      prepAbortRef.current = ac
      const engine = prefs.ttsEngine || 'edge'

      // Stage 1: Autonomous AI route planning + 3D GLB preload in parallel (0% -> 25%)
      setPrepStage(1)
      setPrepProgress(8)

      let recentRoutes: string[] = []
      try {
        recentRoutes = JSON.parse(sessionStorage.getItem(RECENT_ROUTES_KEY) || '[]') as string[]
      } catch {
        recentRoutes = []
      }
      const randSeed = ((Date.now() % 100000) ^ Math.floor(Math.random() * 999983)) + 7

      const pickClientFallback = (): DynamicTourPlan => {
        const pool = CLIENT_FALLBACK_LINES[lang] ?? CLIENT_FALLBACK_LINES.en!
        return pool[randSeed % pool.length]
      }

      const planReq = (async (): Promise<DynamicTourPlan> => {
        const planAc = new AbortController()
        const onOuterAbort = () => planAc.abort()
        ac.signal.addEventListener('abort', onOuterAbort, { once: true })
        const tmr = window.setTimeout(() => planAc.abort(), 22000)
        try {
          const r = await fetch(`${API}/api/tour/plan`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: planAc.signal,
            body: JSON.stringify({
              lang,
              seed: randSeed,
              recent_routes: Array.isArray(recentRoutes) ? recentRoutes.slice(0, 8) : [],
              current_route: locRef.current || '/',
            }),
          })
          if (r.ok) {
            const data = (await r.json()) as Partial<DynamicTourPlan>
            if (Array.isArray(data.stops) && data.stops.length >= 4 && data.ending_line && data.farewell_line) {
              return {
                stops: data.stops,
                ending_line: data.ending_line,
                farewell_line: data.farewell_line,
                source: String(data.source || 'gemini'),
              }
            }
          }
        } catch {
          // fallback below
        } finally {
          window.clearTimeout(tmr)
          ac.signal.removeEventListener('abort', onOuterAbort)
        }
        return pickClientFallback()
      })()

      const [, resolvedPlan] = await Promise.all([preloadNuraModel().catch(() => {}), planReq])
      if (runSeqRef.current !== myRun) return null

      try {
        sessionStorage.setItem(RECENT_ROUTES_KEY, JSON.stringify(resolvedPlan.stops.map((s) => s.route)))
      } catch {
        // ignore
      }

      setActivePlan(resolvedPlan)
      setStops(resolvedPlan.stops)
      setPrepProgress(25)

      // Stage 2: Pre-synthesize 100% of dynamic stop speeches + ending + farewell upfront (25% -> 98%)
      setPrepStage(2)
      const clipItems: { key: string; text: string }[] = [
        ...resolvedPlan.stops.map((st) => ({ key: st.id, text: st.speech })),
        { key: 'ending', text: resolvedPlan.ending_line },
        { key: 'farewell', text: resolvedPlan.farewell_line },
      ]
      const total = clipItems.length
      let done = 0
      setPrepCounts({ done: 0, total })

      const map: Record<string, string> = {}
      const fetchAudioUrl = async (key: string, text: string): Promise<string | null> => {
        for (let attempt = 0; attempt < 2; attempt++) {
          if (runSeqRef.current !== myRun || ac.signal.aborted) return null
          const clipAc = new AbortController()
          const onOuterAbort = () => clipAc.abort()
          ac.signal.addEventListener('abort', onOuterAbort, { once: true })
          const tmr = window.setTimeout(() => clipAc.abort(), 22000)
          try {
            const r = await fetch(`${API}/api/tts`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: clipAc.signal,
              body: JSON.stringify({
                text: text.slice(0, 500),
                lang,
                provider: engine,
                scope: 'static',
                allow_fallback: true,
              }),
            })
            if (r.ok) {
              const b = await r.blob()
              if (b.size > 400) return URL.createObjectURL(b)
            }
          } catch {
            // retry once on transient Edge TTS timeout
          } finally {
            window.clearTimeout(tmr)
            ac.signal.removeEventListener('abort', onOuterAbort)
          }
        }
        if (key === 'ending' || key === 'farewell') {
          const staticEng = engine === 'cheerful' ? 'cheerful' : 'edge'
          try {
            const sr = await fetch(asset(`/audio/nura/${staticEng}/${lang}/${key}.mp3`))
            const ct = (sr.headers.get('content-type') || '').toLowerCase()
            if (sr.ok && !ct.includes('html')) {
              const sb = await sr.blob()
              if (sb.size > 1000) return URL.createObjectURL(sb)
            }
          } catch {
            // continue
          }
        }
        return null
      }

      const concurrency = engine === 'gemini' ? 3 : 6
      let cursor = 0
      const workers = Array.from({ length: Math.min(concurrency, total) }, async () => {
        while (cursor < total) {
          if (runSeqRef.current !== myRun) return
          const item = clipItems[cursor++]
          const u = await fetchAudioUrl(item.key, item.text)
          if (u) map[item.key] = u
          done += 1
          if (runSeqRef.current === myRun) {
            setPrepCounts({ done, total })
            setPrepProgress(25 + Math.round((done / total) * 73))
          }
        }
      })
      await Promise.all(workers)

      if (runSeqRef.current !== myRun) {
        Object.values(map).forEach((u) => URL.revokeObjectURL(u))
        return null
      }

      Object.values(blobUrlsRef.current).forEach((u) => URL.revokeObjectURL(u))
      blobUrlsRef.current = map
      setPrepStage(3)
      setPrepProgress(100)
      await new Promise((r) => window.setTimeout(r, 240))
      return runSeqRef.current === myRun ? resolvedPlan : null
    },
    [lang, prefs.ttsEngine],
  )

  const clickRealNavButton = useCallback(
    async (step: DynamicTourStop, myRun: number) => {
      const targetUrl = step.hub_tab
        ? `${step.route}?tab=${encodeURIComponent(step.hub_tab)}`
        : step.lab_scene
          ? `${step.route}?scene=${encodeURIComponent(step.lab_scene)}`
          : step.route
      if (locRef.current === step.route) {
        if (step.hub_tab || step.lab_scene) {
          navRef.current(targetUrl)
        }
        return
      }

      setTitleText(`${copy.navClickPrefix}: ${step.title}`)
      setNavTargeting(true)
      // Open hover-expand desktop sidebar so user sees NURA pick the labeled button cleanly
      if (window.innerWidth >= 1024) {
        window.dispatchEvent(new CustomEvent('nura:sidebar-hover', { detail: { open: true } }))
        if (!(await pauseableWait(210, myRun))) {
          window.dispatchEvent(new CustomEvent('nura:sidebar-hover', { detail: { open: false } }))
          return
        }
      } else if (!document.querySelector('[data-testid="app-sidebar-mobile"]')) {
        const mobBtn = document.querySelector('[data-testid="mobile-menu-btn"]') as HTMLElement | null
        if (mobBtn) {
          const mr = mobBtn.getBoundingClientRect()
          forceTargetPosRef.current = { left: mr.left, top: mr.top, width: mr.width, height: mr.height }
          setGesture('fly')
          tourSfx.playFlyWhoosh(0.35)
          if (!(await pauseableWait(260, myRun))) return
          setGesture('press')
          setPressPulseKey((k) => k + 1)
          setClickBurstPos({ x: mr.left + mr.width / 2, y: mr.top + mr.height / 2 })
          tourSfx.playButtonPress()
          mobBtn.click()
          if (!(await pauseableWait(280, myRun))) return
        }
      }

      const navSelector =
        window.innerWidth < 1024
          ? `[data-testid="app-sidebar-mobile"] [data-testid="${step.nav_testid}"], [data-testid="${step.nav_testid}"]`
          : `[data-testid="app-sidebar"] [data-testid="${step.nav_testid}"], [data-testid="${step.nav_testid}"]`

      const navEl = await waitForElement(navSelector, myRun, 1800)
      if (runSeqRef.current !== myRun) {
        window.dispatchEvent(new CustomEvent('nura:sidebar-hover', { detail: { open: false } }))
        return
      }

      if (navEl) {
        const scroller = navEl.closest('.sidebar-scroll') as HTMLElement | null
        if (scroller) {
          const sr = scroller.getBoundingClientRect()
          const nr = navEl.getBoundingClientRect()
          if (nr.top < sr.top || nr.bottom > sr.bottom) {
            scroller.scrollTop += nr.top < sr.top ? nr.top - sr.top - 8 : nr.bottom - sr.bottom + 8
          }
        }
        const r = navEl.getBoundingClientRect()
        if (r.width > 0 && r.height > 0) {
          forceTargetPosRef.current = { left: r.left, top: r.top, width: r.width, height: r.height }
          setGesture('fly')
          setEmotion('pointing')
          tourSfx.playFlyWhoosh(0.42)
          if (!(await pauseableWait(360, myRun))) {
            window.dispatchEvent(new CustomEvent('nura:sidebar-hover', { detail: { open: false } }))
            return
          }

          tourSfx.playLaserLock()
          setGesture('press')
          setPressPulseKey((k) => k + 1)
          setClickBurstPos({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
          tourSfx.playButtonPress()
          navEl.click()
          window.scrollTo({ top: 0, behavior: 'auto' })
          if (!(await pauseableWait(240, myRun))) {
            window.dispatchEvent(new CustomEvent('nura:sidebar-hover', { detail: { open: false } }))
            return
          }
        } else {
          navEl.click()
          window.scrollTo({ top: 0, behavior: 'auto' })
        }
      }

      window.dispatchEvent(new CustomEvent('nura:sidebar-hover', { detail: { open: false } }))
      forceTargetPosRef.current = null
      setNavTargeting(false)
      setClickBurstPos(null)
      if (locRef.current !== step.route || step.hub_tab || step.lab_scene) {
        navRef.current(targetUrl)
        window.scrollTo({ top: 0, behavior: 'auto' })
      }
    },
    [copy.navClickPrefix, pauseableWait, waitForElement],
  )

  const executeChoreographedStep = useCallback(
    async (step: DynamicTourStop, clipKey: string | null, explicitAudioUrl: string | undefined, myRun: number) => {
      if (!step || runSeqRef.current !== myRun) return

      const pid = step.pasture_id || 'nuratau_piedmont'
      const matchedZone = appRef.current.index?.pastures.find((p) => p.id === pid)
      const zoneCenter = step.center ?? matchedZone?.center

      appRef.current.selectPasture(pid, step.route === '/map')
      appRef.current.setMonthIndex(clampNum(step.month_index ?? 4, 0, 11))
      if (step.compare_target_id) {
        appRef.current.setCompareTargetId(step.compare_target_id)
      }
      if (step.livestock_type) {
        appRef.current.setLivestockType(step.livestock_type)
      }
      if (step.route === '/planner') {
        appRef.current.setHeadCount(qaProofMode || step.id.startsWith('qa_') || (step.head_count ?? 350) > 1000 ? step.head_count || 350 : 350)
      }

      await clickRealNavButton(step, myRun)
      if (runSeqRef.current !== myRun) return

      if (step.route === '/map') {
        await waitForElement('[data-testid="btn-map-layers-box"], [data-testid="pasture-panel"]', myRun, 4000)
        if (!(await pauseableWait(220, myRun))) return
        window.dispatchEvent(new CustomEvent('nura:map-panel', { detail: { open: true } }))
        if (!(await pauseableWait(120, myRun))) return
        window.dispatchEvent(
          new CustomEvent('nura:map-action', {
            detail: {
              mode: step.map_mode || (zoneCenter ? 'focus_zone' : 'firms'),
              pastureId: pid,
              monthIndex: clampNum(step.month_index ?? 4, 0, 11),
              livestockType: step.livestock_type || 'sheep_goat',
              headCount: step.head_count || 350,
              lon: zoneCenter?.[0],
              lat: zoneCenter?.[1],
              zoom: step.map_mode === 'firms' ? 5.5 : 11.4,
              pitch: 62,
              terrain3d: true,
            },
          }),
        )
      }

      setTitleText(step.title)
      setCaptionText(plainSpeechText(step.speech))
      setEmotion('happy')
      setGesture('fly')
      activeSelectorRef.current = step.target_selector
      forceTargetPosRef.current = null

      const primaryEl = await waitForElement(step.target_selector, myRun, 4400)
      if (runSeqRef.current !== myRun) return

      if (primaryEl) {
        const pr = primaryEl.getBoundingClientRect()
        if (pr.top < 78 || pr.bottom > window.innerHeight - 90) {
          scrollTargetIntoSafeView(primaryEl, 'auto')
        }
        if (!(await pauseableWait(180, myRun))) return
      }

      let midDone = false
      const triggerMidAction = () => {
        if (midDone || runSeqRef.current !== myRun) return
        midDone = true
        const act = step.action_type
        if (act === 'select_row' && step.route === '/conditions') {
          const btn = document.querySelector('.condition-table tbody tr th button') as HTMLElement | null
          btn?.focus({ preventScroll: true })
          tourSfx.playSliderTick()
        } else if (act === 'slide_herd' && step.route === '/planner') {
          appRef.current.setHeadCount(step.head_count || 600)
          tourSfx.playSliderTick()
        } else if (act === 'click_compare' && step.route === '/compare') {
          const sortBtn = document.querySelector('[data-testid="compare-page"] .segmented button:nth-child(2)') as HTMLElement | null
          if (sortBtn) {
            sortBtn.click()
            tourSfx.playButtonPress()
          }
        } else if (act === 'vision_scan' && step.route === '/vision') {
          window.dispatchEvent(new CustomEvent('nura:vision-action'))
          tourSfx.playButtonPress()
        } else if (act === 'step_360' && step.route === '/field') {
          window.dispatchEvent(new CustomEvent('nura:pano-action', { detail: { deltaDeg: 75 } }))
        } else if (act === 'lab_inspect' && step.route === '/lab') {
          window.dispatchEvent(new CustomEvent('nura:lab-action', { detail: { mode: step.lab_scene || 'soil_storm' } }))
        }

        // Shift gaze/laser smoothly to secondary element halfway through speech, unless locked onto zone metric
        if (step.secondary_selector && step.map_mode !== 'focus_zone') {
          const sec = queryFirstMatching(step.secondary_selector)
          if (sec) {
            activeSelectorRef.current = step.secondary_selector
            scrollTargetIntoSafeView(sec, prefs.reduceMotion ? 'auto' : 'smooth')
            setGesture((prev) => (prev === 'point' ? 'emphasize' : 'point'))
            tourSfx.playSliderTick()
          }
        }
      }

      const primaryGesture: NuraGesture =
        step.action_type === 'slide_herd'
          ? 'slide'
          : step.action_type === 'vision_scan' || step.action_type === 'click_compare' || step.action_type === 'toggle_map_layer'
            ? 'press'
            : 'point'

      await playClipOrTts(
        clipKey,
        step.speech,
        myRun,
        {
          onAudioStart: () => {
            if (runSeqRef.current !== myRun) return
            setEmotion(step.emotion || 'pointing')
            setGesture(primaryGesture)
            tourSfx.playLaserLock()
            if (step.action_type === 'vision_scan' || step.action_type === 'click_compare' || step.action_type === 'toggle_map_layer') {
              setPressPulseKey((k) => k + 1)
              tourSfx.playButtonPress()
            }
          },
          onProgress: (frac) => {
            if (frac >= 0.45 && !midDone) triggerMidAction()
          },
          onAudioEnd: () => {
            if (runSeqRef.current !== myRun) return
            setGesture('idle')
            setEmotion('happy')
          },
        },
        explicitAudioUrl,
      )
      if (runSeqRef.current !== myRun) return
      setGesture('idle')
      setEmotion('happy')
      await pauseableWait(650, myRun)
    },
    [clickRealNavButton, pauseableWait, playClipOrTts, prefs.reduceMotion, qaProofMode, waitForElement],
  )

  const executeStep = useCallback(
    async (idx: number, planStops: DynamicTourStop[], planObj: DynamicTourPlan, myRun: number) => {
      const step = planStops[idx]
      if (!step || runSeqRef.current !== myRun) return
      setStepIdx(idx)
      setApproachSide((['right', 'left', 'top'] as const)[(idx + Math.floor(Math.random() * 3)) % 3])
      setStepSeed(idx * 1.7 + Math.random() * 3.1)
      void planObj
      await executeChoreographedStep(step, step.id, undefined, myRun)
    },
    [executeChoreographedStep],
  )

  const runTourFromIndex = useCallback(
    async (startIdx: number, planObj: DynamicTourPlan) => {
      const myRun = ++runSeqRef.current
      const planStops = planObj.stops
      setPaused(false)
      pausedRef.current = false
      setQaProofMode(false)
      setStops(planStops)
      setPhase('touring')

      for (let i = startIdx; i < planStops.length; i++) {
        if (runSeqRef.current !== myRun) return
        await executeStep(i, planStops, planObj, myRun)
        while (pausedRef.current && runSeqRef.current === myRun) {
          await new Promise((r) => window.setTimeout(r, 120))
        }
      }
      if (runSeqRef.current !== myRun) return
      activeSelectorRef.current = null
      forceTargetPosRef.current = null
      setTargetRect(null)
      setPhase('ending')
      setTitleText(copy.endTitle)
      setCaptionText(planObj.ending_line || copy.endSub)
      setEmotion('happy')
      setGesture('waiting')
      await playClipOrTts('ending', planObj.ending_line || copy.endTitle, myRun)
    },
    [copy.endSub, copy.endTitle, executeStep, playClipOrTts],
  )

  const handleStartDynamicTour = async () => {
    tourSfx.unlock()
    tourSfx.setSfxMuted(!prefs.sfxEnabled || mutedRef.current)
    tourSfx.setBgmMuted(!prefs.bgmEnabled || mutedRef.current || bgmMutedRef.current)
    const myRun = ++runSeqRef.current
    setPhase('preparing')
    setPrepStage(1)
    setPrepProgress(4)
    setPrepCounts({ done: 0, total: 7 })
    setEmotion('thinking')
    setGesture('reading')
    setTitleText(copy.preparing)
    setCaptionText('')

    const plan = await prepareAllTourAssets(myRun)
    if (!plan || runSeqRef.current !== myRun) return
    if (prefs.bgmEnabled && !mutedRef.current && !bgmMutedRef.current) {
      void tourSfx.startBgm()
    }
    tourSfx.playEntranceChime()
    void runTourFromIndex(0, plan)
  }

  const handleToggleMute = () => {
    const next = !muted
    setMuted(next)
    mutedRef.current = next
    tourSfx.setMuted(next)
    if (next) stopAudio()
  }

  const handleToggleBgm = () => {
    const nextMuted = !bgmMuted
    setBgmMuted(nextMuted)
    bgmMutedRef.current = nextMuted
    tourSfx.setBgmMuted(nextMuted)
    updatePrefs({ bgmEnabled: !nextMuted })
    if (!nextMuted && isTourRunning && !mutedRef.current) {
      void tourSfx.startBgm()
    }
  }

  const handleFinishWithFarewell = async () => {
    const myRun = ++runSeqRef.current
    const byeMsg = activePlan?.farewell_line || copy.endTitle
    setPhase('farewell')
    setEmotion('wink')
    setGesture('farewell')
    setTitleText(byeMsg)
    setCaptionText(byeMsg)
    tourSfx.playFarewellFlyOff()
    await playClipOrTts('farewell', byeMsg, myRun)
    await new Promise((r) => window.setTimeout(r, 420))
    if (runSeqRef.current === myRun) finishTourNow()
  }

  // Visual Show-and-Prove Q&A (opens exact page/zone, points laser & speaks in sync — no bloated text chat wall!)
  const handleAskQuestion = async (forcedQ?: string) => {
    const q = (forcedQ ?? qaInput).trim()
    if (!q || qaBusy) return

    const myRun = ++runSeqRef.current
    stopAudio()
    qaAbortRef.current?.abort()
    const ac = new AbortController()
    qaAbortRef.current = ac

    setLastQuestion(q)
    setQaInput('')
    setQaError(null)
    setQaProofMode(true)
    setQaDrawerOpen(false)
    setChaptersOpen(false)
    setDockMinimized(false)
    setQaBusy(true)
    setPhase('answering')
    setEmotion('thinking')
    setGesture('reading')
    setTitleText(q)
    setCaptionText(copy.qaPreparing)

    const tempUrls: string[] = []
    try {
      const a = appRef.current
      const r = await fetch(`${API}/api/tour/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ac.signal,
        body: JSON.stringify({
          question: q,
          lang,
          current_route: locRef.current || '/',
          selected_pasture: a.selectedId,
          month_index: a.monthIndex,
          livestock_type: a.livestockType,
          head_count: a.headCount,
        }),
      })
      if (!r.ok) throw new Error(`NURA Answer HTTP ${r.status}`)
      const data = (await r.json()) as {
        ok?: boolean
        steps?: DynamicTourStop[]
        summary_line?: string
      }
      if (ac.signal.aborted || runSeqRef.current !== myRun) return
      const proofSteps = Array.isArray(data.steps) ? data.steps : []
      if (proofSteps.length === 0) throw new Error('No visual proof steps returned.')

      // Pre-bake TTS audio for all proof steps upfront so NURA never pauses mid-gesture
      const engine = prefs.ttsEngine || 'edge'
      const audioUrls = await Promise.all(
        proofSteps.map(async (ps) => {
          try {
            const tr = await fetch(`${API}/api/tts`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: ac.signal,
              body: JSON.stringify({
                text: ps.speech.slice(0, 500),
                lang,
                provider: engine,
                scope: 'data',
                allow_fallback: true,
              }),
            })
            if (tr.ok) {
              const b = await tr.blob()
              if (b.size > 400) {
                const u = URL.createObjectURL(b)
                tempUrls.push(u)
                return u
              }
            }
          } catch {
            // graceful fallback to pace clock
          }
          return undefined
        }),
      )
      if (ac.signal.aborted || runSeqRef.current !== myRun) {
        tempUrls.forEach((u) => URL.revokeObjectURL(u))
        return
      }

      setStops(proofSteps)
      setStepIdx(0)
      setQaBusy(false)
      for (let i = 0; i < proofSteps.length; i++) {
        if (runSeqRef.current !== myRun) break
        setStepIdx(i)
        await executeChoreographedStep(proofSteps[i], null, audioUrls[i], myRun)
      }

      if (runSeqRef.current === myRun) {
        setEmotion('happy')
        setGesture('waiting')
        setCaptionText(plainSpeechText(data.summary_line || proofSteps[proofSteps.length - 1].speech) || copy.qaAnsweredStatus)
      }
    } catch (e) {
      if (ac.signal.aborted || (e as Error).name === 'AbortError') {
        if (runSeqRef.current === myRun) setQaBusy(false)
        return
      }
      if (runSeqRef.current === myRun) {
        const msg = (e as Error).message || 'AI error'
        setQaBusy(false)
        setQaError(msg)
        setEmotion('thinking')
        setGesture('waiting')
        setCaptionText(msg)
      }
    } finally {
      tempUrls.forEach((u) => URL.revokeObjectURL(u))
    }
  }

  const stopQaMicStreams = useCallback(() => {
    try {
      mediaRecRef.current?.stop()
    } catch {
      // ignore
    }
    mediaRecRef.current = null
    try {
      speechRecRef.current?.stop()
    } catch {
      // ignore
    }
    speechRecRef.current = null
    micStreamRef.current?.getTracks().forEach((tr) => tr.stop())
    micStreamRef.current = null
    setMicListening(false)
  }, [])

  useEffect(() => () => stopQaMicStreams(), [stopQaMicStreams])

  const toggleQaMic = async () => {
    if (qaBusy) return
    if (micListening) {
      stopQaMicStreams()
      return
    }
    setQaError(null)
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        micStreamRef.current = stream
        const chunks: BlobPart[] = []
        const rec = new MediaRecorder(stream)
        mediaRecRef.current = rec
        setMicListening(true)
        setEmotion('listening')
        setGesture('listening')
        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data)
        }
        rec.onstop = async () => {
          stream.getTracks().forEach((tr) => tr.stop())
          micStreamRef.current = null
          mediaRecRef.current = null
          setMicListening(false)
          const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' })
          if (blob.size < 250) return
          const fd = new FormData()
          fd.append('audio', blob, 'nura_question.webm')
          fd.append('lang', lang)
          try {
            const sr = await fetch(`${API}/api/stt`, { method: 'POST', body: fd })
            if (sr.ok) {
              const sd = (await sr.json()) as { text?: string }
              const spoken = (sd.text || '').trim()
              if (spoken) {
                void handleAskQuestion(spoken)
                return
              }
            }
          } catch {
            // fallback error shown below
          }
          setQaError(t('nura.micError'))
        }
        rec.start()
        return
      } catch {
        // Fall through to Web SpeechRecognition if microphone / MediaRecorder fails
      }
    }
    type SpeechRecCtor = new () => {
      lang: string
      interimResults: boolean
      onresult: (ev: { results: { [k: number]: { [k: number]: { transcript: string } } } }) => void
      onerror: () => void
      onend: () => void
      start: () => void
      stop: () => void
    }
    const win = window as unknown as { SpeechRecognition?: SpeechRecCtor; webkitSpeechRecognition?: SpeechRecCtor }
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition
    if (SR) {
      const sr = new SR()
      speechRecRef.current = sr
      sr.lang = lang === 'uz' ? 'uz-UZ' : lang === 'ru' ? 'ru-RU' : 'en-US'
      sr.interimResults = false
      sr.onresult = (ev) => {
        const spoken = (ev.results?.[0]?.[0]?.transcript || '').trim()
        setMicListening(false)
        if (spoken) void handleAskQuestion(spoken)
      }
      sr.onerror = () => {
        setMicListening(false)
        setQaError(t('nura.micError'))
      }
      sr.onend = () => setMicListening(false)
      setMicListening(true)
      setEmotion('listening')
      sr.start()
      return
    }
    setQaError(t('nura.micError'))
  }

  const isMobileVp = viewport.w < 720
  const avatarW = isMobileVp ? 144 : 205
  const avatarH = isMobileVp ? 166 : 235

  useEffect(() => {
    const el = dockRef.current
    if (!el) return
    const syncDock = () => {
      const r = el.getBoundingClientRect()
      if (r.width > 0) setDockBounds({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width })
    }
    syncDock()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncDock) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [phase, stops.length, captionText, qaProofMode, qaDrawerOpen, chaptersOpen, dockMinimized, viewport.w, viewport.h])

  const anchorState = useMemo<AnchorState>(() => {
    const dLeft = dockBounds.left
    const dTop = dockBounds.top
    const dRight = dockBounds.right
    const dBottom = dockBounds.bottom
    const dWidth = dockBounds.width
    const isProofFlight = phase === 'touring' || (phase === 'answering' && qaProofMode)

    if (phase === 'farewell') {
      return {
        baseX: viewport.w + 90,
        baseY: -160,
        scale: 0.72,
        tCx: viewport.w + 40,
        tCy: 60,
        hasLaser: false,
        seedPhase: 0,
        patrolScale: 0,
        dockLeft: dLeft,
        dockTop: dTop,
        dockRight: dRight,
        dockBottom: dBottom,
        dockWidth: dWidth,
        vpW: viewport.w,
        vpH: viewport.h,
      }
    }

    if (isProofFlight && targetRect) {
      const rightRoomX = targetRect.left + targetRect.width + 18
      const leftRoomX = targetRect.left - avatarW - 18
      let x = rightRoomX
      if (approachSide === 'left' && leftRoomX >= 10) {
        x = leftRoomX
      } else if (rightRoomX + avatarW > viewport.w - 10) {
        x = leftRoomX >= 10 ? leftRoomX : clampNum(targetRect.left + targetRect.width / 2 - avatarW / 2, 10, viewport.w - avatarW - 10)
      }
      const effH = Math.min(targetRect.height, 250)
      const tCx = targetRect.left + targetRect.width / 2
      const tCy = clampNum(targetRect.top + effH / 2, 66, viewport.h - 40)
      const overlapsDockX = x + avatarW > dLeft - 10 && x < dRight + 10
      const dockAtTop = dTop < viewport.h * 0.4
      const minSafeY = overlapsDockX && dockAtTop ? Math.max(66, dBottom + 10) : 64
      const maxSafeY = overlapsDockX && !dockAtTop ? Math.max(minSafeY, dTop - avatarH - 12) : viewport.h - avatarH - 16
      let y = clampNum(tCy - avatarH / 2, minSafeY, maxSafeY)
      if (approachSide === 'top' && targetRect.top > avatarH + 80) {
        y = clampNum(targetRect.top - avatarH - 8, minSafeY, maxSafeY)
      }
      return {
        baseX: x,
        baseY: y,
        scale: 1,
        tCx,
        tCy,
        hasLaser: gesture === 'point' || gesture === 'press' || gesture === 'slide' || gesture === 'scroll' || gesture === 'emphasize' || gesture === 'fly',
        seedPhase: stepSeed,
        patrolScale: navTargeting ? 0.25 : 0.85,
        dockLeft: dLeft,
        dockTop: dTop,
        dockRight: dRight,
        dockBottom: dBottom,
        dockWidth: dWidth,
        vpW: viewport.w,
        vpH: viewport.h,
      }
    }

    if (phase === 'touring') {
      const safeRight = dLeft > avatarW + 30 ? dLeft - avatarW - 18 : viewport.w - avatarW - 14
      return {
        baseX: clampNum(viewport.w * 0.22, 14, Math.max(14, safeRight)),
        baseY: clampNum(viewport.h * 0.26, 68, Math.max(72, viewport.h - avatarH - 170)),
        scale: 1,
        tCx: viewport.w * 0.5,
        tCy: viewport.h * 0.45,
        hasLaser: false,
        seedPhase: stepSeed,
        patrolScale: 1,
        dockLeft: dLeft,
        dockTop: dTop,
        dockRight: dRight,
        dockBottom: dBottom,
        dockWidth: dWidth,
        vpW: viewport.w,
        vpH: viewport.h,
      }
    }

    // Hover cleanly beside or above compact centered dock when waiting / ending
    const roomAbove = dTop - avatarH - 10
    if (roomAbove >= 66) {
      return {
        baseX: clampNum(viewport.w - avatarW - 22, 12, viewport.w - avatarW - 12),
        baseY: clampNum(roomAbove - 24, 68, Math.max(70, viewport.h - avatarH - 120)),
        scale: 0.96,
        tCx: dLeft + dWidth * 0.5,
        tCy: dTop + 20,
        hasLaser: false,
        seedPhase: 0.7,
        patrolScale: 0.35,
        dockLeft: dLeft,
        dockTop: dTop,
        dockRight: dRight,
        dockBottom: dBottom,
        dockWidth: dWidth,
        vpW: viewport.w,
        vpH: viewport.h,
      }
    }
    return {
      baseX: Math.max(12, viewport.w - avatarW - 18),
      baseY: clampNum(viewport.h - avatarH - 120, 68, viewport.h - avatarH - 16),
      scale: 0.94,
      tCx: dLeft + 24,
      tCy: dTop + 30,
      hasLaser: false,
      seedPhase: 0.7,
      patrolScale: 0.28,
      dockLeft: dLeft,
      dockTop: dTop,
      dockRight: dRight,
      dockBottom: dBottom,
      dockWidth: dWidth,
      vpW: viewport.w,
      vpH: viewport.h,
    }
  }, [
    approachSide,
    avatarH,
    avatarW,
    dockBounds.bottom,
    dockBounds.left,
    dockBounds.right,
    dockBounds.top,
    dockBounds.width,
    gesture,
    navTargeting,
    phase,
    qaProofMode,
    stepSeed,
    targetRect,
    viewport.h,
    viewport.w,
  ])

  const anchorRef = useRef(anchorState)
  const motionPrefsRef = useRef({ reduce: prefs.reduceMotion, lowPower: prefs.nuraLowPower })
  const actorPhysRef = useRef({
    x: Math.max(40, viewport.w - 300),
    y: 76,
    vx: 0,
    vy: 0,
    scale: 0.55,
  })
  useEffect(() => {
    anchorRef.current = anchorState
  }, [anchorState])
  useEffect(() => {
    motionPrefsRef.current = { reduce: prefs.reduceMotion, lowPower: prefs.nuraLowPower }
  }, [prefs.reduceMotion, prefs.nuraLowPower])

  // Continuous 60 FPS Living Organic Flight + 3D Banking Loop (never freezes static while speaking!)
  useEffect(() => {
    if (phase === 'confirm' || phase === 'preparing') return
    let raf = 0
    let lastTs = performance.now()
    let lastReactSync = 0
    const low = motionPrefsRef.current

    const stepLoop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000))
      lastTs = now
      const a = anchorRef.current
      const phys = actorPhysRef.current
      const calm = low.reduce || phase === 'farewell'

      // Smooth figure-8 organic flight sweep around active target so NURA continuously lives & moves!
      const tSec = now * 0.001 + a.seedPhase
      const ampX = calm ? 0 : 42 * a.patrolScale
      const ampY = calm ? 0 : 22 * a.patrolScale
      const driftX = Math.sin(tSec * 1.15) * ampX + Math.cos(tSec * 0.57) * (ampX * 0.38)
      const driftY = Math.sin(tSec * 2.15 + 0.8) * ampY

      const desiredX = clampNum(a.baseX + driftX, 8, a.vpW - avatarW - 8)
      const overlapsDockX = desiredX + avatarW > a.dockLeft - 8 && desiredX < a.dockRight + 8
      const dockAtTop = a.dockTop < a.vpH * 0.4
      const minSafeY = phase === 'farewell' ? -220 : overlapsDockX && dockAtTop ? Math.max(66, a.dockBottom + 10) : 62
      const maxSafeY = overlapsDockX && !dockAtTop ? Math.max(minSafeY, a.dockTop - avatarH - 10) : a.vpH - avatarH - 12
      const desiredY = clampNum(a.baseY + driftY, minSafeY, maxSafeY)

      if (calm && phase !== 'farewell') {
        phys.x = desiredX
        phys.y = desiredY
        phys.vx = 0
        phys.vy = 0
      } else {
        const stiffness = 13.5
        const damping = 6.2
        const ax = (desiredX - phys.x) * stiffness - phys.vx * damping
        const ay = (desiredY - phys.y) * stiffness - phys.vy * damping
        phys.vx += ax * dt
        phys.vy += ay * dt
        phys.x += phys.vx * dt
        phys.y += phys.vy * dt
      }
      if (phase !== 'farewell') {
        phys.x = clampNum(phys.x, 6, a.vpW - avatarW - 6)
        phys.y = clampNum(phys.y, 58, Math.max(66, a.vpH - avatarH * 0.85))
      }
      phys.scale += (a.scale - phys.scale) * Math.min(1, dt * 8)

      if (actorElRef.current) {
        actorElRef.current.style.transform = `translate3d(${phys.x.toFixed(1)}px, ${phys.y.toFixed(1)}px, 0) scale(${phys.scale.toFixed(3)})`
      }

      const nCx = phys.x + avatarW * 0.5
      const handX = a.tCx < nCx ? phys.x + avatarW * 0.22 : phys.x + avatarW * 0.78
      const handY = phys.y + avatarH * 0.52
      if (laserLineRef.current) {
        laserLineRef.current.setAttribute('x1', handX.toFixed(1))
        laserLineRef.current.setAttribute('y1', handY.toFixed(1))
        laserLineRef.current.setAttribute('x2', a.tCx.toFixed(1))
        laserLineRef.current.setAttribute('y2', a.tCy.toFixed(1))
      }
      if (laserDotRef.current) {
        laserDotRef.current.setAttribute('cx', a.tCx.toFixed(1))
        laserDotRef.current.setAttribute('cy', a.tCy.toFixed(1))
      }

      if (now - lastReactSync > 85) {
        lastReactSync = now
        const spd = Math.hypot(phys.vx, phys.vy)
        setFlightState({
          bankX: clampNum(phys.vx / 260, -1, 1),
          bankY: clampNum(phys.vy / 260, -1, 1),
          speed: clampNum(spd / 320, 0.12, 1),
          flying: spd > 135,
          lookX: clampNum((a.tCx - nCx) / 260, -1, 1),
          lookY: clampNum(-(a.tCy - (phys.y + avatarH * 0.35)) / 260, -1, 1),
        })
      }

      raf = requestAnimationFrame(stepLoop)
    }

    raf = requestAnimationFrame(stepLoop)
    return () => cancelAnimationFrame(raf)
  }, [avatarH, avatarW, phase])

  const lowPowerActive = prefs.nuraLowPower || prefs.reduceMotion
  const friendlyVoiceLabel = getFriendlyVoiceName(prefs.ttsEngine, lang)

  // 1. SINGLE-BUTTON Welcome Modal
  if (phase === 'confirm') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={copy.menuTitle}
        data-testid="tour-confirm-modal"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9990,
          background: 'rgba(6, 12, 18, 0.72)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16,
        }}
      >
        <motion.div
          className="surface-card"
          initial={{ opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
          style={{
            width: '100%',
            maxWidth: 490,
            padding: 22,
            borderRadius: 18,
            border: '1px solid var(--border-strong)',
            background: 'var(--bg-surface)',
            position: 'relative',
          }}
        >
          <button
            type="button"
            data-testid="btn-tour-cancel"
            onClick={finishTourNow}
            aria-label={copy.leaveConfirm}
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: 4,
            }}
          >
            <X size={18} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
            <div style={{ flexShrink: 0 }}>
              <NuraRobot3D
                emotion="happy"
                gesture="wave"
                speaking={false}
                lowPower={lowPowerActive}
                reducedMotion={prefs.reduceMotion}
                width={126}
                height={142}
              />
            </div>
            <div>
              <span className="eyebrow" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Sparkles size={12} /> AgroPulse Uzbekistan
              </span>
              <h2 style={{ margin: '4px 0', fontSize: '1.18rem' }}>{copy.menuTitle}</h2>
              <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>{copy.menuDesc}</p>
            </div>
          </div>

          {/* ONLY ONE Start Tour Button */}
          <button
            type="button"
            className="btn-primary"
            data-testid="btn-tour-confirm-start"
            onClick={() => void handleStartDynamicTour()}
            style={{ width: '100%', justifyContent: 'space-between', padding: '14px 16px', textAlign: 'left', borderRadius: 12 }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>{copy.startSingleBtn}</div>
              <div style={{ fontSize: '0.76rem', opacity: 0.9, marginTop: 2 }}>{copy.startSingleSub}</div>
            </div>
            <Play size={18} />
          </button>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={prefs.nuraLowPower}
                onChange={(e) => updatePrefs({ nuraLowPower: e.target.checked })}
              />
              {copy.lowPowerLabel}
            </label>
            <div style={{ display: 'inline-flex', gap: 6 }}>
              <button
                type="button"
                onClick={handleToggleBgm}
                className="btn-secondary"
                style={{ padding: '4px 9px', fontSize: '0.73rem', opacity: bgmMuted ? 0.55 : 1 }}
              >
                <Music2 size={12} /> {copy.musicLabel}
              </button>
              <button type="button" onClick={handleToggleMute} className="btn-secondary" style={{ padding: '4px 9px', fontSize: '0.73rem' }}>
                {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    )
  }

  // 2. Full-Screen 100% Pre-Tour AI Route + Model + Speech Loader
  if (phase === 'preparing') {
    const checklist = [
      { idx: 1, text: copy.prepStepPlan, done: prepStage > 1 },
      { idx: 2, text: copy.prepStepModel, done: prepStage > 1 },
      { idx: 3, text: `${copy.prepStepAudio} (${prepCounts.done}/${prepCounts.total})`, done: prepStage >= 3 },
    ]
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={copy.preparing}
        data-testid="tour-preparing-loader"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9992,
          background: 'rgba(6, 12, 18, 0.84)',
          backdropFilter: 'blur(12px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16,
        }}
      >
        <div
          className="surface-card"
          style={{
            width: '100%',
            maxWidth: 480,
            padding: 24,
            borderRadius: 18,
            border: '1px solid var(--border-strong)',
            background: 'var(--bg-surface)',
            position: 'relative',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
          }}
        >
          <button
            type="button"
            data-testid="btn-tour-cancel"
            onClick={finishTourNow}
            aria-label={copy.leaveConfirm}
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: 4,
            }}
          >
            <X size={18} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
            <div style={{ flexShrink: 0 }}>
              <NuraRobot3D
                emotion="thinking"
                gesture="reading"
                speaking={false}
                lowPower={lowPowerActive}
                reducedMotion={prefs.reduceMotion}
                width={118}
                height={132}
              />
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: '0.68rem',
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--sky)',
                  background: 'rgba(56, 189, 248, 0.12)',
                  padding: '2px 8px',
                  borderRadius: 999,
                  marginBottom: 6,
                }}
              >
                <Volume2 size={11} /> {friendlyVoiceLabel}
              </span>
              <h2 style={{ margin: '0 0 6px', fontSize: '1.05rem', lineHeight: 1.3 }}>
                {prepStage >= 3 ? copy.prepReady : copy.preparing}
              </h2>
              <div style={{ fontSize: '0.8rem', fontFamily: 'var(--font-mono)', color: 'var(--meadow)', fontWeight: 700 }}>
                {prepProgress}%
              </div>
            </div>
          </div>

          <div
            style={{
              height: 8,
              width: '100%',
              borderRadius: 999,
              background: 'rgba(255, 255, 255, 0.08)',
              overflow: 'hidden',
              marginBottom: 14,
            }}
          >
            <div
              style={{
                width: `${prepProgress}%`,
                height: '100%',
                borderRadius: 999,
                background: 'linear-gradient(90deg, #38bdf8, #34d399)',
                transition: 'width 180ms ease-out',
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: '0.78rem' }}>
            {checklist.map((item) => {
              const activeStep = !item.done && (item.idx <= 2 ? prepStage === 1 : prepStage === 2)
              return (
                <div
                  key={item.idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    color: item.done ? 'var(--meadow)' : activeStep ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  <span
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: 999,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.66rem',
                      fontWeight: 700,
                      background: item.done ? 'rgba(52, 211, 153, 0.2)' : 'rgba(255, 255, 255, 0.08)',
                    }}
                  >
                    {item.done ? '✓' : item.idx}
                  </span>
                  <span>{item.text}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  const effGesture: NuraGesture = flightState.flying && (phase === 'touring' || qaProofMode) ? 'fly' : gesture
  const showLaser = (phase === 'touring' || (phase === 'answering' && qaProofMode)) && Boolean(targetRect) && anchorState.hasLaser
  const ringTop = targetRect ? Math.max(66, targetRect.top - 6) : 0
  const ringBottom = targetRect ? Math.min(viewport.h - 12, targetRect.top + targetRect.height + 6) : 0
  const ringHeight = targetRect ? Math.max(24, ringBottom - ringTop) : 0
  const dockAtTop =
    location.pathname === '/map' ||
    Boolean(
      targetRect &&
        targetRect.height < viewport.h * 0.52 &&
        targetRect.top + targetRect.height > viewport.h - 115 &&
        targetRect.top > 140,
    )
  const showQaDrawer = !dockMinimized && (qaDrawerOpen || phase === 'ending' || (phase === 'answering' && !qaProofMode && !qaBusy) || Boolean(qaError))

  return (
    <>
      {phase === 'touring' && (
        <div
          data-testid="tour-click-guard"
          aria-hidden="true"
          onClick={() => setAskExitConfirm(true)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 30,
            background: 'transparent',
            pointerEvents: 'auto',
          }}
        />
      )}

      {/* Viewport-clamped target highlight ring (strictly below fixed top navbar z-index: 40) */}
      {targetRect && ringBottom > ringTop + 12 && (
        <div
          data-testid="nura-target-halo"
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: Math.max(4, targetRect.left - 6),
            top: ringTop,
            width: Math.min(viewport.w - 8, targetRect.width + 12),
            height: ringHeight,
            borderRadius: 12,
            border: '2px solid var(--meadow)',
            boxShadow: '0 0 0 3px rgba(47, 184, 128, 0.18)',
            pointerEvents: 'none',
            zIndex: 35,
            transition: 'opacity 140ms ease',
          }}
        />
      )}

      {/* Free-Flying 3D NURA Viewport Stage + Real-Time 60fps Laser & Click Burst */}
      <div
        data-testid="nura-floating-stage"
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 9986,
          overflow: 'hidden',
        }}
      >
        {showLaser && targetRect && (
          <svg
            width={viewport.w}
            height={viewport.h}
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
          >
            <defs>
              <linearGradient id="nuraLaserBeam" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#34d399" stopOpacity="0.45" />
              </linearGradient>
            </defs>
            <line
              ref={laserLineRef}
              x1={anchorState.baseX + avatarW * 0.5}
              y1={anchorState.baseY + avatarH * 0.52}
              x2={anchorState.tCx}
              y2={anchorState.tCy}
              stroke="url(#nuraLaserBeam)"
              strokeWidth="2"
              strokeDasharray="6 5"
              strokeLinecap="round"
            />
            <circle ref={laserDotRef} cx={anchorState.tCx} cy={anchorState.tCy} r="6" fill="#34d399" fillOpacity="0.88" />
            {(gesture === 'press' || gesture === 'slide' || gesture === 'scroll') && !prefs.reduceMotion && (
              <motion.circle
                key={pressPulseKey}
                cx={clickBurstPos ? clickBurstPos.x : anchorState.tCx}
                cy={clickBurstPos ? clickBurstPos.y : anchorState.tCy}
                initial={{ r: 8, opacity: 0.95 }}
                animate={{ r: 36, opacity: 0 }}
                transition={{ duration: 0.85, ease: 'easeOut' }}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2.4"
              />
            )}
          </svg>
        )}

        <div
          ref={actorElRef}
          data-testid="nura-flying-actor"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: avatarW,
            height: avatarH,
            pointerEvents: 'none',
            willChange: 'transform',
            transform: 'translate3d(100px, -240px, 0) scale(0.75)',
          }}
        >
          <NuraRobot3D
            emotion={emotion}
            gesture={effGesture}
            speaking={speaking}
            bankX={flightState.bankX}
            bankY={flightState.bankY}
            flightSpeed={flightState.speed}
            lookX={flightState.lookX}
            lookY={flightState.lookY}
            audioLevel={audioLevel}
            lowPower={lowPowerActive}
            reducedMotion={prefs.reduceMotion}
            width={avatarW}
            height={avatarH}
          />
        </div>
      </div>

      {askExitConfirm && (
        <div
          role="alertdialog"
          style={{
            position: 'fixed',
            top: 72,
            right: 16,
            zIndex: 9995,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            borderRadius: 12,
            padding: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            boxShadow: '0 12px 32px rgba(0,0,0,0.4)',
          }}
        >
          <span style={{ fontSize: '0.82rem' }}>{copy.leavePrompt}</span>
          <button type="button" className="btn-primary" style={{ padding: '5px 10px', fontSize: '0.76rem' }} onClick={finishTourNow}>
            {copy.leaveConfirm}
          </button>
          <button type="button" className="btn-secondary" style={{ padding: '5px 10px', fontSize: '0.76rem' }} onClick={() => setAskExitConfirm(false)}>
            {copy.leaveStay}
          </button>
        </div>
      )}

      {/* Ultra-Slim Floating NURA Control Bar + Collapsible Popovers (zero content obstruction!) */}
      {dockMinimized ? (
        <aside
          ref={dockRef}
          aria-label="NURA Guided Tour and Q&A"
          data-testid="nura-tour-dock"
          style={{
            position: 'fixed',
            right: 14,
            bottom: 14,
            zIndex: 9985,
            borderRadius: 999,
            background: 'rgba(13, 21, 30, 0.94)',
            border: '1px solid var(--border-strong)',
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.45)',
            backdropFilter: 'blur(12px)',
            padding: '6px 12px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            color: 'var(--text-primary)',
          }}
        >
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--meadow)', flexShrink: 0 }} />
          <span style={{ fontSize: '0.73rem', fontFamily: 'var(--font-mono)', fontWeight: 700, whiteSpace: 'nowrap' }}>
            NURA · {stops.length > 0 ? `${stepIdx + 1}/${stops.length}` : phase.toUpperCase()}
          </span>
          <button
            type="button"
            data-testid="tour-minimize-btn"
            title={copy.expandLabel}
            aria-label={copy.expandLabel}
            onClick={() => setDockMinimized(false)}
            className="btn-secondary"
            style={{ padding: '4px 6px' }}
          >
            <Maximize2 size={12} />
          </button>
          <button
            type="button"
            data-testid="tour-exit-btn"
            onClick={finishTourNow}
            className="btn-secondary"
            style={{ padding: '4px 6px' }}
            aria-label={copy.leaveConfirm}
          >
            <X size={12} />
          </button>
        </aside>
      ) : (
        <aside
          ref={dockRef}
          aria-label="NURA Guided Tour and Q&A"
          data-testid="nura-tour-dock"
          style={{
            position: 'fixed',
            left: isMobileVp ? 10 : location.pathname === '/map' ? 'calc(50% + 160px)' : 'calc(50% + 28px)',
            transform: isMobileVp ? 'none' : 'translateX(-50%)',
            top: dockAtTop ? 66 : 'auto',
            bottom: dockAtTop ? 'auto' : 12,
            zIndex: 9985,
            width: isMobileVp
              ? 'calc(100vw - 20px)'
              : location.pathname === '/map'
                ? 'min(560px, calc(100vw - 440px))'
                : 'min(700px, calc(100vw - 130px))',
            borderRadius: 14,
            background: 'rgba(13, 21, 30, 0.92)',
            border: '1px solid var(--border-strong)',
            boxShadow: '0 16px 42px rgba(0, 0, 0, 0.5)',
            backdropFilter: 'blur(14px)',
            color: 'var(--text-primary)',
            overflow: 'visible',
          }}
        >
          {/* Popover 1: Chapters List (opened on click of Chapters pill, never permanently cluttering screen) */}
          {chaptersOpen && stops.length > 0 && (
            <div
              data-testid="nura-chapters-popover"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                ...(dockAtTop ? { top: 'calc(100% + 8px)' } : { bottom: 'calc(100% + 8px)' }),
                transformOrigin: dockAtTop ? 'top center' : 'bottom center',
                borderRadius: 12,
                background: 'rgba(13, 21, 30, 0.96)',
                border: '1px solid var(--border-strong)',
                boxShadow: '0 18px 42px rgba(0, 0, 0, 0.55)',
                backdropFilter: 'blur(14px)',
                padding: '9px 10px',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 5,
                zIndex: 9988,
              }}
            >
              {stops.map((st, idx) => {
                const activeStop = idx === stepIdx && phase === 'touring'
                return (
                  <button
                    key={st.id}
                    type="button"
                    data-testid={`tour-chapter-${idx}`}
                    data-route={st.route}
                    onClick={() => {
                      setChaptersOpen(false)
                      if (activePlan) void runTourFromIndex(idx, activePlan)
                    }}
                    style={{
                      padding: '4px 9px',
                      fontSize: '0.69rem',
                      borderRadius: 999,
                      border: '1px solid var(--border-subtle)',
                      background: activeStop ? 'var(--meadow)' : 'rgba(255,255,255,0.06)',
                      color: activeStop ? '#06130c' : 'var(--text-secondary)',
                      fontWeight: activeStop ? 700 : 500,
                      cursor: 'pointer',
                    }}
                  >
                    {idx + 1}. {st.title.split(' ').slice(0, 2).join(' ')}
                  </button>
                )
              })}
            </div>
          )}

          {/* Popover 2: Floating Command-Bar Q&A Drawer (hidden during touring unless opened via Ask NURA or '/') */}
          {showQaDrawer && (
            <div
              data-testid="nura-qa-box"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                ...(dockAtTop ? { top: 'calc(100% + 8px)' } : { bottom: 'calc(100% + 8px)' }),
                transformOrigin: dockAtTop ? 'top center' : 'bottom center',
                borderRadius: 13,
                background: 'rgba(13, 21, 30, 0.97)',
                border: '1px solid var(--border-strong)',
                boxShadow: '0 20px 48px rgba(0, 0, 0, 0.58)',
                backdropFilter: 'blur(16px)',
                padding: '10px 12px',
                zIndex: 9989,
              }}
            >
              {phase === 'ending' && (
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <button
                    type="button"
                    data-testid="btn-tour-yes-qa"
                    className="btn-primary"
                    style={{ flex: 1, fontSize: '0.76rem', padding: '6px 10px' }}
                    onClick={() => {
                      setQaProofMode(false)
                      setQaDrawerOpen(true)
                      setPhase('answering')
                      setEmotion('listening')
                      setGesture('listening')
                      setTitleText(copy.askTitle)
                    }}
                  >
                    {copy.yesQuestion}
                  </button>
                  <button
                    type="button"
                    data-testid="btn-tour-no-finish"
                    className="btn-secondary"
                    style={{ flex: 1, fontSize: '0.76rem', padding: '6px 10px' }}
                    onClick={() => void handleFinishWithFarewell()}
                  >
                    {copy.noFinish}
                  </button>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{copy.askTitle}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {qaError && lastQuestion && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '2px 8px', fontSize: '0.68rem' }}
                      onClick={() => void handleAskQuestion(lastQuestion)}
                    >
                      {copy.retryQa}
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Close prompt"
                    onClick={() => setQaDrawerOpen(false)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: 2,
                      display: 'inline-flex',
                    }}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>

              {!qaBusy && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 8 }}>
                  {copy.sampleQuestions.map((sq) => (
                    <button
                      key={sq}
                      type="button"
                      onClick={() => void handleAskQuestion(sq)}
                      style={{
                        fontSize: '0.68rem',
                        padding: '3px 8px',
                        borderRadius: 999,
                        border: '1px solid var(--border-subtle)',
                        background: 'rgba(255,255,255,0.05)',
                        color: 'var(--text-secondary)',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      {sq}
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void handleAskQuestion()
                }}
                style={{ display: 'flex', gap: 6 }}
              >
                <input
                  type="text"
                  data-testid="nura-qa-input"
                  value={qaInput}
                  onFocus={() => {
                    if (!qaBusy) {
                      setEmotion('listening')
                      setGesture('listening')
                    }
                  }}
                  onChange={(e) => {
                    setQaInput(e.target.value)
                    if (!qaBusy) {
                      setEmotion('listening')
                      setGesture('listening')
                    }
                  }}
                  placeholder={copy.askPlaceholder}
                  disabled={qaBusy}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '6px 9px',
                    borderRadius: 8,
                    border: '1px solid var(--border-strong)',
                    background: 'var(--bg-deep)',
                    color: 'var(--text-primary)',
                    fontSize: '0.78rem',
                  }}
                />
                <button
                  type="button"
                  data-testid="nura-qa-mic"
                  className="btn-secondary"
                  onClick={() => void toggleQaMic()}
                  disabled={qaBusy}
                  title={micListening ? t('nura.micListening') : t('nura.mic')}
                  aria-label={micListening ? t('nura.micListening') : t('nura.mic')}
                  style={{
                    padding: '6px 8px',
                    fontSize: '0.76rem',
                    borderColor: micListening ? '#f87171' : 'var(--border-strong)',
                    background: micListening ? 'rgba(239,68,68,0.22)' : 'rgba(255,255,255,0.05)',
                    color: micListening ? '#fecaca' : '#6ee7b7',
                  }}
                >
                  {micListening ? <MicOff size={13} /> : <Mic size={13} />}
                </button>
                <button
                  type="submit"
                  data-testid="nura-qa-send"
                  className="btn-primary"
                  disabled={qaBusy || !qaInput.trim()}
                  style={{ padding: '6px 10px', fontSize: '0.76rem' }}
                >
                  <Send size={13} />
                </button>
              </form>
            </div>
          )}

          {/* Top 2px glowing step progress bar */}
          <div style={{ height: 2, background: 'rgba(255,255,255,0.08)', borderRadius: '14px 14px 0 0', overflow: 'hidden' }}>
            <div
              style={{
                width: `${stops.length > 0 ? Math.round(((stepIdx + 1) / stops.length) * 100) : 100}%`,
                height: '100%',
                background: 'linear-gradient(90deg, var(--meadow), #38bdf8)',
                transition: 'width 240ms cubic-bezier(0.23, 1, 0.32, 1)',
              }}
            />
          </div>

          <div style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--meadow)', flexShrink: 0 }} />
                <span style={{ fontSize: '0.67rem', fontFamily: 'var(--font-mono)', color: 'var(--meadow)', textTransform: 'uppercase', flexShrink: 0 }}>
                  NURA · {stops.length > 0 ? `${stepIdx + 1}/${stops.length}` : phase.toUpperCase()}
                </span>
                <span style={{ fontWeight: 700, fontSize: '0.84rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {titleText}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                {phase === 'touring' && (
                  <>
                    <button
                      type="button"
                      data-testid="tour-pause-btn"
                      className="btn-secondary"
                      style={{ padding: '4px 6px' }}
                      onClick={() => setPaused((p) => !p)}
                      aria-label={paused ? 'Resume' : 'Pause'}
                    >
                      {paused ? <Play size={12} /> : <Pause size={12} />}
                    </button>
                    <button
                      type="button"
                      data-testid="tour-prev-btn"
                      className="btn-secondary"
                      style={{ padding: '4px 6px' }}
                      disabled={stepIdx <= 0 || !activePlan}
                      onClick={() => activePlan && void runTourFromIndex(Math.max(0, stepIdx - 1), activePlan)}
                      aria-label="Previous stop"
                    >
                      <ChevronLeft size={12} />
                    </button>
                    <button
                      type="button"
                      data-testid="tour-next-btn"
                      className="btn-secondary"
                      style={{ padding: '4px 6px' }}
                      disabled={!activePlan}
                      onClick={() => activePlan && void runTourFromIndex(stepIdx + 1, activePlan)}
                      aria-label="Next stop"
                    >
                      <ChevronRight size={12} />
                    </button>
                    <button
                      type="button"
                      data-testid="tour-replay-btn"
                      className="btn-secondary"
                      style={{ padding: '4px 6px' }}
                      disabled={!activePlan}
                      onClick={() => activePlan && void runTourFromIndex(stepIdx, activePlan)}
                      aria-label="Replay step"
                    >
                      <RotateCcw size={12} />
                    </button>
                  </>
                )}

                {stops.length > 0 && (
                  <button
                    type="button"
                    data-testid="tour-chapters-btn"
                    title={copy.chaptersLabel}
                    aria-label={copy.chaptersLabel}
                    aria-expanded={chaptersOpen}
                    onClick={() => {
                      setQaDrawerOpen(false)
                      setChaptersOpen((v) => !v)
                    }}
                    className="btn-secondary"
                    style={{
                      padding: '4px 7px',
                      fontSize: '0.69rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      borderColor: chaptersOpen ? 'var(--meadow)' : undefined,
                    }}
                  >
                    <List size={12} />
                    {chaptersOpen ? <ChevronDown size={11} /> : <ChevronUp size={11} />}
                  </button>
                )}

                <button
                  type="button"
                  data-testid="tour-ask-btn"
                  className="btn-primary"
                  style={{ padding: '4px 9px', fontSize: '0.72rem' }}
                  onClick={() => {
                    setChaptersOpen(false)
                    if (phase === 'touring') {
                      runSeqRef.current += 1
                      stopAudio()
                      setQaProofMode(false)
                      setPhase('answering')
                      setEmotion('listening')
                      setGesture('listening')
                      setTitleText(copy.askTitle)
                      setCaptionText(copy.endSub)
                    }
                    setQaDrawerOpen((v) => !v)
                  }}
                >
                  <MessageCircleQuestion size={12} /> {copy.askBtn}
                </button>

                <button
                  type="button"
                  title={copy.lowPowerLabel}
                  onClick={() => updatePrefs({ nuraLowPower: !prefs.nuraLowPower })}
                  className="btn-secondary"
                  style={{ padding: '4px 6px' }}
                  aria-label={copy.lowPowerLabel}
                >
                  <Cpu size={12} />
                </button>
                <button
                  type="button"
                  data-testid="tour-bgm-btn"
                  title={copy.musicLabel}
                  onClick={handleToggleBgm}
                  className="btn-secondary"
                  style={{ padding: '4px 6px', opacity: bgmMuted ? 0.5 : 1 }}
                  aria-label="Toggle tour music"
                >
                  <Music2 size={12} color={bgmMuted ? undefined : 'var(--meadow)'} />
                </button>
                <button
                  type="button"
                  data-testid="tour-mute-btn"
                  onClick={handleToggleMute}
                  className="btn-secondary"
                  style={{ padding: '4px 6px' }}
                  aria-label="Mute or unmute NURA"
                >
                  {muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                </button>
                <button
                  type="button"
                  data-testid="tour-minimize-btn"
                  title={copy.minimizeLabel}
                  aria-label={copy.minimizeLabel}
                  onClick={() => {
                    setQaDrawerOpen(false)
                    setChaptersOpen(false)
                    setDockMinimized(true)
                  }}
                  className="btn-secondary"
                  style={{ padding: '4px 6px' }}
                >
                  <Minimize2 size={12} />
                </button>
                <button
                  type="button"
                  data-testid="tour-exit-btn"
                  onClick={finishTourNow}
                  className="btn-secondary"
                  style={{ padding: '4px 6px' }}
                  aria-label={copy.leaveConfirm}
                >
                  <X size={12} />
                </button>
              </div>
            </div>

            {captionText && (
              <div
                data-testid="nura-caption-text"
                style={{
                  fontSize: '0.76rem',
                  color: qaError ? '#fca5a5' : 'var(--text-secondary)',
                  lineHeight: 1.38,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {plainSpeechText(captionText)}
              </div>
            )}
          </div>
        </aside>
      )}
    </>
  )
}
