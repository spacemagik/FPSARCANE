// Headless check: dragging the gizmo's X arrow actually moves the prop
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
  () => window.__debug && window.__debug.props && window.__debug.props.length >= 1,
  { timeout: 60000 }
)
await new Promise((r) => setTimeout(r, 3000))

const openFolder = (t) => page.evaluate((t) => {
  const el = [...document.querySelectorAll('.lil-gui .title')].find((x) => x.textContent.trim() === t)
  if (el) el.click()
  return !!el
}, t)

await openFolder('Props')
await new Promise((r) => setTimeout(r, 200))
await openFolder('Crate Vault')
await new Promise((r) => setTimeout(r, 500))

// project the gizmo center and a point along +X onto the screen
const pts = await page.evaluate(() => {
  const d = window.__debug
  const obj = d.placement.object
  const cam = d.placement.camera
  const project = (x, y, z) => {
    const v = { x, y, z }
    const THREE_project = new DOMPoint() // placeholder
    // manual projection via camera matrices
    const vec = new (Object.getPrototypeOf(obj.position).constructor)(x, y, z)
    vec.project(cam)
    return { x: (vec.x * 0.5 + 0.5) * innerWidth, y: (-vec.y * 0.5 + 0.5) * innerHeight }
  }
  const p = obj.position
  return {
    start: project(p.x, p.y, p.z),
    end: project(p.x + 0.7, p.y, p.z),
    before: { x: p.x, y: p.y, z: p.z },
  }
})
console.log('screen points:', JSON.stringify(pts))

// drag from just outside center along the X arrow
const sx = pts.start.x + (pts.end.x - pts.start.x) * 0.75
const sy = pts.start.y + (pts.end.y - pts.start.y) * 0.75
await page.mouse.move(sx, sy)
await new Promise((r) => setTimeout(r, 200))
await page.mouse.down()
await new Promise((r) => setTimeout(r, 100))
await page.mouse.move(sx + 80, sy, { steps: 10 })
await new Promise((r) => setTimeout(r, 100))
await page.mouse.up()
await new Promise((r) => setTimeout(r, 400))

const after = await page.evaluate(() => {
  const p = window.__debug.placement.object?.position || window.__debug.props[0].group.position
  return { x: p.x, y: p.y, z: p.z, locked: document.pointerLockElement !== null }
})
console.log('before:', JSON.stringify(pts.before))
console.log('after :', JSON.stringify(after))
const moved = Math.abs(after.x - pts.before.x) + Math.abs(after.z - pts.before.z) > 0.05
console.log(moved ? 'DRAG MOVED THE PROP — PASS' : 'prop did not move — FAIL')

await page.screenshot({ path: '/tmp/gizmo-drag.png' })
await browser.close()
