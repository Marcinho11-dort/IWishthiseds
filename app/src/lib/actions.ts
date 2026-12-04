import type { NavigateFunction } from 'react-router-dom'
import type { FieldMode, LivestockType } from './api'
import { exportPasturePassport } from './passport'

type AppHandle = ReturnType<typeof import('./store').useApp>

export async function executeUiAction(
  app: AppHandle,
  nav: NavigateFunction,
  name: string,
  args: Record<string, unknown>,
): Promise<{ ok: boolean; summary?: string; error?: string; message?: string }> {
  try {
    switch (name) {
      case 'navigate': {
        const path = String(args.path || '/')
        nav(path)
        return { ok: true, summary: `Navigated to ${String(args.route || path)}.` }
      }
      case 'focusPasture': {
        const pid = String(args.pasture ?? '')
        if (!pid) return { ok: false, error: 'missing_pasture', message: 'Pasture ID missing.' }
        if (typeof args.month_index === 'number') app.setMonthIndex(args.month_index)
        app.selectPasture(pid, true)
        if (args.open_map !== false) nav('/map')
        return { ok: true, summary: `Focused on ${pid}.` }
      }
      case 'openLabScene': {
        const pid = String(args.pasture ?? '')
        if (pid) app.selectPasture(pid, false)
        const scene = String(args.scene ?? 'soil')
        nav(`/lab?scene=${encodeURIComponent(scene)}`)
        return { ok: true, summary: `Opened 3D Lab (${scene}) for ${pid || app.selectedId}.` }
      }
      case 'openHubTab': {
        const pid = String(args.pasture ?? '')
        if (pid) app.selectPasture(pid, false)
        const tab = String(args.tab ?? 'carbon')
        nav(`/hub?tab=${encodeURIComponent(tab)}`)
        return { ok: true, summary: `Opened Climate & Herd Hub (${tab}) for ${pid || app.selectedId}.` }
      }
      case 'openConditions': {
        const pid = String(args.pasture ?? app.selectedId)
        app.selectPasture(pid, false)
        if (typeof args.month_index === 'number') app.setMonthIndex(args.month_index)
        nav('/conditions')
        return { ok: true, summary: `Opened Pasture Conditions for ${pid}.` }
      }
      case 'openVisionView': {
        const pid = String(args.pasture ?? '')
        if (pid) app.selectPasture(pid, false)
        const view = String(args.view ?? 'original')
        nav(`/vision?view=${encodeURIComponent(view)}`)
        return { ok: true, summary: `Opened Vision Doctor (${view} view).` }
      }
      case 'inspectWaterSource': {
        const pid = String(args.pasture ?? app.selectedId)
        app.selectPasture(pid, true)
        if (!window.location.pathname.startsWith('/conditions')) {
          nav('/map')
        }
        return { ok: true, summary: `Focused water source telemetry for ${pid}.` }
      }
      case 'openFieldView': {
        const pid = String(args.pasture ?? app.selectedId)
        const mode = (args.mode as FieldMode) === 'challenge' ? 'challenge' : 'roam'
        app.selectPasture(pid, false)
        app.setFieldMode(mode)
        nav('/field')
        return { ok: true, summary: `Opened 360° Field View (${mode}) for ${pid}.` }
      }
      case 'simulateGrazing':
      case 'calculateEconomics': {
        const pid = String(args.pasture ?? app.selectedId)
        const lt = (args.livestock_type as LivestockType) || 'sheep_goat'
        const heads = Number(args.head_count ?? 350)
        if (typeof args.month_index === 'number') app.setMonthIndex(args.month_index)
        app.setLivestockType(lt)
        app.setHeadCount(heads)
        app.selectPasture(pid, false)
        if (args.open_planner || name === 'calculateEconomics') nav('/planner')
        return { ok: true, summary: `Updated ${name} for ${heads} ${lt} in ${pid}.` }
      }
      case 'comparePastures': {
        const pa = String(args.pasture_a ?? '')
        const pb = String(args.pasture_b ?? '')
        if (!pa || !pb) return { ok: false, error: 'missing_targets', message: 'Need two pastures.' }
        if (typeof args.month_index === 'number') app.setMonthIndex(args.month_index)
        app.selectPasture(pa, false)
        app.setCompareTargetId(pb)
        nav('/compare')
        return { ok: true, summary: `Opened Compare page (${pa} vs ${pb}).` }
      }
      case 'setSeasonMonth': {
        const mi = Number(args.month_index ?? 4)
        app.setPlayingSeason(false)
        app.setMonthIndex(mi)
        return { ok: true, summary: `Switched month to ${String(args.month_label ?? mi)}.` }
      }
      case 'setRoleMode': {
        const r = args.role === 'ministry' ? 'ministry' : 'pastoralist'
        app.setRole(r)
        return { ok: true, summary: `Switched view perspective to ${r}.` }
      }
      case 'exportPassport': {
        if (!app.selectedDetail) return { ok: false, error: 'no_selection', message: 'No pasture selected.' }
        const fmt = args.format === 'md' ? 'md' : 'html'
        const msg = exportPasturePassport(fmt, app.selectedDetail, app.simulation, app.soilWeather)
        return { ok: true, summary: msg }
      }
      default:
        return { ok: false, error: 'unsupported_ui_action', message: `Unsupported UI action: ${name}` }
    }
  } catch (e) {
    return { ok: false, error: 'action_failed', message: (e as Error).message }
  }
}
