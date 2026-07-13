// Headless check: 3D coin medallion renders and spins in the HUD
import puppeteer from 'puppeteer'

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)))
await page.goto('http://localhost:5180', { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__debug && window.__debug.ui, { timeout: 60000 })
await new Promise((r) => setTimeout(r, 6000))
await page.evaluate(() => window.__debug.ui.addCoins(42))
await new Promise((r) => setTimeout(r, 800))
const shots = []
for (let i = 0; i < 2; i++) {
  const path = `/tmp/coin3d-${i}.png`
  await page.screenshot({ path, clip: { x: 1000, y: 30, width: 280, height: 90 } })
  shots.push(path)
  await new Promise((r) => setTimeout(r, 900))
}
console.log('screenshots:', shots.join(' '))
await browser.close()
