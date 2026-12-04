// Usage: node scripts/shot.mjs <url> <out.png> [width] [height] [waitMs] [--dump=window.__info]
import { chromium } from 'playwright-core'
const [url, out, w = '1440', h = '900', wait = '2500', ...rest] = process.argv.slice(2)
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
})
const page = await browser.newPage({ viewport: { width: +w, height: +h } })
page.on('console', m => { if (['error', 'warning'].includes(m.type())) console.log('[console.' + m.type() + ']', m.text().slice(0, 300)) })
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 300)))
await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(+wait)
await page.screenshot({ path: out })
const dump = rest.find(r => r.startsWith('--dump='))
if (dump) console.log(JSON.stringify(await page.evaluate(dump.slice(7)), null, 1))
await browser.close()
