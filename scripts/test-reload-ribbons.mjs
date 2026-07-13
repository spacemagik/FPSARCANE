// Fire a few bolts, then reload — the gun must stay steady while the
// ribbon swirl plays.
import puppeteer from 'puppeteer'

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
page.on('pageerror', (e) => console.log('PAGEERROR:', e.message))

await page.goto('http://localhost:5180', { waitUntil: 'networkidle2', timeout: 90000 })
await page.waitForFunction(() => window.__debug?.gun, { timeout: 60000 })
await new Promise((r) => setTimeout(r, 6000))

for (let i = 0; i < 5; i++) {
  await page.evaluate(() => window.__debug.gun.fire())
  await new Promise((r) => setTimeout(r, 150))
}
await page.evaluate(() => window.__debug.gun.reload())
await new Promise((r) => setTimeout(r, 700)) // mid-reload, swirl at full strength
await page.screenshot({ path: '/tmp/reload-mid.png' })
await new Promise((r) => setTimeout(r, 2500)) // reload done
await page.screenshot({ path: '/tmp/reload-done.png' })

await browser.close()
console.log('DONE')
