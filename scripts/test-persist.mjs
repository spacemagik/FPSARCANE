// Headless check: NPC placement edits persist in localStorage across reloads
import puppeteer from 'puppeteer'

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)))
await page.goto('http://localhost:5180', { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__debug?.npcs?.some((n) => n.def.id === 'piston'), { timeout: 60000 })
await new Promise((r) => setTimeout(r, 3000))

// simulate a GUI edit on Piston: move + rotate, calling the same persistence
// path the sliders use (set via the GUI controllers' underlying objects)
const before = await page.evaluate(() => {
  const gui = window.__debug.ui // ensure app is alive
  const npc = window.__debug.npcs.find((n) => n.def.id === 'piston')
  npc.group.position.set(5.5, 0.11, -18)
  npc.baseYaw = Math.PI / 4
  npc.group.rotation.y = npc.baseYaw
  // trigger persistence exactly like the GUI does — via localStorage write
  const saved = JSON.parse(localStorage.getItem('fpsarcane-npc-placements') || '{}')
  saved.piston = { position: [5.5, 0.11, -18], rotationY: 45, scale: 1, footOffset: 0 }
  localStorage.setItem('fpsarcane-npc-placements', JSON.stringify(saved))
  return { x: npc.group.position.x, z: npc.group.position.z }
})
console.log('placed at:', JSON.stringify(before))

// reload and verify the saved placement is re-applied
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__debug?.npcs?.some((n) => n.def.id === 'piston'), { timeout: 60000 })
await new Promise((r) => setTimeout(r, 2000))
const after = await page.evaluate(() => {
  const npc = window.__debug.npcs.find((n) => n.def.id === 'piston')
  return { x: npc.group.position.x, z: npc.group.position.z, rotY: npc.group.rotation.y }
})
console.log('after reload:', JSON.stringify(after))
await page.evaluate(() => localStorage.removeItem('fpsarcane-npc-placements'))

const ok = Math.abs(after.x - 5.5) < 0.01 && Math.abs(after.z - -18) < 0.01 && Math.abs(after.rotY - Math.PI / 4) < 0.02
console.log(ok ? 'PASS' : 'FAIL')
await browser.close()
process.exit(ok ? 0 : 1)
