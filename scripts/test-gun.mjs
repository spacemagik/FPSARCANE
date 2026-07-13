// Headless check: gun viewmodel looks right (orientation, scale, firing)
import puppeteer from 'puppeteer'

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)))
page.on('console', (m) => { if (/Gun loaded|gun/i.test(m.text())) console.log('[console]', m.text()) })
await page.goto('http://localhost:5180', { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__debug && window.__debug.camera, { timeout: 60000 })
await new Promise((r) => setTimeout(r, 7000))
await page.screenshot({ path: '/tmp/gun-view.png' })

// fire a few shots to see the muzzle flash position
await page.mouse.click(640, 400) // lock pointer
await new Promise((r) => setTimeout(r, 600))
await page.mouse.down()
await new Promise((r) => setTimeout(r, 120))
await page.screenshot({ path: '/tmp/gun-fire.png' })
await page.mouse.up()
console.log('shots: /tmp/gun-view.png /tmp/gun-fire.png')
await browser.close()
