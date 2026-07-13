// Headless check: do the placement gizmo arrows attach when a Props tab opens?
import puppeteer from 'puppeteer'

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
page.on('console', (m) => {
  const t = m.text()
  if (/error|fail|gizmo|prop/i.test(t)) console.log('[page]', t.slice(0, 200))
})
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)))

await page.goto('http://localhost:5180', { waitUntil: 'domcontentloaded' })

// wait for props to load
await page.waitForFunction(
  () => window.__debug && window.__debug.props && window.__debug.props.length >= 1,
  { timeout: 60000 }
)
await new Promise((r) => setTimeout(r, 3000))

const openFolder = async (title) => {
  return page.evaluate((t) => {
    const titles = [...document.querySelectorAll('.lil-gui .title')]
    const el = titles.find((x) => x.textContent.trim() === t)
    if (!el) return `folder "${t}" not found`
    el.click()
    return 'clicked'
  }, title)
}

console.log('open Props:', await openFolder('Props'))
await new Promise((r) => setTimeout(r, 300))
console.log('open Crate Vault:', await openFolder('Crate Vault'))
await new Promise((r) => setTimeout(r, 300))

const state = await page.evaluate(() => {
  const d = window.__debug
  const pc = d.placement
  const helper = pc.getHelper()
  let visibleParts = 0
  helper.traverse((o) => { if (o.visible && o.isMesh) visibleParts++ })
  return {
    attached: !!pc.object,
    attachedName: pc.object ? (pc.object.type + ' @ ' + JSON.stringify(pc.object.position, ['x','y','z'])) : null,
    enabled: pc.enabled,
    helperInScene: !!helper.parent,
    helperVisible: helper.visible,
    visibleParts,
    camera: JSON.stringify(pc.camera?.position, ['x','y','z']),
  }
})
console.log('GIZMO STATE:', JSON.stringify(state, null, 1))

await page.screenshot({ path: '/tmp/gizmo-test.png' })
await browser.close()
