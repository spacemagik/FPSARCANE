// Per-weapon settings: tune Gun 9 and Gun 3 differently, flip between them,
// and verify each gun re-arrives wearing its own tune (and untouched guns
// stay at stock settings). Reads REAL uniform values via the tune API and
// drives the GUI with 'input' events (the event lil-gui actually listens to).
import puppeteer from 'puppeteer'

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
page.on('pageerror', (e) => console.log('PAGEERROR:', e.message))

await page.goto('http://localhost:5180', { waitUntil: 'networkidle2', timeout: 90000 })
await page.evaluate(() => localStorage.removeItem('fpsarcane-gun-tune'))
await page.reload({ waitUntil: 'networkidle2' })
await page.waitForFunction(() => window.__debug?.gun, { timeout: 60000 })
await new Promise((r) => setTimeout(r, 5000))

const glowValue = () => page.evaluate(() => window.__debug.gun.tune.fx.uGlowIntensity.value)
const setGlowViaGui = (v) => page.evaluate((val) => {
  const rows = [...document.querySelectorAll('.lil-gui .controller')]
  const row = rows.find((r) => r.querySelector('.name')?.textContent === 'Glow intensity')
  const input = row.querySelector('input')
  input.value = val
  input.dispatchEvent(new Event('input', { bubbles: true }))
}, v)
const switchTo = async (name) => {
  await page.evaluate((n) => window.__debug.gun.tune.switchWeapon(n), name)
  await new Promise((r) => setTimeout(r, 3500)) // let the GLB load
}

const stock = await glowValue()
console.log('stock glow:', stock)

await setGlowViaGui(5)
console.log('after GUI tweak, uniform =', await glowValue(), '(want 5)')

await switchTo('Gun 3')
console.log('Gun 3 arrives with glow:', await glowValue(), `(want stock ${stock})`)
await setGlowViaGui(0.5)

await switchTo('Gun 9')
console.log('Gun 9 back with glow:', await glowValue(), '(want 5)')

await switchTo('Gun 5')
console.log('Gun 5 (untouched) glow:', await glowValue(), `(want stock ${stock})`)

await switchTo('Gun 3')
console.log('Gun 3 back with glow:', await glowValue(), '(want 0.5)')

const store = await page.evaluate(() => JSON.parse(localStorage.getItem('fpsarcane-gun-tune')))
console.log('saved tunes for:', Object.keys(store.perWeapon).join(', '), '| current:', store.current)

// refresh: current weapon + its tune must survive
await page.reload({ waitUntil: 'networkidle2' })
await page.waitForFunction(() => window.__debug?.gun, { timeout: 60000 })
await new Promise((r) => setTimeout(r, 5000))
console.log('after refresh, weapon:', await page.evaluate(() => window.__debug.gun.tune.weapon),
  'glow:', await glowValue(), '(want Gun 3 / 0.5)')

await browser.close()
console.log('DONE')
