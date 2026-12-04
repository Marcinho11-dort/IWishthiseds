import type { PastureSnapshot, SimulationResult, SoilWeatherResult } from './api'
import type { Lang } from './i18n'

function escHtml(v: string | number | null | undefined): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const MONTHS_BY_LANG: Record<Lang, string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  ru: ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'],
  uz: ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyun', 'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'],
  kaa: ['Yan', 'Feb', 'Mar', 'Apr', 'May', 'Iyun', 'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'],
}

const PDF_LABELS: Partial<Record<
  Lang,
  {
    demoBadge: string
    realBadge: string
    printReady: string
    printBtn: string
    area: string
    elevSlope: string
    soilMoist: string
    unavailable: string
    sec1: string
    sec2: string
    activeHerd: string
    notSim: string
    safeWindow: string
    fullDays: string
    hoursShort: string
    nearestWater: string
    noWater: string
    dryWaterAlert: string
    noSchedule: string
    footerMethod: string
    synthesizedNotice: string
  }
>> = {
  en: {
    demoBadge: 'Demo Baseline Report (Synthetic Reference Dataset)',
    realBadge: 'Survey Rangeland Assessment Report',
    printReady: 'Print / PDF Report Ready',
    printBtn: 'Print / Save PDF',
    area: 'Monitored Area',
    elevSlope: 'Elevation & Slope',
    soilMoist: 'Live Topsoil Moisture',
    unavailable: 'Unavailable / Offline',
    sec1: '1. Annual Vegetation Phenology Curve (12-Month NDVI)',
    sec2: '2. Rotational Carrying Capacity Schedule (45% Proper-Use Root Protection)',
    activeHerd: 'Active Herd',
    notSim: 'Not simulated',
    safeWindow: 'Safe Grazing Window',
    fullDays: 'full days',
    hoursShort: 'h exact',
    nearestWater: 'Water Assessment',
    noWater: 'No verified water source data recorded',
    dryWaterAlert: 'DRY / Non-potable — do not route herd here',
    noSchedule: 'Zero paddocks reach 1 full grazing day under current stocking pressure.',
    footerMethod: 'Sources: Open-Meteo Soil/Weather, AWS Terrarium DEM, MODIS/Sentinel Baseline',
    synthesizedNotice: 'Contains synthesized or default reference fields — see provenance below.',
  },
  ru: {
    demoBadge: 'Демо-отчёт (учебная базовая модель, не полевой акт)',
    realBadge: 'Отчёт оценки пастбища (загруженные данные)',
    printReady: 'Отчёт готов к печати / PDF',
    printBtn: 'Печать / Сохранить PDF',
    area: 'Площадь зоны',
    elevSlope: 'Высота и уклон',
    soilMoist: 'Влажность почвы (0–7 см)',
    unavailable: 'Нет данных / Офлайн',
    sec1: '1. Годовая кривая вегетации (12-месячный NDVI)',
    sec2: '2. График ротационного выпаса (коэффициент использования 45%)',
    activeHerd: 'Стадо',
    notSim: 'Не рассчитано',
    safeWindow: 'Безопасный срок выпаса',
    fullDays: 'полн. дн.',
    hoursShort: 'ч точно',
    nearestWater: 'Оценка водопоя',
    noWater: 'Нет подтверждённых данных о водопое — проверьте на месте',
    dryWaterAlert: 'ПЕРЕСОХ / непригоден — не использовать для водопоя',
    noSchedule: 'Ни один загон не обеспечивает 1 полного дня при текущей нагрузке.',
    footerMethod: 'Источники: Open-Meteo, AWS Terrarium DEM, MODIS/Sentinel',
    synthesizedNotice: 'Содержит синтезированные или базовые расчётные поля — см. происхождение данных.',
  },
  uz: {
    demoBadge: 'Demo hisobot (namunaviy model — rasmiy dala akti emas)',
    realBadge: 'Yuklangan yaylov tekshiruvi hisoboti',
    printReady: 'Hisobot chop etish / PDF uchun tayyor',
    printBtn: 'Chop etish / PDF saqlash',
    area: 'Kuzatilayotgan maydon',
    elevSlope: 'Balandlik va qiyalik',
    soilMoist: 'Tuproq namligi (0–7 sm)',
    unavailable: 'Ma’lumot yo‘q / Oflayn',
    sec1: '1. Yillik o‘simlik dinamikasi (12 oylik NDVI)',
    sec2: '2. Navbatli o‘tlatish jadvali (45% ildiz saqlash mezoni)',
    activeHerd: 'Poda tarkibi',
    notSim: 'Hisoblanmagan',
    safeWindow: 'Xavfsiz o‘tlatish muddati',
    fullDays: 'to‘liq kun',
    hoursShort: 'soat aniq',
    nearestWater: 'Suv manbai holati',
    noWater: 'Tasdiqlangan suv manbai ma’lumoti yo‘q — joyida tekshiring',
    dryWaterAlert: 'QURIGAN / ichishga yaroqsiz — tavsiya etilmaydi',
    noSchedule: 'Joriy poda yuklamasida birorta uchastka 1 to‘liq kunga yetmaydi.',
    footerMethod: 'Manbalar: Open-Meteo, AWS Terrarium DEM, MODIS/Sentinel',
    synthesizedNotice: 'Tarkibida sintezlangan yoki standart maydonlar mavjud — manba bo‘limiga qarang.',
  },
}

/**
 * Generates a print-ready PDF passport/assessment in the active UI language,
 * explicitly labeling demo vs survey data, centroid-to-water measurement method,
 * unavailable live metrics, and exact 0-day + hours edge cases.
 */
export function openOfficialAuditPdf(
  detail: PastureSnapshot,
  sim: SimulationResult | null,
  soil: SoilWeatherResult | null,
  uzsPerUsd = 12850,
  lang: Lang = 'en',
): void {
  const win = window.open('', '_blank', 'width=960,height=1100')
  if (!win) return

  const L = PDF_LABELS[lang] ?? PDF_LABELS.en!
  const isDemo = detail.dataset_status === 'demo'
  const months = MONTHS_BY_LANG[lang] ?? MONTHS_BY_LANG.en
  const ndviVals = detail.ndvi_by_month ?? []
  const w = 640
  const h = 150
  const pad = 28
  const pts = ndviVals.map((v, i) => {
    const x = pad + (i * (w - pad * 2)) / Math.max(1, ndviVals.length - 1)
    const y = h - pad - (Math.min(0.85, Math.max(0.05, v)) / 0.85) * (h - pad * 2)
    return { x, y, v, m: months[i] ?? '' }
  })
  const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const areaD = pts.length ? `${pathD} L ${pts[pts.length - 1].x.toFixed(1)} ${h - pad} L ${pts[0].x.toFixed(1)} ${h - pad} Z` : ''

  const vcuRate = detail.elevation_m > 1100 ? 1.55 : detail.elevation_m > 500 ? 1.05 : 0.72
  const est10YrVcu = Math.round(detail.area_ha * vcuRate * 0.85 * 10)
  const estCarbonUsd = Math.round(est10YrVcu * 24 * 0.88)
  const estCarbonUzsM = ((estCarbonUsd * uzsPerUsd) / 1_000_000).toFixed(0)

  const scheduleRows = (sim?.rotation_schedule ?? [])
    .map(
      (s) => `
      <tr>
        <td><strong>#${s.step} ${escHtml(s.name)}</strong></td>
        <td>${s.area_ha.toLocaleString()} ha</td>
        <td>${Math.round(s.usable_forage_kg).toLocaleString()} kg</td>
        <td>${escHtml(s.day_window)} (${s.sustainable_days}d)</td>
        <td>${s.rest_days_after}d</td>
      </tr>`,
    )
    .join('')

  const excludedRows = (sim?.excluded_paddocks ?? [])
    .map(
      (ex) => `
      <tr style="background:#fef2f2;color:#991b1b">
        <td><strong>${escHtml(ex.name)} (&lt;1d)</strong></td>
        <td>${ex.area_ha.toLocaleString()} ha</td>
        <td>${Math.round(ex.usable_forage_kg).toLocaleString()} kg</td>
        <td>0d (${ex.exact_hours}h)</td>
        <td>Excluded</td>
      </tr>`,
    )
    .join('')

  const soilText =
    soil?.ok && soil.soil_moisture_0_7cm_m3 != null
      ? `${soil.soil_moisture_0_7cm_m3.toFixed(2)} m³/m³`
      : L.unavailable

  const waterHtml = (() => {
    const nw = detail.nearest_water
    if (nw) {
      const obs = nw.observed_date ? ` · obs ${escHtml(nw.observed_date)}` : ''
      const meth = nw.distance_origin === 'pasture_centroid' ? 'centroid straight-line' : 'geodesic'
      return `${escHtml(nw.name)} (${nw.distance_km} km, ${meth}, ${escHtml(nw.status)}${obs})`
    }
    if (detail.water_availability_status === 'only_dry_sources' && detail.nearest_dry_water) {
      const d = detail.nearest_dry_water
      return `<span style="color:#b91c1c">${escHtml(d.name)} (${d.distance_km} km) — ${escHtml(L.dryWaterAlert)}</span>`
    }
    return `<span style="color:#92400e">${escHtml(L.noWater)}</span>`
  })()

  const herdText = sim ? `${sim.head_count.toLocaleString()} ${escHtml(sim.livestock_label)}` : L.notSim
  const windowText = sim
    ? sim.total_sustainable_days === 0
      ? `0 ${L.fullDays} (${sim.total_usable_exact_hours ?? 0} ${L.hoursShort})`
      : `${sim.total_sustainable_days} ${L.fullDays} (${sim.total_usable_exact_days ?? sim.total_sustainable_days} d)`
    : L.notSim

  const prov = detail.provenance
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=110x110&data=${encodeURIComponent('https://t.me/chopon_alertbot')}`
  const reportTitle = isDemo ? L.demoBadge : L.realBadge

  const html = `<!doctype html>
<html lang="${escHtml(lang)}">
<head>
  <meta charset="utf-8" />
  <title>AgroPulse ${isDemo ? 'Demo' : 'Survey'} Report — ${escHtml(detail.name)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      color: #11161d;
      background: #ffffff;
      margin: 0;
      padding: 28px;
      line-height: 1.48;
    }
    .sheet { max-width: 820px; margin: 0 auto; }
    .topbar {
      display: flex; justify-content: space-between; align-items: flex-start;
      border-bottom: 2px solid #11161d; padding-bottom: 14px; margin-bottom: 16px;
    }
    .kicker { font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: ${isDemo ? '#92400e' : '#2b6b4f'}; font-weight: 700; }
    .notice { background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; padding: 8px 12px; font-size: 11px; color: #92400e; margin-bottom: 14px; }
    h1 { margin: 4px 0 2px; font-size: 24px; letter-spacing: -0.02em; }
    .meta { font-size: 12px; color: #4b5563; }
    .grid4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 14px 0; }
    .kpi { border: 1px solid #d1d5db; border-radius: 8px; padding: 10px 12px; background: #f9fafb; }
    .kpi-lbl { font-size: 11px; color: #6b7280; }
    .kpi-val { font-size: 17px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
    h2 { font-size: 15px; margin: 20px 0 8px; border-bottom: 1px solid #e5e7eb; padding-bottom: 5px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
    th, td { border: 1px solid #e5e7eb; padding: 7px 9px; text-align: left; }
    th { background: #f3f4f6; font-weight: 600; }
    .split { display: grid; grid-template-columns: 1.4fr 1fr; gap: 16px; margin-top: 16px; }
    .box { border: 1px solid #d1d5db; border-radius: 8px; padding: 12px 14px; font-size: 12px; }
    .footer {
      margin-top: 22px; padding-top: 10px; border-top: 1px solid #d1d5db;
      display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #6b7280;
    }
    .print-bar {
      position: sticky; top: 0; background: #11161d; color: #fff; padding: 10px 16px;
      display: flex; justify-content: space-between; align-items: center; border-radius: 8px; margin-bottom: 16px;
    }
    .print-btn {
      background: #2fb880; color: #07120c; border: none; border-radius: 6px; padding: 7px 14px;
      font-weight: 700; cursor: pointer; font-size: 13px;
    }
    @media print { .print-bar { display: none; } body { padding: 0; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="print-bar">
      <span><strong>${escHtml(L.printReady)}</strong></span>
      <button class="print-btn" onclick="window.print()">${escHtml(L.printBtn)}</button>
    </div>

    <div class="topbar">
      <div>
        <div class="kicker">AgroPulse Uzbekistan · ${escHtml(reportTitle)}</div>
        <h1>${escHtml(detail.name)}</h1>
        <div class="meta">
          ${escHtml(detail.province)} · ${escHtml(detail.biome)} · ${detail.center[1].toFixed(4)}°N, ${detail.center[0].toFixed(4)}°E
        </div>
      </div>
      <div style="text-align:right;font-size:11px;color:#4b5563">
        <div><strong>ID:</strong> AP-${escHtml(detail.pasture_id.toUpperCase().slice(0, 8))}</div>
        <div><strong>Date:</strong> ${new Date().toISOString().slice(0, 10)}</div>
        <div><strong>Cycle:</strong> ${escHtml(detail.month_label)} (${escHtml(detail.dataset_version)} · ${escHtml(detail.dataset_status)})</div>
      </div>
    </div>

    ${(isDemo || (prov?.synthesized?.length ?? 0) > 0) ? `<div class="notice">${escHtml(L.synthesizedNotice)}</div>` : ''}

    <div class="grid4">
      <div class="kpi"><div class="kpi-lbl">${escHtml(L.area)}</div><div class="kpi-val">${Math.round(detail.area_ha).toLocaleString()} ha</div></div>
      <div class="kpi"><div class="kpi-lbl">NDVI (${escHtml(detail.month_label)})</div><div class="kpi-val" style="color:#15803d">${detail.ndvi.toFixed(2)}</div></div>
      <div class="kpi"><div class="kpi-lbl">${escHtml(L.elevSlope)}</div><div class="kpi-val">${detail.elevation_m}m · ${detail.slope_deg}°</div></div>
      <div class="kpi"><div class="kpi-lbl">${escHtml(L.soilMoist)}</div><div class="kpi-val" style="color:${soil?.ok ? '#0369a1' : '#92400e'}">${escHtml(soilText)}</div></div>
    </div>

    <h2>${escHtml(L.sec1)}</h2>
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:155px;border:1px solid #e5e7eb;border-radius:8px;background:#fafafa">
      <path d="${areaD}" fill="rgba(47, 184, 128, 0.16)" />
      <path d="${pathD}" fill="none" stroke="#15803d" stroke-width="2.4" />
      ${pts
        .map(
          (p) =>
            `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.4" fill="#15803d" />` +
            `<text x="${p.x.toFixed(1)}" y="${h - 8}" text-anchor="middle" font-size="10" fill="#4b5563">${escHtml(p.m)}</text>` +
            `<text x="${p.x.toFixed(1)}" y="${(p.y - 7).toFixed(1)}" text-anchor="middle" font-size="9" fill="#11161d">${p.v.toFixed(2)}</text>`,
        )
        .join('')}
    </svg>

    <h2>${escHtml(L.sec2)}</h2>
    <div class="meta" style="margin-bottom:6px">
      ${escHtml(L.activeHerd)}: <strong>${herdText}</strong> ·
      ${escHtml(L.safeWindow)}: <strong>${escHtml(windowText)}</strong> ·
      ${escHtml(L.nearestWater)}: <strong>${waterHtml}</strong>
    </div>
    <table>
      <thead>
        <tr><th>Paddock</th><th>Area</th><th>Usable Forage (45%)</th><th>Window</th><th>Rest</th></tr>
      </thead>
      <tbody>${scheduleRows}${excludedRows}${!scheduleRows && !excludedRows ? `<tr><td colspan="5">${escHtml(L.noSchedule)}</td></tr>` : ''}</tbody>
    </table>

    <div class="split">
      <div class="box">
        <strong style="font-size:13px">3. Verra VM0032 Carbon &amp; Provenance</strong>
        <p style="margin:6px 0">Indicative rotational rest estimate over ${Math.round(detail.area_ha).toLocaleString()} ha: <strong>${est10YrVcu.toLocaleString()} tCO₂e</strong> / 10yr (~$${estCarbonUsd.toLocaleString()} / ${estCarbonUzsM}M UZS).</p>
        <p style="margin:6px 0"><strong>Provenance:</strong> source=${escHtml(prov?.source_kind || detail.dataset_status)} · user=[${escHtml(prov?.from_user.join(', ') || 'none')}] · synthesized=[${escHtml(prov?.synthesized.join(', ') || 'none')}] · missing=[${escHtml(prov?.missing.join(', ') || 'none')}]</p>
      </div>
      <div class="box" style="display:flex;align-items:center;gap:12px">
        <img src="${qrUrl}" onerror="this.style.display='none'" alt="QR @chopon_alertbot" style="width:94px;height:94px;border:1px solid #e5e7eb;border-radius:6px;flex-shrink:0" />
        <div>
          <strong style="font-size:12px">Live Shepherd Dispatch</strong>
          <p style="margin:4px 0 0;color:#4b5563">Subscribe to <strong>@chopon_alertbot</strong> on Telegram for rotation reminders, wildfire hotspots &amp; field alerts.</p>
        </div>
      </div>
    </div>

    <div class="footer">
      <span>${escHtml(L.footerMethod)}</span>
      <span>${escHtml(detail.dataset_version)} (${escHtml(detail.dataset_status)})</span>
    </div>
  </div>
</body>
</html>`

  win.document.open()
  win.document.write(html)
  win.document.close()
  win.opener = null
}
