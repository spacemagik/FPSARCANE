// Headless check: wandering NPCs actually move across the floor over time
import puppeteer from 'puppeteer'

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)))
await page.goto('http://localhost:5180', { waitUntil: 'domcontentloaded' })
await page.waitForFunction(
  () => window.__debug && window.__debug.npcs && window.__debug.npcs.length >= 15,
  { timeout: 60000 }
)
// wait for the collider so floors exist
await page.waitForFunction(
  () => window.__debug.npcs.some((n) => n.wander),
  { timeout: 30000 }
)
await new Promise((r) => setTimeout(r, 6000))

const snap = () => page.evaluate(() =>
  window.__debug.npcs.filter((n) => n.wander).map((n) => ({
    name: n.def.name,
    x: +n.group.position.x.toFixed(2),
    y: +n.group.position.y.toFixed(2),
    z: +n.group.position.z.toFixed(2),
    timeScale: +n.mixer.timeScale.toFixed(2),
  }))
)
const a = await snap()
await new Promise((r) => setTimeout(r, 15000))
const b = await snap()
for (let i = 0; i < a.length; i++) {
  const d = Math.hypot(b[i].x - a[i].x, b[i].z - a[i].z)
  console.log(`${a[i].name}: moved ${d.toFixed(2)}m  (y ${a[i].y} -> ${b[i].y}, timeScale ${b[i].timeScale})`)
}
await browser.close()
