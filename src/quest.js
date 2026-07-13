// Gizmo's quest — "clear the alley of the Gutterwasps." A gold exclamation
// mark hovers over his head; talking to him starts the hunt (and the HUD
// quest tracker), and once every drone in the alley is down he pays out —
// coins physically fly across the screen into the counter.

import * as THREE from 'three'
import { VOICE_LINES, QUEST_REWARD } from './lines.js'

const FX_RENDER_ORDER = 10 // draw over the splat scene, like the other FX

export function createQuestSystem({ scene, camera, npcSystem, getDrones, ui }) {
  const REWARD = QUEST_REWARD
  // spoken lines live in lines.js: [0] paid, [1] brief, [2] one left, [3+] "N left"
  const L = VOICE_LINES.gizmo.quest
  let state = 'brief' // brief -> hunting -> done
  let gizmo = null
  let time = 0
  let lastDead = 0

  // ---------------------------------------------------------------- marker

  function makeMarkTexture() {
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 256
    const ctx = c.getContext('2d')
    ctx.font = '900 200px "Arial Black", Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = 'rgba(255, 190, 40, 0.95)'
    ctx.shadowBlur = 34
    const g = ctx.createLinearGradient(0, 30, 0, 226)
    g.addColorStop(0, '#fff3c0')
    g.addColorStop(0.5, '#ffc83d')
    g.addColorStop(1, '#d09000')
    ctx.fillStyle = g
    ctx.fillText('!', 64, 132)
    ctx.shadowBlur = 0
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }

  const marker = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeMarkTexture(),
    transparent: true,
    depthWrite: false,
  }))
  marker.scale.set(0.22, 0.44, 1)
  marker.renderOrder = FX_RENDER_ORDER
  marker.visible = false
  scene.add(marker)

  // ---------------------------------------------------------------- sparkles

  function makeSoftDot() {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const ctx = c.getContext('2d')
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const softDot = makeSoftDot()
  const sparkles = []

  function coinBurst(center) {
    const golds = [0xffe9a0, 0xffc83d, 0xffb020, 0xfff3c0]
    for (let i = 0; i < 16; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softDot,
        color: new THREE.Color(golds[i % golds.length]).multiplyScalar(1.6),
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      }))
      s.position.copy(center)
      s.scale.setScalar(0.05 + Math.random() * 0.06)
      s.renderOrder = FX_RENDER_ORDER
      scene.add(s)
      sparkles.push({
        sprite: s, t: 0, life: 0.7 + Math.random() * 0.5,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 1.6,
          1.2 + Math.random() * 1.4,
          (Math.random() - 0.5) * 1.6
        ),
      })
    }
  }

  // ---------------------------------------------------------------- dialogue

  function droneStats() {
    const drones = getDrones()
    const total = drones.length
    const dead = drones.filter((d) => d.dead).length
    return { total, dead, allDead: total > 0 && dead >= total }
  }

  function claimReward() {
    state = 'done'
    marker.visible = false
    if (gizmo) {
      const p = gizmo.group.position
      const head = new THREE.Vector3(p.x, p.y + 1.1, p.z)
      coinBurst(head)
      ui.flyCoins(head, camera, REWARD)
    } else {
      ui.addCoins(REWARD)
    }
    ui.quest.complete(`PAID — ${REWARD} COIN`)
  }

  function onTalk() {
    if (state === 'done') return null // back to his usual hustler barks
    const { total, dead, allDead } = droneStats()
    if (state === 'hunting' && allDead) {
      claimReward()
      return L[0]
    }
    if (state === 'brief') {
      state = 'hunting'
      ui.quest.begin('The Gutterwasps', 'Gizmo · clear the alley', total)
      // accepting the job is what summons the swarm: they crest the
      // rooftops one after another and dive into the alley
      getDrones().forEach((d, i) => d.deploy(1.6 + i * 0.9))
      return L[1]
    }
    const left = total - dead
    return left === 1 ? L[2] : (L[left + 1] || L[3])
  }

  // ---------------------------------------------------------------- update

  function update(dt) {
    time += dt

    // hook up to Gizmo once the NPC finishes loading
    if (!gizmo) {
      gizmo = npcSystem.getNpc ? npcSystem.getNpc('gizmo') : null
      if (gizmo) gizmo.talkOverride = onTalk
    }

    if (state === 'hunting') {
      const { dead, allDead } = droneStats()
      if (dead !== lastDead) {
        lastDead = dead
        ui.quest.setDead(dead)
        if (allDead) ui.quest.ready('RETURN TO GIZMO')
      }
    }

    if (gizmo && state !== 'done') {
      const p = gizmo.group.position
      marker.visible = !gizmo.hidden
      marker.position.set(p.x, p.y + 1.85 + Math.sin(time * 2.1) * 0.06, p.z)
      // once the alley is clear, the mark pulses to say "come get paid"
      if (droneStats().allDead) {
        const pulse = 1 + 0.18 * Math.sin(time * 5)
        marker.scale.set(0.22 * pulse, 0.44 * pulse, 1)
      } else {
        marker.scale.set(0.22, 0.44, 1)
      }
    }

    for (let i = sparkles.length - 1; i >= 0; i--) {
      const s = sparkles[i]
      s.t += dt
      const a = s.t / s.life
      s.vel.y -= 1.6 * dt // gentle gravity so the shower arcs down
      s.sprite.position.addScaledVector(s.vel, dt)
      s.sprite.material.opacity = 1 - a
      if (a >= 1) {
        scene.remove(s.sprite)
        s.sprite.material.dispose()
        sparkles.splice(i, 1)
      }
    }
  }

  return { update, get coins() { return ui.coins }, get state() { return state } }
}
