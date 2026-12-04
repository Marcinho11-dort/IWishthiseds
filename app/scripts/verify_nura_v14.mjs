import assert from 'node:assert/strict'
import path from 'node:path'
import { chromium } from 'playwright-core'

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4173'
const CHROMIUM_PATH =
  process.env.CHROMIUM_PATH ||
  'C:/Users/User/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe'
const ARTIFACTS_DIR = 'C:/Users/User/.gemini/antigravity/brain/239fdfa9-5275-4f59-a139-b0f566c2ec62'

const delay = (ms) => new Promise((r) => setTimeout(r, ms))

async function dismissGuestModalIfShown(page) {
  const guestBtn = page.getByTestId('btn-enter-guest')
  if (await guestBtn.isVisible({ timeout: 1200 }).catch(() => false)) {
    await guestBtn.click({ timeout: 5000 })
  }
}

const ALL_SIDEBAR_TESTIDS = [
  'nav-home',
  'nav-conditions',
  'nav-planner',
  'nav-compare',
  'nav-map',
  'nav-field',
  'nav-vision',
  'nav-hub',
  'nav-lab',
  'nav-sources',
  'nav-about',
  'nav-settings',
  'nav-admin',
]

const browser = await chromium.launch({
  executablePath: CHROMIUM_PATH,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})

try {
  // =========================================================================
  // PART A: UZBEK Deep Functional Audit (Sidebar, Chatbot Bug, Settings/Admin, Compare, Vision)
  // =========================================================================
  const uzCtx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'no-preference',
  })
  await uzCtx.addInitScript(() => {
    localStorage.setItem(
      'agropulse_prefs_v8',
      JSON.stringify({ lang: 'uz', ttsEngine: 'edge', sfxEnabled: true, bgmEnabled: true, nuraLowPower: false }),
    )
    localStorage.setItem('agropulse_nura_reminder_seen_v1', '1')
  })
  const uzPage = await uzCtx.newPage()
  const pageErrors = []
  uzPage.on('pageerror', (e) => pageErrors.push(e.message))

  await uzPage.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded', timeout: 25000 })
  await uzPage.locator('.preloader-overlay').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {})
  await dismissGuestModalIfShown(uzPage)

  // Verify ALL 13 routes exist in hover-auto-expand left sidebar & test hover open/close
  const sidebarEl = uzPage.getByTestId('app-sidebar')
  await sidebarEl.waitFor({ state: 'visible', timeout: 10000 })
  assert.equal(await sidebarEl.getAttribute('data-expanded'), 'false', 'Sidebar must start collapsed by default')
  await sidebarEl.hover()
  await uzPage.waitForFunction(
    () => {
      const el = document.querySelector('[data-testid="app-sidebar"]')
      return el?.getAttribute('data-expanded') === 'true' && el.getBoundingClientRect().width >= 205
    },
    null,
    { timeout: 5000 },
  )
  await delay(180)
  await uzPage.screenshot({ path: path.join(ARTIFACTS_DIR, 'v16-sidebar-hovered.png') })
  await uzPage.mouse.move(720, 400)
  await uzPage.waitForFunction(
    () => {
      const el = document.querySelector('[data-testid="app-sidebar"]')
      return el?.getAttribute('data-expanded') === 'false' && el.getBoundingClientRect().width <= 60
    },
    null,
    { timeout: 5000 },
  )
  for (const tid of ALL_SIDEBAR_TESTIDS) {
    assert.equal(await uzPage.locator(`[data-testid="app-sidebar"] [data-testid="${tid}"]`).count(), 1, `Missing sidebar link ${tid}`)
  }

  // Screenshot 2 Regression: Ask AgroPulse AI in UZ, close, navigate to /compare -> must NOT stick on "tahlil qilinmoqda"
  await uzPage.getByTestId('chatbot-toggle').click()
  await uzPage.getByTestId('ai-chat-input').waitFor({ state: 'visible', timeout: 8000 })
  await uzPage.getByTestId('ai-chat-input').fill('Nurota yaylovida suv bormi?')
  await uzPage.getByTestId('ai-send-btn').click()
  await uzPage.waitForFunction(
    () => {
      const el = document.querySelector('[data-testid="chatbot-agent-status"]')
      const msgs = [...document.querySelectorAll('[data-testid="chat-msg-assistant"]')]
      const last = msgs.at(-1)
      const txt = (last?.textContent || '').trim()
      return Boolean(
        el &&
          el.getAttribute('data-agent') !== 'thinking' &&
          txt.length > 10 &&
          !txt.toLowerCase().includes('tahlil qilinmoqda'),
      )
    },
    null,
    { timeout: 80000 },
  )
  await uzPage.getByTestId('chatbot-toggle').click() // collapse panel
  await uzPage.locator('[data-testid="app-sidebar"] [data-testid="nav-compare"]').click()
  await uzPage.getByTestId('compare-page').waitFor({ state: 'visible', timeout: 15000 })
  await uzPage.getByTestId('compare-cards').waitFor({ state: 'visible', timeout: 10000 })
  await delay(1400)

  const compareCheck = await uzPage.evaluate(() => {
    const navCmp = document.querySelector('[data-testid="app-sidebar"] [data-testid="nav-compare"]')
    const agentEl = document.querySelector('[data-testid="chatbot-agent-status"]')
    const bodyTxt = document.body.innerText
    return {
      compareActiveInSidebar: Boolean(navCmp?.classList.contains('active')),
      agentAttr: agentEl?.getAttribute('data-agent'),
      agentTxt: (agentEl?.textContent || '').trim(),
      hasRawProvenance: /\bbuilt_in_demo\b/i.test(bodyTxt),
      hasRawPerennial: /\bperennial\b/i.test(bodyTxt),
      hasRawSeasonality: /\b(year_round|spring_early_summer)\b/i.test(bodyTxt),
      hasRawCondition: /Moderate \/ Dry Transition/i.test(bodyTxt),
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    }
  })
  assert.equal(compareCheck.compareActiveInSidebar, true, 'Compare must be highlighted in sidebar on /compare')
  assert.notEqual(compareCheck.agentAttr, 'thinking', `Chatbot stuck thinking after done: ${compareCheck.agentTxt}`)
  assert.equal(compareCheck.agentTxt.toLowerCase().includes('tahlil qilinmoqda'), false, `StuckUZ thinking text: ${compareCheck.agentTxt}`)
  assert.equal(compareCheck.hasRawProvenance, false, 'Raw built_in_demo leaked on /compare')
  assert.equal(compareCheck.hasRawPerennial, false, 'Raw perennial leaked on /compare')
  assert.equal(compareCheck.hasRawSeasonality, false, 'Raw water seasonality enum leaked on /compare')
  assert.equal(compareCheck.hasRawCondition, false, 'Raw English condition leaked on /compare')
  assert.equal(compareCheck.overflowX, 0, 'Compare horizontal overflow at 1280px')
  await uzPage.screenshot({ path: path.join(ARTIFACTS_DIR, 'v15-compare-sidebar-uz.png') })

  // Decluttered /map check: Layers drawer collapsed by default, panel collapsible, no raw year_round/DRY
  await uzPage.locator('[data-testid="app-sidebar"] [data-testid="nav-map"]').click()
  await uzPage.mouse.move(720, 400)
  await uzPage.getByTestId('pasture-map').waitFor({ state: 'visible', timeout: 20000 })
  await uzPage.getByTestId('pasture-panel').waitFor({ state: 'visible', timeout: 15000 })
  await uzPage.getByTestId('btn-map-layers-box').waitFor({ state: 'visible', timeout: 10000 })
  await uzPage.waitForFunction(
    () => (document.querySelector('[data-testid="app-sidebar"]')?.getBoundingClientRect().width ?? 999) <= 60,
    null,
    { timeout: 4000 },
  )
  await delay(1200)
  assert.equal(await uzPage.getByTestId('map-layers-drawer').count(), 0, 'Map layers drawer must be collapsed by default')
  await uzPage.screenshot({ path: path.join(ARTIFACTS_DIR, 'v16-map-clean-hover-sidebar.png') })

  await uzPage.getByTestId('btn-map-layers-box').click()
  await uzPage.getByTestId('map-layers-drawer').waitFor({ state: 'visible', timeout: 5000 })
  await uzPage.getByTestId('btn-map-layers-box').click()
  await uzPage.getByTestId('map-layers-drawer').waitFor({ state: 'detached', timeout: 4000 })
  assert.equal(await uzPage.getByTestId('map-layers-drawer').count(), 0, 'Map layers drawer must close when toggled')

  await uzPage.getByTestId('btn-toggle-pasture-panel').click()
  const panelCollapsedClass = await uzPage.getByTestId('pasture-panel').getAttribute('class')
  assert.ok((panelCollapsedClass || '').includes('is-collapsed'), 'PasturePanel must collapse on toggle click')
  await uzPage.getByTestId('btn-toggle-pasture-panel').click()
  const mapAudit = await uzPage.evaluate(() => ({
    text: document.body.innerText,
    overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
  }))
  assert.equal(/\byear_round\b/i.test(mapAudit.text), false, 'Raw year_round leaked on /map')
  assert.equal(/\bDRY\b/.test(mapAudit.text), false, 'Raw DRY leaked on /map')
  assert.equal(mapAudit.overflowX, 0, '/map horizontal overflow at 1280px')

  // Decluttered /field check: collapsible HUD & radar drawer closed by default, no raw year_round/DRY
  await uzPage.locator('[data-testid="app-sidebar"] [data-testid="nav-field"]').click()
  await uzPage.mouse.move(720, 400)
  await uzPage.getByTestId('btn-toggle-field-hud').waitFor({ state: 'visible', timeout: 15000 })
  await uzPage.getByTestId('btn-toggle-field-radar').waitFor({ state: 'visible', timeout: 15000 })
  await uzPage.waitForFunction(
    () => (document.querySelector('[data-testid="app-sidebar"]')?.getBoundingClientRect().width ?? 999) <= 60,
    null,
    { timeout: 4000 },
  )
  await delay(1100)
  assert.equal(await uzPage.getByTestId('field-tactical-radar').count(), 0, 'Field radar must be hidden by default')
  await uzPage.screenshot({ path: path.join(ARTIFACTS_DIR, 'v16-field-clean-hud.png') })
  await uzPage.getByTestId('btn-toggle-field-radar').click()
  await uzPage.getByTestId('field-tactical-radar').waitFor({ state: 'visible', timeout: 5000 })
  await uzPage.getByTestId('btn-toggle-field-radar').click()
  await uzPage.getByTestId('field-tactical-radar').waitFor({ state: 'detached', timeout: 4000 })
  const fieldAudit = await uzPage.evaluate(() => ({
    text: document.body.innerText,
    overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
  }))
  assert.equal(/\byear_round\b/i.test(fieldAudit.text), false, 'Raw year_round leaked on /field')
  assert.equal(/\bDRY\b/.test(fieldAudit.text), false, 'Raw DRY leaked on /field')
  assert.equal(fieldAudit.overflowX, 0, '/field horizontal overflow at 1280px')

  // Vision check: no raw "Analyze with Gemini Vision" in UZ
  await uzPage.locator('[data-testid="app-sidebar"] [data-testid="nav-vision"]').click()
  await uzPage.getByTestId('vision-doctor-page').waitFor({ state: 'visible', timeout: 15000 })
  const visionText = await uzPage.evaluate(() => document.body.innerText)
  assert.equal(visionText.includes('Analyze with Gemini Vision'), false, 'Vendor string Analyze with Gemini Vision still shown')

  // Screenshot 4 Regression: Settings hides technical vendor terms, removes Leyla, sets UZ->Kore / EN->Ava / RU->Emma defaults
  await uzPage.locator('[data-testid="app-sidebar"] [data-testid="nav-settings"]').click()
  await uzPage.getByTestId('settings-tts-switcher').waitFor({ state: 'visible', timeout: 15000 })
  await uzPage.getByTestId('settings-tts-switcher').scrollIntoViewIfNeeded()

  const settingsAudit = await uzPage.evaluate(() => {
    const txt = document.body.innerText
    return {
      hasHealthMatrix: Boolean(document.querySelector('[data-testid="settings-ai-health"]')),
      hasVendorWords: /(Gemini|Fish Audio|Muxlisa|Microsoft Edge|s2\.1-pro|gemini-3\.)/i.test(txt),
      hasLeyla: /\bLeyla\b/i.test(txt),
      hasEmma: /\bEmma\b/.test(txt),
      hasKore: /\bKore\b/.test(txt),
      hasSfxToggle: Boolean(document.querySelector('[data-testid="toggle-nura-sfx"]')),
      hasBgmToggle: Boolean(document.querySelector('[data-testid="toggle-nura-bgm"]')),
    }
  })
  assert.equal(settingsAudit.hasHealthMatrix, false, 'settings-ai-health must be removed from /settings')
  assert.equal(settingsAudit.hasVendorWords, false, 'Vendor/model terms must NEVER appear on /settings')
  assert.equal(settingsAudit.hasLeyla, false, 'Old Leyla voice name must be completely replaced by Emma')
  assert.ok(settingsAudit.hasEmma && settingsAudit.hasKore, 'Expected Emma and Kore voices on /settings')
  assert.ok(settingsAudit.hasSfxToggle && settingsAudit.hasBgmToggle, 'SFX and BGM toggles missing on /settings')

  // Verify language switch automatic defaults: uz->gemini (Kore), en->edge (Ava), ru->cheerful (Emma)
  for (const [langCode, expectedEng] of [
    ['uz', 'gemini'],
    ['en', 'edge'],
    ['ru', 'cheerful'],
    ['uz', 'gemini'],
  ]) {
    await uzPage.getByTestId(`header-lang-${langCode}`).click()
    await delay(180)
    const activeEng = await uzPage.evaluate(() => {
      try {
        return JSON.parse(localStorage.getItem('agropulse_prefs_v8') || '{}').ttsEngine
      } catch {
        return null
      }
    })
    assert.equal(activeEng, expectedEng, `Expected default voice engine "${expectedEng}" for lang="${langCode}", got "${activeEng}"`)
  }

  for (const [eng, friendly] of [
    ['edge', 'Madina'],
    ['cheerful', 'Emma'],
  ]) {
    await uzPage.getByTestId(`tts-engine-${eng}`).click()
    const [ttsRes] = await Promise.all([
      uzPage.waitForResponse((r) => r.url().includes('/api/tts') && r.request().method() === 'POST', { timeout: 25000 }),
      uzPage.getByTestId('btn-test-tts-voice').click(),
    ])
    assert.equal(ttsRes.status(), 200, `Expected HTTP 200 for ${eng} test voice`)
    await uzPage.getByTestId('tts-test-status').waitFor({ state: 'visible', timeout: 5000 })
    const stTxt = (await uzPage.getByTestId('tts-test-status').textContent()) || ''
    assert.ok(stTxt.includes(friendly) && stTxt.toLowerCase().includes('kb'), `Expected friendly voice status "${friendly} (... KB)", got: ${stTxt}`)
    assert.equal(/(edge|fish|cheerful|gemini|s2\.1|neural)/i.test(stTxt), false, `Technical provider leaked in status: ${stTxt}`)
  }
  await uzPage.getByTestId('tts-engine-gemini').click()
  await delay(300)
  assert.equal(await uzPage.getByTestId('tts-test-status').count(), 0, 'Switching voice must clear previous test status')
  await uzPage.screenshot({ path: path.join(ARTIFACTS_DIR, 'v16-settings-voices-uz-kore-ru-emma.png') })

  // Admin Dashboard MUST host technical AI Health & TTS Diagnostics (behind Admin login)
  await uzPage.locator('[data-testid="app-sidebar"] [data-testid="nav-admin"]').click()
  await uzPage.getByTestId('admin-login-gate').waitFor({ state: 'visible', timeout: 12000 })
  await uzPage.getByTestId('admin-username-input').fill('admin')
  await uzPage.getByTestId('admin-password-input').fill('AgroPulse2026!')
  await uzPage.getByTestId('admin-login-btn').click()
  await uzPage.getByTestId('admin-ai-health').waitFor({ state: 'visible', timeout: 15000 })
  await uzPage.getByTestId('admin-tts-diagnostics').waitFor({ state: 'visible', timeout: 15000 })
  await uzPage.getByTestId('admin-ai-health').scrollIntoViewIfNeeded()
  await delay(350)
  await uzPage.screenshot({ path: path.join(ARTIFACTS_DIR, 'v15-admin-diagnostics.png') })

  await uzCtx.close()

  // =========================================================================
  // PART B: Single-Button Autonomous Dynamic NURA Tour + Physical Clicking + Motion
  // =========================================================================
  const tourCtx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'no-preference',
  })
  await tourCtx.addInitScript(() => {
    localStorage.setItem(
      'agropulse_prefs_v8',
      JSON.stringify({ lang: 'en', ttsEngine: 'edge', sfxEnabled: true, bgmEnabled: true, nuraLowPower: false }),
    )
    localStorage.setItem('agropulse_nura_reminder_seen_v1', '1')
  })
  const page = await tourCtx.newPage()
  page.on('pageerror', (e) => pageErrors.push(e.message))

  let tourPlanCalls = 0
  let glbHits = 0
  let trackScriptedTts = false
  let scriptedTtsCalls = 0

  page.on('response', (res) => {
    const u = res.url()
    if (u.includes('/api/tour/plan') && res.status() === 200) tourPlanCalls += 1
    if (u.includes('/models/nura.glb') && res.status() === 200) glbHits += 1
    if (trackScriptedTts && u.includes('/api/tts')) scriptedTtsCalls += 1
  })

  await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded', timeout: 25000 })
  await page.locator('.preloader-overlay').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {})
  await dismissGuestModalIfShown(page)
  await page.getByTestId('btn-start-tour').waitFor({ state: 'visible', timeout: 15000 })

  // Screenshot 1 Regression: ONLY ONE start button in welcome modal
  await page.getByTestId('btn-start-tour').click()
  const confirmStart = page.getByTestId('btn-tour-confirm-start')
  await confirmStart.waitFor({ state: 'visible', timeout: 15000 })
  assert.equal(await page.getByTestId('tour-path-full').count(), 0, '3-path buttons must be removed')
  assert.equal(await page.getByTestId('tour-path-qa').count(), 0, '3-path QA button must be removed')
  await delay(400)
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'v15-nura-single-button-modal.png') })

  await confirmStart.click()
  const prepLoader = page.getByTestId('tour-preparing-loader')
  if (await prepLoader.isVisible({ timeout: 2500 }).catch(() => false)) {
    const loaderTxt = await prepLoader.textContent()
    assert.equal(/(Gemini|Fish Audio|Muxlisa|Microsoft Edge)/i.test(loaderTxt || ''), false, `Vendor leaked in loader: ${loaderTxt}`)
  }

  await page.getByTestId('nura-tour-dock').waitFor({ state: 'visible', timeout: 60000 })
  await page.getByTestId('nura-floating-stage').waitFor({ state: 'visible', timeout: 15000 })
  trackScriptedTts = true

  // Verify full-site tour chapters (>= 10 routes) inside collapsible chapters popover & ultra-slim non-blocking dock
  await page.getByTestId('tour-chapters-btn').click()
  await page.getByTestId('nura-chapters-popover').waitFor({ state: 'visible', timeout: 5000 })
  const chapterCount = await page.locator('[data-testid^="tour-chapter-"]').count()
  assert.ok(chapterCount >= 10, `Expected full-site tour >= 10 chapters, got ${chapterCount}`)
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'v17-full-site-tour-progress.png') })

  // Jump directly to Conditions stop to verify slim bar NEVER covers Dala daftari & halo never bleeds over navbar
  const condByRoute = page.locator('[data-testid^="tour-chapter-"][data-route="/conditions"]').first()
  const condChapter =
    (await condByRoute.count()) > 0
      ? condByRoute
      : page.locator('[data-testid^="tour-chapter-"]', { hasText: /condition|holat|состоян/i }).first()
  if ((await condChapter.count()) > 0) {
    await condChapter.click()
  } else {
    await page.getByTestId('tour-chapters-btn').click()
    await page.getByTestId('tour-next-btn').click()
  }
  await page.waitForFunction(() => window.location.pathname.includes('/conditions'), null, { timeout: 15000 })
  await page.locator('.condition-notebook').waitFor({ state: 'visible', timeout: 10000 })
  await delay(1400)

  const condGeometry = await page.evaluate(() => {
    const dock = document.querySelector('[data-testid="nura-tour-dock"]')?.getBoundingClientRect()
    const nb = document.querySelector('.condition-notebook button[type="submit"], .condition-notebook .btn-primary')?.getBoundingClientRect()
    const halo = document.querySelector('[data-testid="nura-target-halo"]')?.getBoundingClientRect()
    return {
      dockH: dock?.height ?? 999,
      dockTop: dock?.top ?? 0,
      dockBottom: dock?.bottom ?? 0,
      nbBtnLeft: nb?.left ?? 0,
      nbBtnRight: nb?.right ?? 0,
      nbBtnTop: nb?.top ?? 0,
      nbBtnBottom: nb?.bottom ?? 0,
      dockLeft: dock?.left ?? 0,
      dockRight: dock?.right ?? 0,
      haloTop: halo?.top ?? 999,
    }
  })
  assert.ok(condGeometry.dockH <= 125, `Slim floating bar must stay <=125px tall while touring, got ${condGeometry.dockH}`)
  assert.ok(condGeometry.haloTop >= 62, `Highlight halo must stay below fixed top navbar (top>=62), got ${condGeometry.haloTop}`)
  const intersectsNbBtn = !(
    condGeometry.dockRight < condGeometry.nbBtnLeft ||
    condGeometry.dockLeft > condGeometry.nbBtnRight ||
    condGeometry.dockBottom < condGeometry.nbBtnTop ||
    condGeometry.dockTop > condGeometry.nbBtnBottom
  )
  assert.equal(intersectsNbBtn, false, `Slim NURA bar must NOT cover Field Notebook submit button (${JSON.stringify(condGeometry)})`)
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'v17-conditions-slim-nura-bar.png') })

  // Verify minimize & expand pill toggle
  await page.getByTestId('tour-minimize-btn').click()
  const minBox = await page.getByTestId('nura-tour-dock').boundingBox()
  assert.ok(minBox && minBox.width <= 250, `Minimized dock pill must be compact, got width=${minBox?.width}`)
  await page.getByTestId('tour-minimize-btn').click()
  await delay(300)

  // Verify continuous motion drift WITHIN a single stop
  const samples = []
  for (let s = 0; s < 5; s++) {
    const box = await page.getByTestId('nura-flying-actor').boundingBox()
    if (box) samples.push(box)
    if (s === 2) {
      const fixedBounds = await page.evaluate(() => ({
        sbTop: document.querySelector('.app-sidebar')?.getBoundingClientRect().top ?? -1,
        navTop: document.querySelector('.site-navbar')?.getBoundingClientRect().top ?? -1,
        dockVisible: Boolean(document.querySelector('[data-testid="nura-tour-dock"]')),
      }))
      assert.ok(Math.abs(fixedBounds.sbTop - 12) <= 2, `Expected sidebar pinned near top=12 during tour, got ${fixedBounds.sbTop}`)
      assert.ok(Math.abs(fixedBounds.navTop - 12) <= 2, `Expected navbar pinned near top=12 during tour, got ${fixedBounds.navTop}`)
      assert.equal(fixedBounds.dockVisible, true, 'nura-tour-dock must remain visible during tour')
    }
    await delay(360)
  }
  const minX = Math.min(...samples.map((b) => b.x))
  const maxX = Math.max(...samples.map((b) => b.x))
  const minY = Math.min(...samples.map((b) => b.y))
  const maxY = Math.max(...samples.map((b) => b.y))
  const withinStopDrift = Math.hypot(maxX - minX, maxY - minY)
  assert.ok(withinStopDrift > 15, `Expected continuous NURA movement inside stop (>15px), got ${withinStopDrift.toFixed(1)}px`)

  // Toggle BGM music button cleanly
  await page.getByTestId('tour-bgm-btn').click()
  await page.getByTestId('tour-bgm-btn').click()

  assert.ok(tourPlanCalls >= 1, `Expected /api/tour/plan >= 1, got ${tourPlanCalls}`)
  assert.ok(glbHits >= 1, `Expected /models/nura.glb >= 1, got ${glbHits}`)
  assert.equal(scriptedTtsCalls, 0, `Expected 0 live /api/tts calls during active scripted stops, got ${scriptedTtsCalls}`)

  // Hard Q&A Suite (multi-step Settings walkthrough, Extremes Compare, Ustyurt 20k Jan Cattle, slim popover auto-collapse)
  trackScriptedTts = false
  await page.getByTestId('tour-ask-btn').click()
  await page.getByTestId('nura-qa-box').waitFor({ state: 'visible', timeout: 8000 })
  await delay(250)
  await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'v17-nura-qa-popover-open.png') })

  async function askHardAndWait({ q, expectRoute, waitDomFn, screenshotName }) {
    if ((await page.getByTestId('nura-qa-input').count()) === 0) {
      await page.getByTestId('tour-ask-btn').click()
      await page.getByTestId('nura-qa-input').waitFor({ state: 'visible', timeout: 8000 })
    }
    await page.getByTestId('nura-qa-input').fill(q)
    const [ansRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/tour/answer') && r.request().method() === 'POST', { timeout: 35000 }),
      page.getByTestId('nura-qa-send').click(),
    ])
    assert.equal(ansRes.status(), 200, `Expected HTTP 200 from /api/tour/answer for "${q}"`)
    const ansJson = await ansRes.json()
    assert.ok(ansJson.steps && ansJson.steps.length >= 1, `Expected proof steps for "${q}"`)

    // Confirm QA input popover auto-collapsed during demonstration so page stays 100% clear
    assert.equal(await page.getByTestId('nura-qa-box').count(), 0, 'nura-qa-box must auto-collapse when NURA starts demonstrating')

    await page.waitForFunction(
      (route) => window.location.pathname.includes(route),
      expectRoute,
      { timeout: 35000 },
    )
    if (waitDomFn) {
      await page.waitForFunction(waitDomFn, null, { timeout: 35000 })
    }
    await delay(1400)
    await page.screenshot({ path: path.join(ARTIFACTS_DIR, screenshotName) })

    // Wait until multi-step visual demonstration completes (NURA caption holds final summary or askBtn ready)
    await page.waitForFunction(
      () => {
        const cap = document.querySelector('[data-testid="nura-caption-text"]')?.textContent?.trim() || ''
        return cap.length > 8 && !cap.includes('Preparing') && !cap.includes('o‘rganilib') && cap !== '…'
      },
      null,
      { timeout: 60000 },
    )
    return ansJson
  }

  const settingsAns = await askHardAndWait({
    q: 'Explain all features and details in Settings step by step',
    expectRoute: '/settings',
    waitDomFn: () => Boolean(document.querySelector('[data-testid="settings-card-lang"]')),
    screenshotName: 'v17-settings-hard-qa-walkthrough.png',
  })
  assert.ok(settingsAns.steps.length >= 4, `Settings walkthrough should cover >=4 cards, got ${settingsAns.steps.length}`)

  const compareAns = await askHardAndWait({
    q: 'Compare the highest and lowest elevation pastures',
    expectRoute: '/compare',
    waitDomFn: () => {
      const txt = document.querySelector('[data-testid="compare-cards"]')?.textContent || ''
      return txt.includes('Chimgan') && txt.includes('Aralkum')
    },
    screenshotName: 'v17-compare-extremes-hard-qa.png',
  })
  assert.equal(compareAns.steps[0].pasture_id, 'chimgan_bostanliq')
  assert.equal(compareAns.steps[0].compare_target_id, 'aralkum_saxaul')

  const plannerAns = await askHardAndWait({
    q: 'Ustyurtda yanvar oyida 20000 qoramolga yem qancha kunga yetadi?',
    expectRoute: '/planner',
    waitDomFn: () => {
      const pageEl = document.querySelector('[data-testid="planner-page"]')
      const slider = document.querySelector('[data-testid="planner-head-slider"]')
      const summary = document.querySelector('[data-testid="planner-summary"]')
      const select = pageEl?.querySelector('select')
      const txt = pageEl?.textContent || ''
      return (
        Boolean(pageEl && slider && summary && select) &&
        select.value === 'ustyurt_muynak' &&
        /20[\s,\u00a0]?000/.test(txt)
      )
    },
    screenshotName: 'v17-planner-ustyurt-20k-hard-qa.png',
  })
  assert.equal(plannerAns.steps[0].pasture_id, 'ustyurt_muynak')
  assert.equal(plannerAns.steps[0].month_index, 0)
  assert.equal(plannerAns.steps[0].head_count, 20000)

  const qaAudit = await page.evaluate(() => {
    const cap = (document.querySelector('[data-testid="nura-caption-text"]')?.textContent || '').trim()
    return { cap }
  })
  assert.equal(qaAudit.cap.includes('**'), false, `Raw '**' found in nura-caption-text`)
  await tourCtx.close()

  // =========================================================================
  // PART C: Once-Only 1-Minute Sneaky NURA Reminder (?nuraReminderMs=1200)
  // =========================================================================
  const remCtx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'no-preference',
  })
  await remCtx.addInitScript(() => {
    localStorage.setItem(
      'agropulse_prefs_v8',
      JSON.stringify({ lang: 'uz', ttsEngine: 'edge', sfxEnabled: true, bgmEnabled: true, nuraLowPower: false }),
    )
  })
  const remPage = await remCtx.newPage()
  remPage.on('pageerror', (e) => pageErrors.push(e.message))

  await remPage.goto(`${BASE_URL}/?nuraReminderMs=1100`, { waitUntil: 'domcontentloaded', timeout: 25000 })
  await remPage.locator('.preloader-overlay').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {})
  await dismissGuestModalIfShown(remPage)

  await remPage.getByTestId('nura-sneaky-actor').waitFor({ state: 'visible', timeout: 12000 })
  await remPage.getByTestId('nura-reminder-bubble').waitFor({ state: 'visible', timeout: 12000 })
  await delay(350)
  await remPage.screenshot({ path: path.join(ARTIFACTS_DIR, 'v15-nura-sneaky-reminder.png') })

  // Verify persistence across reload (MUST NOT show a second time!)
  await remPage.goto(`${BASE_URL}/?nuraReminderMs=700`, { waitUntil: 'domcontentloaded', timeout: 25000 })
  await remPage.locator('.preloader-overlay').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {})
  await dismissGuestModalIfShown(remPage)
  await delay(2200)
  assert.equal(await remPage.getByTestId('nura-sneaky-actor').count(), 0, 'Sneaky NURA reminder must show only ONCE')
  assert.equal(await remPage.getByTestId('nura-reminder-bubble').count(), 0, 'Reminder bubble must not repeat after reload')
  await remCtx.close()

  assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join(' | ')}`)

  console.log(
    JSON.stringify({
      ok: true,
      sidebarRoutes: ALL_SIDEBAR_TESTIDS.length,
      chatbotResetOk: true,
      settingsVendorClean: true,
      adminDiagnosticsOk: true,
      tourPlanCalls,
      glbHits,
      scriptedTtsCalls,
      withinStopDrift: Math.round(withinStopDrift),
      reminderOnceOnlyOk: true,
    }),
  )
} finally {
  await browser.close()
}
