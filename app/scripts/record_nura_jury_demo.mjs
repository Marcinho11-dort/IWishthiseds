import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4173'
const CHROMIUM_PATH =
  process.env.CHROMIUM_PATH ||
  'C:/Users/User/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe'
const ARTIFACTS_DIR = 'C:/Users/User/.gemini/antigravity/brain/239fdfa9-5275-4f59-a139-b0f566c2ec62'
const TMP_VIDEO_DIR = path.join(ARTIFACTS_DIR, 'scratch', 'video_tmp')
const FINAL_VIDEO_PATH = path.join(ARTIFACTS_DIR, 'nura-jury-demo.webm')

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

fs.mkdirSync(TMP_VIDEO_DIR, { recursive: true })

const browser = await chromium.launch({
  executablePath: CHROMIUM_PATH,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})

let rawVideoPath = ''
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: TMP_VIDEO_DIR, size: { width: 1280, height: 720 } },
    reducedMotion: 'no-preference',
  })
  await context.addInitScript(() => {
    localStorage.setItem('agropulse_prefs_v8', JSON.stringify({ lang: 'uz', nuraLowPower: false }))
    localStorage.setItem('agropulse_nura_reminder_seen_v1', '1')
  })
  const page = await context.newPage()

  // 1. Home Atlas Cover + 3 Pastoralist Questions
  await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded', timeout: 25000 })
  await page.locator('.preloader-overlay').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {})
  const guestBtn = page.getByTestId('btn-enter-guest')
  if (await guestBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
    await guestBtn.click({ timeout: 5000 })
  }
  await page.getByTestId('btn-start-tour').waitFor({ state: 'visible', timeout: 15000 })
  await delay(2500)

  // 2. Open single-button NURA launcher -> Autonomous Dynamic Tour
  await page.getByTestId('btn-start-tour').click()
  const confirmBtn = page.getByTestId('btn-tour-confirm-start')
  await confirmBtn.waitFor({ state: 'visible', timeout: 30000 })
  await delay(1400)
  await confirmBtn.click()
  await page.getByTestId('nura-tour-dock').waitFor({ state: 'visible', timeout: 90000 })

  // 3. Step through the Jury Demo beats smoothly so each screen & 3D NURA animation is visible (~40s across beats)
  for (let beat = 0; beat < 7; beat += 1) {
    await delay(4200)
    const nextBtn = page.getByTestId('tour-next-btn')
    if (await nextBtn.isVisible().catch(() => false)) {
      const dis = await nextBtn.isDisabled().catch(() => true)
      if (!dis) await nextBtn.click()
    }
    const yesQaBtn = page.getByTestId('btn-tour-yes-qa')
    if (await yesQaBtn.isVisible().catch(() => false)) {
      await delay(1500)
      await yesQaBtn.click()
      break
    }
  }

  // 4. Ask 1 live Uzbek Visual Show-and-Prove Q&A question inside NURA Q&A popover
  if ((await page.getByTestId('nura-qa-input').count()) === 0) {
    const qaBtn = page.getByTestId('btn-tour-yes-qa')
    if (await qaBtn.isVisible().catch(() => false)) {
      await qaBtn.click()
    } else {
      const askBtn = page.getByTestId('tour-ask-btn')
      if (await askBtn.isVisible().catch(() => false)) {
        await askBtn.click()
      }
    }
  }
  await page.getByTestId('nura-qa-input').waitFor({ state: 'visible', timeout: 10000 })
  const answerDone = page
    .waitForResponse((r) => r.url().includes('/api/tour/answer') && r.request().method() === 'POST', { timeout: 30000 })
    .catch(() => null)
  await page.getByTestId('nura-qa-input').fill('3D mapda menga Zomin zonasining balandligini ko‘rsatib ber')
  await page.getByTestId('nura-qa-send').click()
  await answerDone
  await delay(6000)

  // 5. Exit tour cleanly showing AgroPulse AI widget restored
  const exitBtn = page.getByTestId('tour-exit-btn')
  if (await exitBtn.isVisible().catch(() => false)) {
    await exitBtn.click()
  }
  await delay(2000)

  const vid = page.video()
  await context.close()
  if (vid) {
    rawVideoPath = await vid.path()
  }
} finally {
  await browser.close()
}

assert.ok(rawVideoPath && fs.existsSync(rawVideoPath), 'Playwright did not produce a recorded video file')
fs.copyFileSync(rawVideoPath, FINAL_VIDEO_PATH)
fs.rmSync(TMP_VIDEO_DIR, { recursive: true, force: true })

const stat = fs.statSync(FINAL_VIDEO_PATH)
assert.ok(stat.size > 100 * 1024, `Recorded video unexpectedly small: ${stat.size} bytes`)
console.log('NURA_JURY_VIDEO_OK', JSON.stringify({ path: FINAL_VIDEO_PATH, bytes: stat.size }))
