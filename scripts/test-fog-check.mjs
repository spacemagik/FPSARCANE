// Quick visual check after the fog open-street confinement change.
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
await new Promise((r) => setTimeout(r, 8000)) // collider + fog settle

const puffCount = await page.evaluate(() => {
  // fog puffs fade in from 0 — count how many have real opacity
  const mist = window.__debug?.mist
  if (!mist) return 'no mist debug'
  return mist.puffs.filter((p) => p.sprite.material.opacity > 0.05).length
})
console.log('visible fog puffs:', puffCount)
await page.screenshot({ path: '/tmp/fog-check.png' })
await browser.close()
console.log('DONE')
