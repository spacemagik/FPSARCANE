// Headless check: the game's Weapon dropdown swaps gun models, and the
// gun-animator's Weapon dropdown loads models from /guns/.
import puppeteer from 'puppeteer'

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})

async function newPage() {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 800 })
  page.on('pageerror', (e) => console.log('PAGEERROR:', e.message))
  page.on('console', (m) => {
    const t = m.text()
    if (t.includes('Gun loaded') || t.includes('Failed to load weapon')) console.log('CONSOLE:', t)
  })
  return page
}

// ---- game: switch weapons through the debug hook ----
{
  const page = await newPage()
  await page.goto('http://localhost:5180', { waitUntil: 'networkidle2', timeout: 90000 })
  await page.waitForFunction(() => window.__debug?.gun, { timeout: 60000 })

  const startWeapon = await page.evaluate(() => window.__debug.gun.tune.weapon)
  console.log('game start weapon:', startWeapon)

  for (const w of ['Gun 3', 'Classic (rigged)']) {
    await page.evaluate((name) => window.__debug.gun.tune.switchWeapon(name), w)
    await page.waitForFunction(
      (name) => window.__debug.gun.tune.weapon === name,
      { timeout: 30000 }, w
    )
    await new Promise((r) => setTimeout(r, 4000)) // let the GLB load + settle
    await page.screenshot({ path: `/tmp/weapon-${w.replace(/[^a-z0-9]/gi, '')}.png` })
    console.log('game switched to:', w)
  }

  const saved = await page.evaluate(() => localStorage.getItem('fpsarcane-gun-tune'))
  console.log('saved tune current:', JSON.parse(saved)?.current)
  await page.close()
}

// ---- animator: drive the lil-gui Weapon <select> ----
{
  const page = await newPage()
  await page.goto('http://localhost:5181', { waitUntil: 'networkidle2', timeout: 90000 })
  await new Promise((r) => setTimeout(r, 3000))

  const ok = await page.evaluate(() => {
    const sel = [...document.querySelectorAll('.lil-gui select')]
      .find((s) => [...s.options].some((o) => o.text === 'Gun 5'))
    if (!sel) return false
    sel.value = [...sel.options].find((o) => o.text === 'Gun 5').value
    sel.dispatchEvent(new Event('change'))
    return true
  })
  console.log('animator dropdown found + changed:', ok)
  await new Promise((r) => setTimeout(r, 5000))
  await page.screenshot({ path: '/tmp/animator-gun5.png' })
  await page.close()
}

await browser.close()
console.log('DONE')
