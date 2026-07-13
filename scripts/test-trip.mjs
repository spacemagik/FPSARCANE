// Headless check: Bufo's tincture trip effect ramps up and comes back down
import puppeteer from 'puppeteer'

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)))
await page.goto('http://localhost:5180', { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__debug && window.__debug.camera, { timeout: 60000 })
await new Promise((r) => setTimeout(r, 6000))

await page.screenshot({ path: '/tmp/trip-before.png' })
await page.evaluate(() => window.dispatchEvent(new CustomEvent('bufo-trip', { detail: { duration: 9000 } })))
await new Promise((r) => setTimeout(r, 1500))
await page.screenshot({ path: '/tmp/trip-early.png' })
await new Promise((r) => setTimeout(r, 2500))
await page.screenshot({ path: '/tmp/trip-mid.png' })
await new Promise((r) => setTimeout(r, 3500))
await page.screenshot({ path: '/tmp/trip-peak.png' })
await new Promise((r) => setTimeout(r, 7000))
await page.screenshot({ path: '/tmp/trip-after.png' })
console.log('done: /tmp/trip-before.png /tmp/trip-early.png /tmp/trip-mid.png /tmp/trip-peak.png /tmp/trip-after.png')
await browser.close()
