import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const URL = process.env.PERF_URL || 'http://127.0.0.1:4173/'
const CHROMIUM_PATH =
  process.env.CHROMIUM_PATH ||
  'C:/Users/User/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe'
const outArg = process.argv.find((a) => a.startsWith('--out='))
const OUT_PATH = outArg ? outArg.slice(6) : ''

async function measureViewport(browser, name, viewport) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const jsAssets = []
  const cssAssets = []
  const allResponses = []

  page.on('response', async (res) => {
    try {
      const req = res.request()
      const resType = req.resourceType()
      const url = res.url()
      const headers = await res.allHeaders()
      const cl = Number(headers['content-length'] || 0)
      let size = cl
      if (!size && (resType === 'script' || resType === 'stylesheet')) {
        const buf = await res.body().catch(() => null)
        if (buf) size = buf.length
      }
      const entry = {
        url: url.replace(/^https?:\/\/[^/]+/, ''),
        status: res.status(),
        type: resType,
        bytes: size,
      }
      allResponses.push(entry)
      if (resType === 'script' || entry.url.endsWith('.js')) jsAssets.push(entry)
      else if (resType === 'stylesheet' || entry.url.endsWith('.css')) cssAssets.push(entry)
    } catch {
      // ignore aborted requests
    }
  })

  const t0 = Date.now()
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
  const domContentLoadedMs = Date.now() - t0

  // Check if guest gate modal appears in baseline vs auto-guest in upgraded version
  let guestGateWaitMs = null
  const guestBtn = page.getByTestId('btn-enter-guest')
  try {
    await guestBtn.waitFor({ state: 'visible', timeout: 3500 })
    guestGateWaitMs = Date.now() - t0
    await guestBtn.click()
  } catch {
    // Auto-guest mode (no startup gate)
  }

  // Wait for home atlas interactive CTA / zone selector
  const interactiveLoc = page.locator('#atlas-zone, [data-testid="atlas-open-conditions"], .atlas-cover[data-ready="true"] a, .atlas-cover[data-ready="true"] button').first()
  await interactiveLoc.waitFor({ state: 'visible', timeout: 30000 })
  const timeToInteractiveCtaMs = Date.now() - t0

  let coverReadyMs = null
  try {
    await page.locator('.atlas-cover[data-ready="true"]').waitFor({ state: 'attached', timeout: 15000 })
    coverReadyMs = Date.now() - t0
  } catch {
    // optional
  }

  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
  const settledMs = Date.now() - t0

  const perfMetrics = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0]
    const resources = performance.getEntriesByType('resource').map((r) => ({
      name: r.name.replace(/^https?:\/\/[^/]+/, ''),
      initiatorType: r.initiatorType,
      transferSize: r.transferSize || 0,
      encodedBodySize: r.encodedBodySize || 0,
      decodedBodySize: r.decodedBodySize || 0,
      durationMs: Math.round(r.duration),
    }))
    return {
      navDomInteractiveMs: nav ? Math.round(nav.domInteractive) : null,
      navLoadEventEndMs: nav ? Math.round(nav.loadEventEnd) : null,
      resources,
    }
  })

  await context.close()

  const totalJsBytes = jsAssets.reduce((s, x) => s + (x.bytes || 0), 0)
  const totalCssBytes = cssAssets.reduce((s, x) => s + (x.bytes || 0), 0)
  const distStats = perfMetrics.resources.filter((r) => r.name.endsWith('.js'))
  const totalJsDecodedBytes = distStats.reduce((s, x) => s + (x.decodedBodySize || 0), 0)
  const totalJsEncodedBytes = distStats.reduce((s, x) => s + (x.encodedBodySize || 0), 0)

  return {
    viewport: name,
    width: viewport.width,
    height: viewport.height,
    domContentLoadedMs,
    guestGateVisibleMs: guestGateWaitMs,
    timeToInteractiveCtaMs,
    coverReadyMs,
    settledMs,
    navDomInteractiveMs: perfMetrics.navDomInteractiveMs,
    navLoadEventEndMs: perfMetrics.navLoadEventEndMs,
    starterJsCount: jsAssets.length,
    totalJsBytes,
    totalJsEncodedBytes,
    totalJsDecodedBytes,
    totalCssBytes,
    jsChunks: jsAssets.sort((a, b) => b.bytes - a.bytes),
    cssChunks: cssAssets.sort((a, b) => b.bytes - a.bytes),
  }
}

async function main() {
  const browser = await chromium.launch({
    executablePath: fs.existsSync(CHROMIUM_PATH) ? CHROMIUM_PATH : undefined,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader'],
  })
  try {
    // Also read dist assets breakdown directly if app/dist exists
    const distDir = path.resolve(process.cwd(), 'dist/assets')
    const distFiles = fs.existsSync(distDir)
      ? fs.readdirSync(distDir).map((f) => ({
          file: f,
          bytes: fs.statSync(path.join(distDir, f)).size,
        })).sort((a, b) => b.bytes - a.bytes)
      : []

    const desktop = await measureViewport(browser, 'desktop_1440', { width: 1440, height: 900 })
    const mobile = await measureViewport(browser, 'mobile_390', { width: 390, height: 844 })
    const report = {
      measuredAt: new Date().toISOString(),
      url: URL,
      distFiles,
      desktop,
      mobile,
    }
    const json = JSON.stringify(report, null, 2)
    if (OUT_PATH) {
      fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true })
      fs.writeFileSync(OUT_PATH, json, 'utf8')
    }
    console.log(json)
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
