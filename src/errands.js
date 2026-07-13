// Courier errands — repeatable little side-jobs for coin. A character with
// a gold "!" over their head has a delivery that needs running; accept it
// (Y), carry the item to the marked receiver, and get paid on the spot.
// After a breather a fresh errand appears with a different pair, so there's
// always another way to earn.

import * as THREE from 'three'

const FX_RENDER_ORDER = 10 // draw over the splat scene, like the other FX

const ERRANDS = [
  {
    giver: 'fitz', receiver: 'grog', title: 'Stew Run', reward: 8,
    q: "Grog hasn't eaten anything solid in DAYS — run him this bowl of skitter-crab stew while it's still warm? And still moving? I'll pay for the trip!",
    accept: 'HA! Mind the lid — the claw is the seasoning AND the escape risk. Off you go, quick quick!',
    decline: 'More for the pot, then! ...The pot. Where IS the pot?',
    deliver: "...Fitz sent food? FOOD food? *sniff* It's looking at me. A toast to it! Here — coin for your trouble, courier.",
  },
  {
    giver: 'hargrave', receiver: 'piston', title: 'The Good Bottle', reward: 9,
    q: 'Piston won his brawl last night, and a champion drinks FREE in my bar! Run him this bottle of the good stuff for me?',
    accept: "THAT'S the spirit! Two hands on the bottle — it's older than both of us and twice as mean!",
    decline: 'Suit yourself! The bottle stays here. Aging. JUDGING.',
    deliver: "Hargrave remembered. Huh. ...And you carried it here without drinking any. Smart. Coin's yours, friend.",
  },
  {
    giver: 'barnaby', receiver: 'nyx', title: 'Paperwork, Darling', reward: 10,
    q: "The Velvet Lantern's lease renewal needs Madam Nyx's signature TODAY, and I cannot enter that establishment for... professional reasons. Deliver it for a fee?",
    accept: 'Splendid! Straight to Madam Nyx, no detours, and do NOT read clause fourteen aloud!',
    decline: "Fine! FINE. I'll send a pigeon. The pigeons read clause fourteen, you know. That's why we're down to three pigeons.",
    deliver: 'Barnaby sent a stray with my lease rather than face me. ...Good. He learns. Payment for the errand, darling.',
  },
  {
    giver: 'alistair', receiver: 'brand', title: 'Special Order', reward: 12,
    q: 'The Count requires a discreet courier. This case must reach Brand unopened and unshaken. The Count will compensate you handsomely. Yes?',
    accept: 'Magnifique. Do not shake it. Do not open it. Do not NAME it. The Count has spoken.',
    decline: 'The Count is... disappointed. The Count will remember this at a dramatically inconvenient moment.',
    deliver: "The Count's special order. On time. Unshaken. You'd make a decent professional. Your fee — pre-counted.",
  },
  {
    giver: 'bufo', receiver: 'oma', title: 'Herbs for the Seer', reward: 8,
    q: "Friend! Oma ordered moon-herbs for her readings and Bufo CANNOT go — last time she read Bufo's fortune and it was RUDE. Deliver them for coin?",
    accept: "Bless you! Don't sniff the pouch! Or DO, but sit down somewhere soft first!",
    decline: "Understandable! She's terrifying! Bufo will draw straws with himself.",
    deliver: 'The frog sends his herbs but not his face. Wise frog. The bones like you, child — here, your coin.',
  },
  {
    giver: 'sekhra', receiver: 'vesper', title: 'Silk & Sharp Tongues', reward: 10,
    q: "Darling, be useful: this parcel of enchanted silk must reach Vesper at the Velvet Lantern before it wrinkles reality. I'll pay what couriers dream of. Well?",
    accept: 'Careful with it, darling — that silk holds a glamour and a grudge.',
    decline: 'Hm. And you looked so employable from a distance.',
    deliver: "Sekhra's silk. She still owes me for the last one, but you did the carrying, so you get the coin. Lucky you.",
  },
]

const COOLDOWN_DONE = 45000 // pause after a completed delivery
const COOLDOWN_DECLINED = 25000 // shorter pause when the player says no

function makeMarkTexture(text, colors) {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const ctx = c.getContext('2d')
  ctx.font = '900 170px "Arial Black", Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = colors.glow
  ctx.shadowBlur = 34
  const g = ctx.createLinearGradient(0, 30, 0, 226)
  g.addColorStop(0, colors.top)
  g.addColorStop(0.5, colors.mid)
  g.addColorStop(1, colors.bottom)
  ctx.fillStyle = g
  ctx.fillText(text, 64, 132)
  ctx.shadowBlur = 0
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function createErrandSystem({ scene, camera, npcSystem, ui, questSystem }) {
  let state = 'available' // available -> active -> cooldown -> available ...
  let current = null
  let cooldownUntil = 0
  let hooked = false
  let time = 0

  // gold "!" = someone has a job; teal "◆" = deliver here
  const giverMark = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeMarkTexture('!', { glow: 'rgba(255,190,40,0.95)', top: '#fff3c0', mid: '#ffc83d', bottom: '#d09000' }),
    transparent: true, depthWrite: false,
  }))
  giverMark.scale.set(0.2, 0.4, 1)
  const receiverMark = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeMarkTexture('\u25c6', { glow: 'rgba(64,224,208,0.95)', top: '#d8fff8', mid: '#40e0d0', bottom: '#0d7a6e' }),
    transparent: true, depthWrite: false,
  }))
  receiverMark.scale.set(0.26, 0.52, 1)
  for (const m of [giverMark, receiverMark]) {
    m.renderOrder = FX_RENDER_ORDER
    m.visible = false
    scene.add(m)
  }

  function pickErrand() {
    const pool = ERRANDS.filter((e) => e !== current)
    current = pool[Math.floor(Math.random() * pool.length)]
  }
  pickErrand()

  const npcOf = (id) => npcSystem.getNpc(id)

  function begin() {
    state = 'active'
    const to = npcOf(current.receiver)
    ui.quest.begin(current.title, `Errand \u00b7 deliver for ${npcOf(current.giver)?.def.name || '?'}`, 1)
    ui.quest.ready(`TAKE IT TO ${(to?.def.name || 'THEM').toUpperCase()}`)
  }

  function complete() {
    state = 'cooldown'
    cooldownUntil = performance.now() + COOLDOWN_DONE
    ui.quest.setDead(1)
    ui.quest.complete(`PAID \u2014 ${current.reward} COIN`)
    const to = npcOf(current.receiver)
    if (to) {
      const p = to.group.position
      ui.flyCoins(new THREE.Vector3(p.x, p.y + 1.1, p.z), camera, current.reward)
    } else {
      ui.addCoins(current.reward)
    }
  }

  function onTalk(id) {
    // stay out of the way while Gizmo's drone hunt owns the quest tracker
    if (questSystem && questSystem.state === 'hunting') return null

    if (state === 'available' && id === current.giver) {
      return {
        q: current.q,
        yes: () => {
          begin()
          return current.accept
        },
        no: () => {
          state = 'cooldown'
          cooldownUntil = performance.now() + COOLDOWN_DECLINED
          return current.decline
        },
      }
    }
    if (state === 'active' && id === current.receiver) {
      const line = current.deliver
      complete()
      return line
    }
    return null // fall through to the NPC's normal barks/questions
  }

  function update(dt) {
    time += dt

    // install talk hooks once every errand participant has loaded
    if (!hooked) {
      const ids = [...new Set(ERRANDS.flatMap((e) => [e.giver, e.receiver]))]
      const loaded = ids.map(npcOf)
      if (loaded.every(Boolean)) {
        for (const npc of loaded) {
          const id = npc.def.id
          npc.talkOverride = () => onTalk(id)
        }
        hooked = true
      }
    }

    if (state === 'cooldown' && performance.now() >= cooldownUntil) {
      pickErrand()
      state = 'available'
    }

    const bob = Math.sin(time * 2.1) * 0.06
    const giver = state === 'available' ? npcOf(current.giver) : null
    giverMark.visible = !!(hooked && giver && !giver.hidden)
    if (giverMark.visible) {
      const p = giver.group.position
      giverMark.position.set(p.x, p.y + 1.85 + bob, p.z)
    }
    const receiver = state === 'active' ? npcOf(current.receiver) : null
    receiverMark.visible = !!(receiver && !receiver.hidden)
    if (receiverMark.visible) {
      const p = receiver.group.position
      receiverMark.position.set(p.x, p.y + 1.62 + bob, p.z)
      const pulse = 1 + 0.15 * Math.sin(time * 5)
      receiverMark.scale.set(0.26 * pulse, 0.52 * pulse, 1)
    }
  }

  return {
    update,
    get state() { return state },
    get current() { return current },
  }
}
