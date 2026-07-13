// Headless check: gun color-grade shader compiles, reload keeps the gun
// steady but shows ribbons, and the new animator folders exist in the GUI.
import puppeteer from 'puppeteer'

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
let shaderError = false
page.on('pageerror', (e) => console.log('PAGEERROR:', e.message))
page.on('console', (m) => {
  const t = m.text()
  if (/THREE|shader|GLSL/i.test(t) && /error/i.test(t)) {
    shaderError = true
    console.log('SHADER ERROR:', t.slice(0, 400))
  }
})

await page.goto('http://localhost:5180', { waitUntil: 'networkidle2', timeout: 90000 })
await page.waitForFunction(() => window.__debug?.gun, { timeout: 60000 })
await new Promise((r) => setTimeout(r, 6000))

// GUI folders present?
const folders = await page.evaluate(() =>
  [...document.querySelectorAll('.lil-gui .title')].map((t) => t.textContent.trim())
)
const wanted = ['Glow / Liquid', 'Gun post (color grade)', 'Particles', 'Bullets', 'Recoil', 'Idle sway shape', 'Reload magic']
for (const w of wanted) console.log(`folder "${w}":`, folders.includes(w) ? 'OK' : 'MISSING')

await page.screenshot({ path: '/tmp/gun-base.png' })

// crank contrast + saturation through the GUI-bound uniforms to prove the
// grade shader is live (find the controllers by their labels)
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.lil-gui .controller')]
  const set = (label, v) => {
    const row = rows.find((r) => r.querySelector('.name')?.textContent === label)
    const input = row?.querySelector('input[type=number], input:not([type=checkbox])')
    if (!input) return
    input.value = v
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
  set('Contrast', 1.8)
  set('Saturation', 1.9)
})
await new Promise((r) => setTimeout(r, 800))
await page.screenshot({ path: '/tmp/gun-graded.png' })

// reload: gun should stay put, ribbons should appear
await page.evaluate(() => window.__debug.gun.reload())
await new Promise((r) => setTimeout(r, 800)) // mid-reload
await page.screenshot({ path: '/tmp/gun-reload.png' })

console.log('shader errors:', shaderError)
await browser.close()
console.log('DONE')
