// Headless check: the SAVE EVERYTHING button writes all three stores, and
// sprinting (Shift+W) makes the gun holster away, redrawn when stopping.
import puppeteer from 'puppeteer'

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
page.on('pageerror', (e) => console.log('PAGEERROR:', e.message))
page.on('console', (m) => {
  const t = m.text()
  if (t.startsWith('Saved:') || t.includes('Gun loaded')) console.log('CONSOLE:', t)
})

await page.goto('http://localhost:5180', { waitUntil: 'networkidle2', timeout: 90000 })
await page.waitForFunction(() => window.__debug?.gun, { timeout: 60000 })
await new Promise((r) => setTimeout(r, 4000)) // let everything load

// ---- SAVE EVERYTHING button ----
const clicked = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.lil-gui button')]
    .find((b) => b.textContent.includes('SAVE EVERYTHING'))
  if (!btn) return false
  btn.click()
  return true
})
console.log('save button found + clicked:', clicked)
await new Promise((r) => setTimeout(r, 300))
const stores = await page.evaluate(() => ({
  npc: !!localStorage.getItem('fpsarcane-npc-placements'),
  prop: !!localStorage.getItem('fpsarcane-prop-placements'),
  gun: !!localStorage.getItem('fpsarcane-gun-tune'),
}))
console.log('localStorage stores present:', JSON.stringify(stores))

// ---- sprint hides the gun ----
const kbd = (type, key) => page.evaluate(([t, k]) => {
  window.dispatchEvent(new KeyboardEvent(t, { key: k, bubbles: true }))
}, [type, key])

await page.screenshot({ path: '/tmp/sprint-before.png' })
await kbd('keydown', 'w')
await kbd('keydown', 'Shift')
await new Promise((r) => setTimeout(r, 2000)) // run for a bit
await page.screenshot({ path: '/tmp/sprint-during.png' })
await kbd('keyup', 'Shift')
await kbd('keyup', 'w')
await new Promise((r) => setTimeout(r, 2000)) // gun should redraw
await page.screenshot({ path: '/tmp/sprint-after.png' })

await browser.close()
console.log('DONE')
