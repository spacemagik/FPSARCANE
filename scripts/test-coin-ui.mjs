// Headless check: coin counter + flying coins use the emerald coin art
import puppeteer from 'puppeteer'

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
await page.goto('http://localhost:5180', { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__debug && window.__debug.ui, { timeout: 60000 })
await new Promise((r) => setTimeout(r, 4000))

await page.evaluate(() => {
  const d = window.__debug
  const pos = d.camera.position.clone()
  pos.z -= 4
  pos.y -= 0.5
  d.ui.flyCoins(pos, d.camera, 25, 9)
})
await new Promise((r) => setTimeout(r, 600))
await page.screenshot({ path: '/tmp/coin-fly.png' })
await new Promise((r) => setTimeout(r, 2500))
await page.screenshot({ path: '/tmp/coin-landed.png', clip: { x: 900, y: 0, width: 380, height: 140 } })
console.log('coins after:', await page.evaluate(() => window.__debug.ui.coins))
await browser.close()
