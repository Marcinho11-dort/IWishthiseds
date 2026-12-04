import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const base = process.env.BASE_URL || 'http://127.0.0.1:5174'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || chromium.executablePath() })
try {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 890 }, reducedMotion: 'reduce' })
    await context.addInitScript(() => {
      if (!localStorage.getItem('agropulse_prefs_v8')) localStorage.setItem('agropulse_prefs_v8', '{"lang":"uz"}')
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    if (width === 1440) await page.route('**/api/health', r => r.fulfill({ status: 503, body: '{}' }))
    await page.goto(base + '/conditions', { waitUntil: 'domcontentloaded' })
    if (width === 1440) {
      await page.getByRole('alert').getByRole('button').waitFor()
      await page.unroute('**/api/health')
      await page.getByRole('alert').getByRole('button').click()
    }
    const guestBtn = page.getByTestId('btn-enter-guest')
    if (await guestBtn.isVisible({ timeout: 800 }).catch(() => false)) {
      await guestBtn.click({ timeout: 5000 })
    }
    const month = page.locator('.condition-tools select')
    const table = page.locator('.condition-table')
    const diary = page.locator('.condition-notebook')
    await page.route('**/api/pastures?month=11', r => r.fulfill({ status: 503, body: '{}' }))
    await month.selectOption('0')
    await page.getByRole('button', { name: 'Qayta urinish' }).waitFor()
    await page.unroute('**/api/pastures?month=11')
    await page.getByRole('button', { name: 'Qayta urinish' }).click()
    const expected = await page.evaluate(async () => {
      const [jan, dec] = await Promise.all([0, 11].map(async m => (await fetch('/api/pastures?month=' + m)).json()))
      return jan.pastures.map(p => ({
        id: p.id, name: p.name, delta: Math.round((p.ndvi - dec.pastures.find(d => d.id === p.id).ndvi) * 1000) / 1000,
      })).sort((a, b) => a.delta - b.delta || a.name.localeCompare(b.name))
    })
    await table.locator('tbody tr').first().waitFor()
    await page.waitForFunction(() => !document.querySelector('.condition-table tbody')?.innerText.includes('—'))
    assert.deepEqual(await table.locator('tbody th strong').allTextContents(), expected.map(p => p.name))
    assert.deepEqual((await table.locator('tbody td:last-child').allTextContents()).map(Number), expected.map(p => p.delta))
    await page.locator('.condition-tabs button').last().click()
    assert.equal(await table.locator('tbody tr').count(), expected.filter(p => p.delta < 0).length)
    await page.locator('.condition-tabs button').first().click()
    const target = expected.find(p => p.id !== 'zaamin_alpine')
    await table.getByRole('button', { name: target.name, exact: false }).click()
    assert.equal(await diary.locator(':scope > label select').inputValue(), target.id)
    await diary.locator('button[type=submit]').click()
    await diary.getByText('O‘t balandligi, suv holati yoki izohdan birini kiriting.').waitFor()
    await diary.locator('input[type=number]').fill('0')
    await diary.locator('form select').selectOption('dry')
    await diary.locator('textarea').fill('=test, "quruq"')
    await diary.locator('button[type=submit]').click()
    await diary.locator('.visit-history li').waitFor()
    const downloading = page.waitForEvent('download')
    await diary.getByRole('button', { name: /CSV/ }).click()
    const csv = await readFile(await (await downloading).path(), 'utf8')
    assert.ok(csv.includes(target.id) && csv.includes(',0,Qurigan,') && csv.includes("'=test") && csv.includes('""quruq""'))
    await diary.locator(':scope > label select').selectOption('zaamin_alpine')
    assert.equal(await diary.locator('.visit-history li').count(), 0)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await diary.locator(':scope > label select').selectOption(target.id)
    await diary.locator('.visit-history li').getByText('=test, "quruq"').waitFor()
    for (const [language, title] of [['ru', 'Состояние пастбищ'], ['en', 'Pasture conditions']]) {
      await page.getByTestId('header-lang-' + language).click()
      assert.equal(await page.locator('h1').innerText(), title)
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await diary.locator('a[href="/planner"]').click()
    await page.getByTestId('planner-page').waitFor()
    assert.equal(await page.getByTestId('planner-page').locator('select').first().inputValue(), target.id)
    assert.deepEqual(errors, [])
    console.log('Conditions, retry, January rollover, filters, notebook, CSV, languages and planner OK at ' + width + 'px')
    await context.close()
  }
} finally { await browser.close() }
