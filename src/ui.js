// Arcane UI kit — the game's diegetic RPG interface. Gold-etched glass
// panels, a spinning coin medallion with fly-in coin animations, a quest
// tracker with kill sigils, an ornate talk prompt, and a typewriter
// dialogue plate. Everything shares one palette: undercity teal glass,
// lantern gold, soft arcane glow.

import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;900&display=swap');

.arc { position: fixed; z-index: 1002; pointer-events: none; }

.arc-panel {
  background: linear-gradient(175deg, rgba(10, 26, 32, 0.82), rgba(5, 12, 18, 0.9));
  border: 1px solid rgba(255, 210, 87, 0.38);
  box-shadow: inset 0 0 26px rgba(64, 224, 208, 0.06), 0 4px 18px rgba(0, 0, 0, 0.55);
  clip-path: polygon(10px 0, calc(100% - 10px) 0, 100% 10px, 100% calc(100% - 10px),
                     calc(100% - 10px) 100%, 10px 100%, 0 calc(100% - 10px), 0 10px);
  backdrop-filter: blur(3px);
}

/* ---------------- coins ---------------- */
.arc-coins {
  top: 44px; right: 16px;
  display: flex; align-items: center; gap: 10px;
  padding: 8px 16px 8px 10px;
  opacity: 0; transform: translateY(-6px);
  transition: opacity 0.5s, transform 0.5s;
}
.arc-coins.arc-show { opacity: 1; transform: none; }
.arc-coins.arc-pop { animation: arcpop 0.28s ease; }
@keyframes arcpop { 40% { transform: scale(1.12); } 100% { transform: scale(1); } }

.arc-coin-medal {
  width: 38px; height: 38px;
  filter: drop-shadow(0 0 7px rgba(64, 224, 208, 0.8));
}
.arc-coin-medal canvas { width: 100%; height: 100%; display: block; }
@keyframes arccoinspin { 0%, 100% { transform: scaleX(1); } 50% { transform: scaleX(0.22); } }

.arc-coin-count {
  font-family: 'Cinzel', Georgia, serif; font-weight: 700; font-size: 21px;
  color: #8ff0dd; text-shadow: 0 0 12px rgba(64, 224, 208, 0.65), 0 2px 3px rgba(0,0,0,0.8);
  min-width: 34px; text-align: right; letter-spacing: 0.04em;
}

.arc-flycoin {
  position: fixed; z-index: 1004; pointer-events: none;
  width: 22px; height: 22px;
  background: url('/ui/coin.png') center / contain no-repeat;
  filter: drop-shadow(0 0 8px rgba(64, 224, 208, 0.95));
  animation: arccoinspin 0.5s linear infinite;
}

/* ---------------- quest tracker ---------------- */
.arc-quest {
  top: 104px; right: 16px; width: 210px;
  padding: 10px 14px 12px;
  opacity: 0; transform: translateX(14px);
  transition: opacity 0.6s, transform 0.6s;
}
.arc-quest.arc-show { opacity: 1; transform: none; }
.arc-quest.arc-fade { opacity: 0; transform: translateX(14px); transition: opacity 1.4s, transform 1.4s; }

.arc-quest-title {
  font-family: 'Cinzel', Georgia, serif; font-weight: 900; font-size: 15px;
  letter-spacing: 0.14em; color: #ffd257;
  text-shadow: 0 0 10px rgba(255, 200, 60, 0.5);
  border-bottom: 1px solid rgba(255, 210, 87, 0.25);
  padding-bottom: 5px; margin-bottom: 4px;
}
.arc-quest-sub {
  font-family: Georgia, serif; font-style: italic; font-size: 11.5px;
  color: #8fd8cf; margin-bottom: 8px; letter-spacing: 0.04em;
}
.arc-quest-pips { display: flex; gap: 9px; margin-bottom: 4px; }
.arc-pip {
  width: 13px; height: 13px; transform: rotate(45deg);
  background: radial-gradient(circle at 40% 35%, #b8fff4, #37c9b8 60%, #0d5a52);
  box-shadow: 0 0 9px rgba(64, 224, 208, 0.8);
  border: 1px solid rgba(184, 255, 244, 0.5);
  transition: background 0.3s, box-shadow 0.3s;
}
.arc-pip.dead {
  background: radial-gradient(circle at 40% 35%, #4a2c20, #241410 65%, #0c0605);
  box-shadow: 0 0 4px rgba(255, 110, 40, 0.25);
  border-color: rgba(255, 150, 60, 0.3);
}
.arc-pip.flare { animation: arcflare 0.55s ease; }
@keyframes arcflare {
  0% { background: #fff3c0; box-shadow: 0 0 22px rgba(255, 200, 60, 1); transform: rotate(45deg) scale(1.7); }
  100% { transform: rotate(45deg) scale(1); }
}
.arc-quest-status {
  font-family: 'Cinzel', Georgia, serif; font-weight: 700; font-size: 12px;
  letter-spacing: 0.1em; color: #8fd8cf; min-height: 15px; margin-top: 3px;
}
.arc-quest-status.gold { color: #ffe9a0; animation: arcpulse 1.3s ease-in-out infinite; }
@keyframes arcpulse { 50% { opacity: 0.45; text-shadow: 0 0 14px rgba(255, 200, 60, 0.9); } }
.arc-quest-status.paid {
  color: #ffd257; animation: none;
  text-shadow: 0 0 16px rgba(255, 200, 60, 0.9);
}

/* ---------------- talk prompt ---------------- */
.arc-prompt {
  bottom: 92px; left: 50%; transform: translateX(-50%);
  display: none; align-items: center; gap: 11px;
  padding: 7px 18px 7px 9px;
}
.arc-prompt.arc-show { display: flex; }
.arc-key {
  width: 26px; height: 26px; display: flex; align-items: center; justify-content: center;
  font-family: 'Cinzel', Georgia, serif; font-weight: 900; font-size: 15px;
  color: #ffe9a0; border: 1px solid rgba(255, 210, 87, 0.65); border-radius: 4px;
  background: linear-gradient(180deg, rgba(255, 210, 87, 0.16), rgba(255, 210, 87, 0.03));
  box-shadow: 0 0 10px rgba(255, 200, 60, 0.35), inset 0 -2px 3px rgba(0,0,0,0.5);
  transform: rotate(45deg); animation: arckeypulse 1.6s ease-in-out infinite;
}
.arc-key > i { transform: rotate(-45deg); font-style: normal; }
@keyframes arckeypulse { 50% { box-shadow: 0 0 18px rgba(255, 200, 60, 0.7), inset 0 -2px 3px rgba(0,0,0,0.5); } }
.arc-prompt-text {
  font-family: 'Cinzel', Georgia, serif; font-weight: 700; font-size: 15px;
  letter-spacing: 0.08em; color: #e6f4f2;
  text-shadow: 0 0 10px rgba(64, 224, 208, 0.45), 0 2px 3px rgba(0,0,0,0.8);
}

/* ---------------- dialogue plate ---------------- */
.arc-dialogue {
  bottom: 138px; left: 50%; transform: translateX(-50%) translateY(8px);
  width: min(640px, 82vw); padding: 16px 24px 15px;
  opacity: 0; transition: opacity 0.3s, transform 0.3s;
  z-index: 1003;
}
.arc-dialogue.arc-show { opacity: 1; transform: translateX(-50%); }
.arc-dlg-name {
  display: flex; align-items: center; gap: 10px;
  font-family: 'Cinzel', Georgia, serif; font-weight: 900; font-size: 14px;
  letter-spacing: 0.22em; color: #ffd257; text-transform: uppercase;
  text-shadow: 0 0 10px rgba(255, 200, 60, 0.55);
  margin-bottom: 7px;
}
.arc-dlg-name::before, .arc-dlg-name::after {
  content: ''; width: 7px; height: 7px; transform: rotate(45deg);
  background: rgba(255, 210, 87, 0.85); box-shadow: 0 0 8px rgba(255, 200, 60, 0.8);
}
.arc-dlg-name::after { flex: 0 0 auto; }
.arc-dlg-text {
  font-family: 'Iowan Old Style', Georgia, serif; font-size: 16.5px; line-height: 1.55;
  color: #e6f4f2; text-shadow: 0 1px 3px rgba(0,0,0,0.85);
  min-height: 26px;
}
.arc-dlg-text .cursor {
  display: inline-block; width: 8px; height: 15px; margin-left: 2px;
  background: rgba(64, 224, 208, 0.8); animation: arcpulse 0.7s steps(1) infinite;
  vertical-align: -2px;
}

/* yes/no answer row — shown when an NPC asks the player a question */
.arc-dlg-choices {
  display: none; gap: 34px; justify-content: center;
  margin-top: 11px; padding-top: 9px;
  border-top: 1px solid rgba(255, 210, 87, 0.18);
}
.arc-dlg-choices.arc-show { display: flex; }
.arc-choice {
  display: flex; align-items: center; gap: 9px;
  font-family: 'Cinzel', Georgia, serif; font-weight: 700; font-size: 14px;
  letter-spacing: 0.12em; color: #e6f4f2;
  text-shadow: 0 0 10px rgba(64, 224, 208, 0.35), 0 2px 3px rgba(0,0,0,0.8);
}
.arc-choice-key {
  width: 22px; height: 22px; display: flex; align-items: center; justify-content: center;
  font-size: 13px; font-weight: 900; color: #ffe9a0;
  border: 1px solid rgba(255, 210, 87, 0.65); border-radius: 4px;
  background: linear-gradient(180deg, rgba(255, 210, 87, 0.16), rgba(255, 210, 87, 0.03));
  box-shadow: 0 0 8px rgba(255, 200, 60, 0.3), inset 0 -2px 3px rgba(0,0,0,0.5);
  animation: arckeypulse 1.6s ease-in-out infinite;
}
`

export function createArcaneUI() {
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.appendChild(style)

  const el = (cls, html = '') => {
    const d = document.createElement('div')
    d.className = cls
    if (html) d.innerHTML = html
    document.body.appendChild(d)
    return d
  }

  // ------------------------------------------------------------- coins

  const coinPanel = el('arc arc-panel arc-coins',
    `<div class="arc-coin-medal"></div><div class="arc-coin-count">0</div>`)
  const countEl = coinPanel.querySelector('.arc-coin-count')

  // The medallion is the real coin mesh, rendered in a tiny transparent
  // viewport of its own and slowly spinning like a turntable
  {
    const medal = coinPanel.querySelector('.arc-coin-medal')
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: true })
    r.setPixelRatio(Math.min(devicePixelRatio, 2))
    r.setSize(38, 38)
    r.outputColorSpace = THREE.SRGBColorSpace
    medal.appendChild(r.domElement)
    const sc = new THREE.Scene()
    const cam = new THREE.PerspectiveCamera(28, 1, 0.01, 20)
    cam.position.set(0, 0.9, 4.2)
    cam.lookAt(0, 0, 0)
    sc.add(new THREE.AmbientLight(0xffffff, 2.4))
    const key = new THREE.DirectionalLight(0xfff3d0, 3)
    key.position.set(2, 3, 4)
    sc.add(key)
    const fill = new THREE.DirectionalLight(0x9ff3e0, 2)
    fill.position.set(-3, 1, -2)
    sc.add(fill)
    const spin = new THREE.Group()
    sc.add(spin)
    new GLTFLoader().load('/props/emerald-portal.glb', (gltf) => {
      const model = gltf.scene
      const bbox = new THREE.Box3().setFromObject(model)
      const center = bbox.getCenter(new THREE.Vector3())
      const size = bbox.getSize(new THREE.Vector3())
      model.position.sub(center)
      // coin disc lies flat (Y-thin) — stand it up so the face points at us
      model.rotation.x = Math.PI / 2
      const fit = 2.2 / Math.max(size.x, size.z)
      spin.scale.setScalar(fit)
      model.traverse((o) => {
        if (o.isMesh) {
          const mats = Array.isArray(o.material) ? o.material : [o.material]
          for (const m of mats) {
            if (m.emissive) m.emissiveIntensity = Math.max(m.emissiveIntensity ?? 1, 1.4)
          }
        }
      })
      spin.add(model)
    })
    let last = performance.now()
    const tick = (t) => {
      const dt = (t - last) / 1000
      last = t
      spin.rotation.y += dt * 0.9 // slow coin spin
      r.render(sc, cam)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }

  let coins = 0
  let shown = 0
  let tickAnim = null

  // the coin medallion is part of the HUD from the very start, showing 0
  requestAnimationFrame(() => coinPanel.classList.add('arc-show'))

  function renderCount() { countEl.textContent = String(Math.round(shown)) }

  function setCoins(v) {
    coins = shown = v
    renderCount()
    coinPanel.classList.add('arc-show')
  }

  function addCoins(amount) {
    coins += amount
    coinPanel.classList.add('arc-show')
    coinPanel.classList.remove('arc-pop')
    void coinPanel.offsetWidth // restart the pop animation
    coinPanel.classList.add('arc-pop')
    cancelAnimationFrame(tickAnim)
    const from = shown
    const t0 = performance.now()
    const step = (t) => {
      const a = Math.min((t - t0) / 500, 1)
      shown = from + (coins - from) * (1 - Math.pow(1 - a, 3))
      renderCount()
      if (a < 1) tickAnim = requestAnimationFrame(step)
    }
    tickAnim = requestAnimationFrame(step)
  }

  // Deduct coins (tolls, shops). Returns false without charging if the
  // player can't afford it.
  function spendCoins(amount) {
    if (coins < amount) return false
    addCoins(-amount)
    return true
  }

  const _proj = new THREE.Vector3()
  function worldToScreen(worldPos, camera) {
    _proj.copy(worldPos).project(camera)
    if (_proj.z > 1) return { x: innerWidth / 2, y: innerHeight / 2 } // behind us
    return { x: (_proj.x * 0.5 + 0.5) * innerWidth, y: (-_proj.y * 0.5 + 0.5) * innerHeight }
  }

  // Coins burst out of a world position and arc across the screen into the
  // counter, each one ticking the total up as it lands
  function flyCoins(worldPos, camera, amount, coinCount = 9) {
    const start = worldToScreen(worldPos, camera)
    const rect = coinPanel.getBoundingClientRect()
    const end = { x: rect.left + 22, y: rect.top + rect.height / 2 }
    const per = Math.floor(amount / coinCount)
    let paid = 0

    for (let i = 0; i < coinCount; i++) {
      const c = document.createElement('div')
      c.className = 'arc-flycoin'
      document.body.appendChild(c)
      const sx = start.x + (Math.random() - 0.5) * 70
      const sy = start.y + (Math.random() - 0.5) * 50
      // control point above the midpoint for a lofted arc
      const cx = (sx + end.x) / 2 + (Math.random() - 0.5) * 120
      const cy = Math.min(sy, end.y) - 120 - Math.random() * 100
      const delay = i * 70 + Math.random() * 40
      const dur = 620 + Math.random() * 160
      const t0 = performance.now() + delay
      const chunk = i === coinCount - 1 ? amount - paid : per
      paid += chunk

      const step = (t) => {
        const a = (t - t0) / dur
        if (a < 0) { requestAnimationFrame(step); return }
        if (a >= 1) {
          c.remove()
          addCoins(chunk)
          return
        }
        const e = a * a // ease-in: coins accelerate toward the pouch
        const x = (1 - e) * (1 - e) * sx + 2 * (1 - e) * e * cx + e * e * end.x
        const y = (1 - e) * (1 - e) * sy + 2 * (1 - e) * e * cy + e * e * end.y
        c.style.left = `${x - 11}px`
        c.style.top = `${y - 11}px`
        c.style.opacity = a < 0.08 ? String(a / 0.08) : '1'
        requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    }
  }

  // ------------------------------------------------------------- quest tracker

  const questPanel = el('arc arc-panel arc-quest',
    `<div class="arc-quest-title"></div><div class="arc-quest-sub"></div>
     <div class="arc-quest-pips"></div><div class="arc-quest-status"></div>`)
  const qTitle = questPanel.querySelector('.arc-quest-title')
  const qSub = questPanel.querySelector('.arc-quest-sub')
  const qPips = questPanel.querySelector('.arc-quest-pips')
  const qStatus = questPanel.querySelector('.arc-quest-status')
  let pipEls = []
  let questShown = false

  const quest = {
    begin(title, sub, total) {
      qTitle.textContent = title
      qSub.textContent = sub
      qPips.innerHTML = ''
      pipEls = []
      for (let i = 0; i < total; i++) {
        const p = document.createElement('div')
        p.className = 'arc-pip'
        qPips.appendChild(p)
        pipEls.push(p)
      }
      qStatus.textContent = ''
      qStatus.className = 'arc-quest-status'
      questPanel.classList.remove('arc-fade')
      questPanel.classList.add('arc-show')
      questShown = true
    },
    setDead(n) {
      pipEls.forEach((p, i) => {
        const shouldDie = i < n
        if (shouldDie && !p.classList.contains('dead')) {
          p.classList.add('dead', 'flare')
          setTimeout(() => p.classList.remove('flare'), 600)
        } else if (!shouldDie) {
          p.classList.remove('dead')
        }
      })
    },
    ready(text) {
      qStatus.textContent = text
      qStatus.className = 'arc-quest-status gold'
    },
    complete(text) {
      if (!questShown) return
      qStatus.textContent = text
      qStatus.className = 'arc-quest-status paid'
      setTimeout(() => questPanel.classList.add('arc-fade'), 4200)
      questShown = false
    },
  }

  // ------------------------------------------------------------- talk prompt

  const promptEl = el('arc arc-panel arc-prompt',
    `<span class="arc-key"><i>E</i></span><span class="arc-prompt-text"></span>`)
  const promptText = promptEl.querySelector('.arc-prompt-text')

  function showPrompt(text) {
    promptText.textContent = text
    promptEl.classList.add('arc-show')
  }
  function hidePrompt() { promptEl.classList.remove('arc-show') }

  // ------------------------------------------------------------- dialogue

  const dlg = el('arc arc-panel arc-dialogue',
    `<div class="arc-dlg-name"></div><div class="arc-dlg-text"></div>
     <div class="arc-dlg-choices">
       <span class="arc-choice"><span class="arc-choice-key">Y</span>Yes</span>
       <span class="arc-choice"><span class="arc-choice-key">N</span>No</span>
     </div>`)
  const dlgName = dlg.querySelector('.arc-dlg-name')
  const dlgText = dlg.querySelector('.arc-dlg-text')
  const dlgChoices = dlg.querySelector('.arc-dlg-choices')
  let typeTimer = null
  let hideTimer = null

  function typeLine(name, text, holdMs, withChoices) {
    clearInterval(typeTimer)
    clearTimeout(hideTimer)
    dlgChoices.classList.remove('arc-show')
    // name sits between two diamond flourishes (pseudo-elements)
    dlgName.textContent = name
    dlg.classList.add('arc-show')
    let i = 0
    const render = () => {
      dlgText.innerHTML = `${text.slice(0, i)}${i < text.length ? '<span class="cursor"></span>' : ''}`
    }
    render()
    typeTimer = setInterval(() => {
      i = Math.min(i + 2, text.length) // ~66 chars/sec
      render()
      if (i >= text.length) {
        clearInterval(typeTimer)
        // the yes/no row only appears once the question finishes typing
        if (withChoices) dlgChoices.classList.add('arc-show')
        hideTimer = setTimeout(hideDialogue, holdMs)
      }
    }, 30)
  }

  function showDialogue(name, text, holdMs = 4500) { typeLine(name, text, holdMs, false) }
  // A question stays up longer than a bark so the player has time to answer
  function showQuestion(name, text, holdMs = 14000) { typeLine(name, text, holdMs, true) }
  function hideDialogue() {
    clearInterval(typeTimer)
    clearTimeout(hideTimer)
    dlg.classList.remove('arc-show')
    dlgChoices.classList.remove('arc-show')
  }

  return {
    setCoins, addCoins, spendCoins, flyCoins, quest, showPrompt, hidePrompt,
    showDialogue, showQuestion, hideDialogue, get coins() { return coins },
  }
}
