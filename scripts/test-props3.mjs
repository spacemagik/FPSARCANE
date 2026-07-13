// Headless check: new props load; quest items stay hidden until quest starts
import puppeteer from 'puppeteer'

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)))
page.on('console', (m) => { if (/Failed to load prop/.test(m.text())) console.log('[console]', m.text()) })
await page.goto('http://localhost:5180', { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__debug?.props?.length >= 11, { timeout: 90000 })
await new Promise((r) => setTimeout(r, 2000))

const before = await page.evaluate(() =>
  window.__debug.props.map((p) => ({ name: p.def.name, visible: p.group.visible }))
)
console.log('loaded props:')
for (const p of before) console.log(` - ${p.name}: visible=${p.visible}`)

// start Gizmo's quest by talking to him (move him to the camera first)
await page.evaluate(() => {
  const cam = window.__debug.camera
  const gizmo = window.__debug.npcs.find((n) => n.def.id === 'gizmo')
  gizmo.group.position.set(cam.position.x + 1, cam.position.y - 1.2, cam.position.z)
})
await new Promise((r) => setTimeout(r, 500))
await page.keyboard.press('e')
await new Promise((r) => setTimeout(r, 1500))

const after = await page.evaluate(() => ({
  quest: window.__debug.quest.state,
  chest: window.__debug.props.find((p) => p.def.name === 'Emerald Gate Chest')?.group.visible,
  elixir: window.__debug.props.find((p) => p.def.name === 'Elixir of the Ancient')?.group.visible,
}))
console.log('after quest start:', JSON.stringify(after))

const hiddenBefore = before.filter((p) => /Chest|Elixir/.test(p.name)).every((p) => !p.visible)
const ok = before.length >= 11 && hiddenBefore && after.chest === true && after.elixir === true
console.log(ok ? 'PASS' : 'FAIL')
await browser.close()
process.exit(ok ? 0 : 1)
