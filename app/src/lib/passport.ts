import type { PastureSnapshot, SimulationResult, SoilWeatherResult } from './api'

function triggerDownload(filename: string, mime: string, body: string) {
  const blob = new Blob([body], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function escHtml(v: string | number | null | undefined): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function waterSummaryText(detail: PastureSnapshot): string {
  const nw = detail.nearest_water
  if (nw) {
    const obs = nw.observed_date ? `, obs ${nw.observed_date}` : ''
    const origin = nw.distance_origin === 'pasture_centroid' ? 'from centroid, straight-line' : ''
    return `${nw.name} (${nw.distance_km} km ${origin}, ${nw.status}${obs})`
  }
  if (detail.water_availability_status === 'only_dry_sources' && detail.nearest_dry_water) {
    const d = detail.nearest_dry_water
    return `NO POTABLE WATER — nearest charted point ${d.name} (${d.distance_km} km) reported ${d.status.toUpperCase()} (${d.observed_date || 'unverified date'})`
  }
  return 'No water source data available — field check required'
}

export function exportPasturePassport(
  format: 'html' | 'md',
  detail: PastureSnapshot,
  sim: SimulationResult | null,
  soil: SoilWeatherResult | null,
) {
  const slug = detail.pasture_id
  const isDemo = detail.dataset_status === 'demo'
  const statusTag = isDemo ? 'Demo Baseline Model (Synthetic Reference)' : 'Uploaded / Survey Dataset'
  const waterText = waterSummaryText(detail)
  const simWindow = sim
    ? sim.total_sustainable_days === 0
      ? `0 full days (${sim.total_usable_exact_hours ?? 0} hours exact margin)`
      : `${sim.total_sustainable_days} full days (${sim.total_usable_exact_days ?? sim.total_sustainable_days} d exact)`
    : 'Not simulated'

  if (format === 'md') {
    const prov = detail.provenance
    const lines = [
      `# AgroPulse Pasture Assessment — ${detail.name}`,
      `- Classification: ${statusTag}`,
      `- Province: ${detail.province}`,
      `- Biome: ${detail.biome}`,
      `- Area: ${detail.area_ha.toLocaleString()} ha | Elevation: ${detail.elevation_m} m | Slope: ${detail.slope_deg}°`,
      `- Active Month (${detail.month_label}): NDVI ${detail.ndvi.toFixed(2)} (${detail.condition})`,
      `- Usable Dry-Matter Forage (45% PUF): ${detail.usable_forage_kg.toLocaleString()} kg`,
      `- Dominant Flora: ${detail.dominant_flora}`,
      `- Water Source Assessment: ${waterText}`,
      soil?.ok && soil.soil_moisture_0_7cm_m3 != null
        ? `- Live Open-Meteo Soil Moisture (0–7 cm): ${soil.soil_moisture_0_7cm_m3} m³/m³ | ET0: ${soil.mean_et0_mm_day} mm/day | Status: ${soil.drought_status}`
        : '- Live Open-Meteo Soil Moisture: Unavailable / Offline',
      sim ? `\n## Carrying Capacity Simulation (${sim.head_count} ${sim.livestock_label})` : '',
      sim ? `- Total Sustainable Grazing Window: ${simWindow} (${sim.risk_level})` : '',
      sim ? `- Advisory: ${sim.recommendation}` : '',
      ...(sim?.rotation_schedule.map(
        s => `  - Step ${s.step}: ${s.name} (${s.area_ha} ha) -> ${s.day_window} (${s.sustainable_days} days), rest ${s.rest_days_after}d after`,
      ) ?? []),
      ...(sim?.excluded_paddocks?.length
        ? [
            '\n### Excluded Paddocks (< 1 Full Grazing Day)',
            ...sim.excluded_paddocks.map(
              ex => `  - ${ex.name}: 0 full days (${ex.exact_hours} h margin, ${ex.usable_forage_kg.toLocaleString()} kg usable)`,
            ),
          ]
        : []),
      prov
        ? `\n## Data Provenance\n- Source Kind: ${prov.source_kind}\n- User-supplied: ${prov.from_user.join(', ') || 'none'}\n- Computed: ${prov.computed.join(', ') || 'none'}\n- Synthesized: ${prov.synthesized.join(', ') || 'none'}\n- Missing: ${prov.missing.join(', ') || 'none'}`
        : '',
      `\nDataset: ${detail.dataset_version} (${detail.dataset_status})`,
    ].filter(Boolean)
    triggerDownload(`pasture-passport-${slug}.md`, 'text/markdown;charset=utf-8', lines.join('\n'))
    return `Downloaded pasture-passport-${slug}.md`
  }

  const rows = (sim?.rotation_schedule ?? [])
    .map(
      s => `<tr><td>Step ${s.step}</td><td>${escHtml(s.name)}</td><td>${s.area_ha} ha</td><td>${escHtml(s.day_window)}</td><td>${s.sustainable_days} days</td><td>${s.rest_days_after} days rest</td></tr>`,
    )
    .join('')
  const excludedRows = (sim?.excluded_paddocks ?? [])
    .map(
      ex => `<tr><td>Excluded</td><td>${escHtml(ex.name)}</td><td>${ex.area_ha} ha</td><td>Insufficient (&lt;1 full day)</td><td>0 days (${ex.exact_hours} h)</td><td>Immediate rest / hand-feed</td></tr>`,
    )
    .join('')

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"/><title>${isDemo ? 'Demo' : 'Survey'} Pasture Assessment — ${escHtml(detail.name)}</title>
<style>
  body{font-family:system-ui,-apple-system,sans-serif;max-width:860px;margin:32px auto;padding:0 20px;color:#0f172a;line-height:1.5}
  h1{margin-bottom:4px;color:#065f46} .meta{color:#475569;margin-bottom:14px}
  .badge{display:inline-block;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:700;background:${isDemo ? '#fef3c7' : '#dcfce7'};color:${isDemo ? '#92400e' : '#166534'}}
  .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:16px 0}
  .card{border:1px solid #cbd5e1;border-radius:10px;padding:12px;background:#f8fafc}
  .lbl{font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700}
  .val{font-size:16px;font-weight:700;margin-top:4px}
  table{width:100%;border-collapse:collapse;margin-top:12px}
  th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;font-size:14px}
  th{background:#ecfdf5;color:#065f46}
  .note{margin-top:20px;padding:12px;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;font-size:13px}
</style></head>
<body>
  <span class="badge">${escHtml(statusTag)}</span>
  <h1>AgroPulse Pasture Assessment: ${escHtml(detail.name)}</h1>
  <div class="meta">${escHtml(detail.province)} &bull; ${escHtml(detail.biome)} &bull; Elevation ${detail.elevation_m} m &bull; ${escHtml(detail.month_label)}</div>
  <div class="grid">
    <div class="card"><div class="lbl">NDVI (${escHtml(detail.month_label)})</div><div class="val">${detail.ndvi.toFixed(2)} (${escHtml(detail.condition)})</div></div>
    <div class="card"><div class="lbl">Usable Forage (45% PUF)</div><div class="val">${detail.usable_forage_kg.toLocaleString()} kg DM</div></div>
    <div class="card"><div class="lbl">Water Assessment</div><div class="val">${escHtml(waterText)}</div></div>
    <div class="card"><div class="lbl">Live Soil Moisture (0–7cm)</div><div class="val">${soil?.ok && soil.soil_moisture_0_7cm_m3 != null ? `${soil.soil_moisture_0_7cm_m3} m³/m³` : 'Unavailable'}</div></div>
    <div class="card"><div class="lbl">Mean FAO ET0</div><div class="val">${soil?.ok ? `${soil.mean_et0_mm_day} mm/d` : 'Unavailable'}</div></div>
    <div class="card"><div class="lbl">Herd Duration (${sim?.head_count ?? 0} head)</div><div class="val">${escHtml(simWindow)}</div></div>
  </div>
  <p><strong>Dominant Flora:</strong> ${escHtml(detail.dominant_flora)} &bull; <strong>Soil:</strong> ${escHtml(detail.soil_type)}</p>
  ${sim ? `<p><strong>Grazing Advisory:</strong> ${escHtml(sim.recommendation)}</p>` : ''}
  ${rows || excludedRows ? `<h2>Rotational Grazing Calendar</h2><table><thead><tr><th>Order</th><th>Paddock</th><th>Area</th><th>Window</th><th>Grazing</th><th>Recovery</th></tr></thead><tbody>${rows}${excludedRows}</tbody></table>` : '<p><strong>Schedule:</strong> Zero paddocks meet 1 full grazing day under current stocking load.</p>'}
  <div class="note">Provenance: Dataset ${escHtml(detail.dataset_version)} (${escHtml(detail.dataset_status)}). Source=${escHtml(detail.provenance?.source_kind || detail.dataset_status)}; Synthesized=${escHtml(detail.provenance?.synthesized.join(', ') || 'none')}; Missing=${escHtml(detail.provenance?.missing.join(', ') || 'none')}.</div>
</body></html>`
  triggerDownload(`pasture-passport-${slug}.html`, 'text/html;charset=utf-8', html)
  return `Downloaded pasture-passport-${slug}.html`
}
