// Screenshot the gun at several candidate orientations to pick the right one
import puppeteer from 'puppeteer'

const candidates = [
  [0, 90, 0], [0, -90, 0],
  [-90, 90, 0], [-90, -90, 0],
  [90, 90, 0], [90, -90, 0],
]

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
await page.goto('http://localhost:5180', { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__debug?.gun, { timeout: 60000 })
await new Promise((r) => setTimeout(r, 7000))
await page.evaluate(() => localStorage.removeItem('fpsarcane-gun-tune'))

for (const [x, y, z] of candidates) {
  await page.evaluate((rx, ry, rz) => window.__debug.gun.tune.setRotation(rx, ry, rz), x, y, z)
  await new Promise((r) => setTimeout(r, 400))
  await page.screenshot({
    path: `/tmp/gunrot_${x}_${y}_${z}.png`,
    clip: { x: 620, y: 300, width: 660, height: 500 },
  })
}
console.log('done')
await browser.close()
