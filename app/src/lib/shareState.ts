import type { Lang } from './i18n'
import type { LivestockType, RoleMode } from './api'

export interface SharedView {
  pastureId: string
  monthIndex: number
  compareTargetId: string
  livestockType: LivestockType
  headCount: number
  role: RoleMode
  lang: Lang
}

const LANGS: Lang[] = ['en', 'uz', 'ru', 'kaa']
const LIVESTOCK_TYPES: LivestockType[] = ['sheep_goat', 'cattle', 'horse']

export function readSharedView(search: string): Partial<SharedView> | null {
  const params = new URLSearchParams(search)
  if (params.get('share') !== '1') return null

  const view: Partial<SharedView> = {}
  const pastureId = params.get('pasture')
  const compareTargetId = params.get('compare')
  const monthIndex = params.has('month') ? Number(params.get('month')) : Number.NaN
  const headCount = Number(params.get('heads'))
  const livestockType = params.get('livestock')
  const role = params.get('role')
  const lang = params.get('lang')

  if (pastureId && /^[a-z0-9_-]{1,64}$/i.test(pastureId)) view.pastureId = pastureId
  if (compareTargetId && /^[a-z0-9_-]{1,64}$/i.test(compareTargetId)) view.compareTargetId = compareTargetId
  if (Number.isInteger(monthIndex) && monthIndex >= 0 && monthIndex <= 11) view.monthIndex = monthIndex
  if (Number.isInteger(headCount) && headCount >= 10 && headCount <= 25000) view.headCount = headCount
  if (LIVESTOCK_TYPES.includes(livestockType as LivestockType)) view.livestockType = livestockType as LivestockType
  if (role === 'ministry' || role === 'pastoralist') view.role = role
  if (LANGS.includes(lang as Lang)) view.lang = lang as Lang

  return view
}

export function createSharedViewUrl(
  currentUrl: string,
  view: SharedView,
): string {
  const url = new URL(currentUrl)
  url.searchParams.set('share', '1')
  url.searchParams.set('pasture', view.pastureId)
  url.searchParams.set('month', String(view.monthIndex))
  url.searchParams.set('compare', view.compareTargetId)
  url.searchParams.set('livestock', view.livestockType)
  url.searchParams.set('heads', String(view.headCount))
  url.searchParams.set('role', view.role)
  url.searchParams.set('lang', view.lang)
  return url.toString()
}
