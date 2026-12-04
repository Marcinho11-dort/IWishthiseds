export type Lang = 'en' | 'uz' | 'ru' | 'kaa'

export const MONTHS_I18N: Record<Lang, readonly string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  uz: ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyn', 'Iyl', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'],
  ru: ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'],
  kaa: ['Yan', 'Feb', 'Mar', 'Apr', 'May', 'Iyun', 'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'],
}

export const AI_STARTER_PROMPTS: Record<Lang, readonly string[]> = {
  en: [
    'Calculate rotational grazing schedule for 450 sheep in Zaamin',
    'Check live NASA FIRMS wildfire risk & THI heat stress in Kyzylkum',
    'Estimate Verra VM0032 carbon credits for 2,000 ha in Zaamin',
    'Compare Zaamin Sub-Alpine vs Bukhara Karakul in a table',
    'Open Pasture Vision Doctor',
    'Open Field 360° panorama in Nuratau',
  ],
  uz: [
    'Zomin yaylovida 450 qo‘y uchun rotatsiya rejasini hisobla',
    'Qizilqumda jonli NASA FIRMS yong‘in va issiqlik (THI) xavfini tekshir',
    'Zomin uchun 2,000 ga Verra VM0032 uglerod kreditini hisobla',
    'Zomin va Buxoro Qorako‘l yaylovlarini jadvalda taqqosla',
    'Pasture Vision Doctor sahifasini och',
    'Nurota 360° fotopanoramasiga kir',
  ],
  ru: [
    'Рассчитай ротационный выпас для 450 овец в Заамине',
    'Проверь радар пожаров NASA FIRMS и тепловой стресс THI в Кызылкуме',
    'Рассчитай углеродные кредиты Verra VM0032 на 2000 га в Заамине',
    'Сравни Заамин и Бухарский Каракуль в виде таблицы',
    'Открой Pasture Vision Doctor',
    'Открой 360° панораму Нуратау',
  ],
  kaa: [
    'Zamın jaylawında 450 qoy ushın aylamalı jaydırıw kestesin esapla',
    'Qızılqumda NASA FIRMS órt qáwpin hám ıssılıq stresin tekser',
    'Zamın ushın 2 000 gektarǵa karbon kreditlerin esapla',
    'Zamın menen Buxara Qaraqólin salıstır',
    'Pasture Vision Doctor betin ash',
    'Núratawda 360° panorama ash',
  ],
}

import { EN_DICT } from './locales/en'
import { UZ_DICT } from './locales/uz'
import { RU_DICT } from './locales/ru'
import { KAA_DICT } from './locales/kaa'

export const DICT: Record<Lang, Record<string, string>> = {
  en: EN_DICT,
  uz: UZ_DICT,
  ru: RU_DICT,
  kaa: KAA_DICT,
}

export function translate(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  let out = DICT[lang]?.[key] ?? DICT.en[key] ?? key
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      out = out.replaceAll(`{${k}}`, String(v))
    }
  }
  return out
}

export function monthLabel(lang: Lang, index: number): string {
  const arr = MONTHS_I18N[lang] ?? MONTHS_I18N.en
  return arr[((index % 12) + 12) % 12]
}

