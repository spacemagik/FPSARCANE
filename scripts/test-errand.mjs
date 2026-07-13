// Headless check: full courier errand loop — offer, accept, deliver, get paid
import puppeteer from 'puppeteer'

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)))
await page.goto('http://localhost:5180', { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__debug?.errands && window.__debug?.npcs?.length > 5, { timeout: 60000 })
// wait until the errand system hooks all participants (marker appears)
await page.waitForFunction(() => {
  const e = window.__debug.errands
  return e.state === 'available' && window.__debug.npcs.find((n) => n.def.id === e.current.giver)
}, { timeout: 60000 })
await new Promise((r) => setTimeout(r, 4000))

const info = await page.evaluate(() => {
  const e = window.__debug.errands
  return { state: e.state, giver: e.current.giver, receiver: e.current.receiver, title: e.current.title, reward: e.current.reward }
})
console.log('errand:', JSON.stringify(info))

const moveNpc = (id) => page.evaluate((npcId) => {
  const cam = window.__debug.camera
  const npc = window.__debug.npcs.find((n) => n.def.id === npcId)
  npc.group.position.set(cam.position.x + 1, cam.position.y - 1.2, cam.position.z)
}, id)
const dlg = () => page.evaluate(() => ({
  text: document.querySelector('.arc-dlg-text')?.textContent || '',
  choices: document.querySelector('.arc-dlg-choices')?.classList.contains('arc-show'),
  quest: document.querySelector('.arc-quest-title')?.textContent || '',
  status: document.querySelector('.arc-quest-status')?.textContent || '',
  coins: window.__debug.ui.coins,
  state: window.__debug.errands.state,
}))

// 1. walk up to the giver and press E — they should offer the job
await moveNpc(info.giver)
await new Promise((r) => setTimeout(r, 500))
await page.keyboard.press('e')
await new Promise((r) => setTimeout(r, 4000))
console.log('offer:', JSON.stringify(await dlg()))
await page.screenshot({ path: '/tmp/errand-offer.png' })

// 2. accept with Y — quest tracker should begin
await page.keyboard.press('y')
await new Promise((r) => setTimeout(r, 3500))
console.log('accepted:', JSON.stringify(await dlg()))

// 3. move the giver away, bring the receiver over, press E — payout
await page.evaluate((id) => {
  const npc = window.__debug.npcs.find((n) => n.def.id === id)
  npc.group.position.set(999, 0, 999)
}, info.giver)
await moveNpc(info.receiver)
await new Promise((r) => setTimeout(r, 500))
await page.keyboard.press('e')
await new Promise((r) => setTimeout(r, 4500))
const done = await dlg()
console.log('delivered:', JSON.stringify(done))
await page.screenshot({ path: '/tmp/errand-paid.png' })

const ok = done.state === 'cooldown' && done.coins >= info.reward
console.log(ok ? 'PASS' : 'FAIL')
await browser.close()
process.exit(ok ? 0 : 1)
