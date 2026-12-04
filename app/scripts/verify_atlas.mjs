import assert from 'node:assert/strict'
import path from 'node:path'
import { chromium } from 'playwright-core'

const base = process.env.BASE_URL || 'http://127.0.0.1:5173'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  for (const [width, lang, reduced] of [[1440, 'uz', false], [390, 'uz', false], [768, 'ru', true], [320, 'en', true]]) {
    const context = await browser.newContext({
      viewport: { width, height: width === 1440 ? 900 : 844 },
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    })
    await context.addInitScript(value => localStorage.setItem('agropulse_prefs_v8', JSON.stringify({ lang: value })), lang)
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    try {
      await page.goto(base, { waitUntil: 'domcontentloaded' })
      const guestBtn = page.getByTestId('btn-enter-guest')
      if (await guestBtn.isVisible({ timeout: 800 }).catch(() => false)) {
        await guestBtn.click({ timeout: 5000 })
      }
      await page.locator('.atlas-cover[data-ready="true"]').waitFor()
      await page.waitForFunction(() => document.querySelector('.atlas-landscape img')?.naturalWidth > 0)
      await page.waitForFunction(() => document.querySelector('.atlas-curve path') !== null)
      const viewportFits = await page.evaluate(() => {
        const rect = document.querySelector('.atlas-console').getBoundingClientRect()
        return rect.left >= 0 && rect.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth
      })
      assert.ok(viewportFits, 'The station console should fit the viewport')
      if (reduced) {
        assert.equal(await page.locator('.atlas-transit').count(), 0)
        assert.equal(await page.locator('.atlas-map-sweep').evaluate(el => el.getAnimations().length), 0)
      } else {
        assert.ok(await page.locator('.atlas-map-sweep').evaluate(el => el.getAnimations().length > 0))
      }
      if (process.env.ARTIFACT_DIR) {
        await page.waitForTimeout(1350)
        await page.screenshot({ path: path.join(process.env.ARTIFACT_DIR, `atlas-${width}.jpg`), quality: 85 })
      }

      await page.locator('#atlas-zone').selectOption('central_kyzylkum')
      await page.locator('#atlas-month').selectOption('8')
      const source = await page.evaluate(async () => (await fetch('/api/pastures?month=8')).json())
      const zone = source.pastures.find(p => p.id === 'central_kyzylkum')
      await page.waitForFunction(value => document.querySelector('.atlas-reading strong')?.textContent === value, zone.ndvi.toFixed(2))
      assert.equal(await page.locator('.atlas-landscape img').getAttribute('src'), zone.panorama)
      const search = page.locator('.atlas-filter input')
      await search.fill('Nuratau')
      assert.ok(await page.getByTestId('national-24-directory').locator('.card-block').count() > 0)
      await search.fill('no-such-station-xyz')
      await page.getByTestId('national-24-directory').getByRole('status').waitFor()
      await search.fill('Nuratau')
      await page.getByTestId('compare-with-nuratau_piedmont').click()
      const comparison = page.getByTestId('compare-page')
      await comparison.waitFor()
      assert.equal(await comparison.locator('select').first().inputValue(), zone.id)
      assert.equal(await comparison.locator('select').last().inputValue(), 'nuratau_piedmont')
      await comparison.locator('h3').first().waitFor()
      assert.ok(await page.evaluate(() => window.scrollY < 8), 'Comparison should open at the top')
      await page.getByTestId('nav-home').click()
      await page.getByTestId('atlas-cover').waitFor()
      assert.equal(await page.locator('#atlas-month').inputValue(), '8')
      assert.equal(await page.locator('#atlas-zone').inputValue(), zone.id)
      assert.deepEqual(errors, [])
      console.log('Passed', { width, lang, reduced })
    } finally {
      await context.close()
    }
  }
} finally {
  await browser.close()
}
