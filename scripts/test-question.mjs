// Headless check: NPC yes/no questions — Oma asks, player answers Y and N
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
  () => window.__debug && window.__debug.npcs?.some((n) => n.def.id === 'oma'),
  { timeout: 60000 }
)
await new Promise((r) => setTimeout(r, 5000))

// park Oma right in front of the camera so she becomes the talk target
await page.evaluate(() => {
  const cam = window.__debug.camera
  const oma = window.__debug.npcs.find((n) => n.def.id === 'oma')
  oma.group.position.set(cam.position.x + 1, cam.position.y - 1.2, cam.position.z)
})
await new Promise((r) => setTimeout(r, 600))

const dlgState = () => page.evaluate(() => ({
  prompt: document.querySelector('.arc-prompt')?.classList.contains('arc-show'),
  text: document.querySelector('.arc-dlg-text')?.textContent || '',
  choices: document.querySelector('.arc-dlg-choices')?.classList.contains('arc-show'),
}))

console.log('before E:', JSON.stringify(await dlgState()))
await page.keyboard.press('e')
await new Promise((r) => setTimeout(r, 3500)) // let the question finish typing
const asked = await dlgState()
console.log('after E:', JSON.stringify(asked))
await page.screenshot({ path: '/tmp/question-asked.png' })

await page.keyboard.press('y')
await new Promise((r) => setTimeout(r, 5000)) // fortunes are long — let it type out
const answered = await dlgState()
console.log('after Y:', JSON.stringify(answered))
await page.screenshot({ path: '/tmp/question-answered.png' })

// second round: answer No this time
await page.keyboard.press('e')
await new Promise((r) => setTimeout(r, 3500))
await page.keyboard.press('n')
await new Promise((r) => setTimeout(r, 4000))
console.log('after N:', JSON.stringify(await dlgState()))

const ok = asked.choices && asked.text.includes('read your fate')
  && !answered.choices && answered.text.length > 40
console.log(ok ? 'PASS' : 'FAIL')
await browser.close()
process.exit(ok ? 0 : 1)
