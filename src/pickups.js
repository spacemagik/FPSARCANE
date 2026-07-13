// World coin pickups — the exploration side of the economy.
//
// Two kinds:
//  - "coin": a spinning gold coin sitting in the open along the main paths.
//    Its own little advertisement; teaches the player that the world holds
//    money.
//  - "cache": a hidden stash marked only by a sparse drift of gold glitter
//    motes. The glitter fades in with distance (invisible far away, obvious
//    up close-ish) so spotting one still feels like a discovery.
//
// Walking into either one bursts sparkles and sends coins flying into the
// HUD counter via the arcane UI.

import * as THREE from 'three'

const FX_RENDER_ORDER = 10 // draw over the splat, like the rest of the FX

// World coin/cache spawns removed — coins now only come from quest rewards
// and caches spawned dynamically by other systems.
const COIN_SPOTS = []
const CACHE_SPOTS = []

const GOLDS = [0xffe9a0, 0xffc83d, 0xffb020, 0xfff3c0]

export function createPickupSystem({ scene, camera, gui, getColliderModel, ui }) {
  const cfg = {
    coinValue: 2,
    collectRadius: 0.9,
    glitterNear: 7, // fully visible inside this distance...
    glitterFar: 13, // ...fading to invisible beyond this one
  }

  // ---------------------------------------------------------------- textures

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

  // The world coin: a gold medallion bearing the same ᛟ rune as the HUD
  // counter, so the thing you pick up is visibly the thing you're counting
  function makeMedallion() {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')
    const cx = 64
    // outer glow so it reads from a distance
    let g = ctx.createRadialGradient(cx, cx, 30, cx, cx, 64)
    g.addColorStop(0, 'rgba(255, 200, 60, 0.55)')
    g.addColorStop(1, 'rgba(255, 200, 60, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
    // coin body
    g = ctx.createRadialGradient(cx - 12, cx - 14, 4, cx, cx, 40)
    g.addColorStop(0, '#fff3c0')
    g.addColorStop(0.45, '#ffc83d')
    g.addColorStop(1, '#8f6000')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(cx, cx, 38, 0, Math.PI * 2)
    ctx.fill()
    // etched rim
    ctx.strokeStyle = 'rgba(122, 82, 0, 0.85)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(cx, cx, 31, 0, Math.PI * 2)
    ctx.stroke()
    // the rune, same glyph as the HUD medallion
    ctx.font = '900 42px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#7a5200'
    ctx.fillText('ᛟ', cx, cx + 2)
    ctx.fillStyle = 'rgba(255, 240, 190, 0.5)'
    ctx.fillText('ᛟ', cx, cx - 1)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const medallionTex = makeMedallion()

  // little 4-point star for the coin's glint
  function makeGlint() {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const ctx = c.getContext('2d')
    ctx.translate(32, 32)
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 30)
    g.addColorStop(0, 'rgba(255,245,210,1)')
    g.addColorStop(0.25, 'rgba(255,220,120,0.5)')
    g.addColorStop(1, 'rgba(255,220,120,0)')
    ctx.fillStyle = g
    for (let i = 0; i < 4; i++) {
      ctx.beginPath()
      ctx.moveTo(0, -30)
      ctx.quadraticCurveTo(3.5, -4, 0, 0)
      ctx.quadraticCurveTo(-3.5, -4, 0, -30)
      ctx.fill()
      ctx.rotate(Math.PI / 2)
    }
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const glintTex = makeGlint()

  // ---------------------------------------------------------------- floor snap

  const _ray = new THREE.Raycaster()
  const _down = new THREE.Vector3(0, -1, 0)
  function floorYAt(x, z) {
    const collider = getColliderModel && getColliderModel()
    if (!collider) return null
    _ray.set(new THREE.Vector3(x, 3, z), _down)
    _ray.far = 20
    const hits = _ray.intersectObject(collider, true)
    return hits.length ? hits[0].point.y : null
  }

  // ---------------------------------------------------------------- pickups

  const pickups = [] // { kind, group, value, collected, snapped, ... }
  const bursts = [] // collect-sparkle particles

  function makeCoinPickup(spot) {
    const group = new THREE.Group()
    group.position.set(spot.x, 0, spot.z)

    // soft warm halo behind the medallion, like lantern light pooling on it
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softDot,
      color: 0xffb020,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }))
    halo.scale.setScalar(0.3)
    halo.renderOrder = FX_RENDER_ORDER
    group.add(halo)

    const coin = new THREE.Sprite(new THREE.SpriteMaterial({
      map: medallionTex,
      transparent: true,
      depthWrite: false,
    }))
    coin.scale.setScalar(0.13)
    coin.renderOrder = FX_RENDER_ORDER + 1
    group.add(coin)

    const glint = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glintTex,
      color: new THREE.Color(0xffe9a0).multiplyScalar(1.4),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }))
    glint.scale.setScalar(0.14)
    glint.position.set(0.035, 0.035, 0)
    glint.renderOrder = FX_RENDER_ORDER + 2
    group.add(glint)

    group.visible = false // shown once snapped to the floor
    scene.add(group)
    return {
      kind: 'coin', group, coin, halo, glint,
      value: cfg.coinValue,
      phase: Math.random() * Math.PI * 2,
      collected: false, snapped: false,
      spot,
    }
  }

  function makeCachePickup(spot) {
    const group = new THREE.Group()
    group.position.set(spot.x, 0, spot.z)

    // a sparse handful of glitter motes drifting up out of the ground —
    // small, slow, low opacity: dust catching lantern light until you look
    const motes = []
    for (let i = 0; i < 9; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softDot,
        color: new THREE.Color(GOLDS[i % GOLDS.length]).multiplyScalar(1.25),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }))
      s.scale.setScalar(0.02 + Math.random() * 0.025)
      s.renderOrder = FX_RENDER_ORDER
      group.add(s)
      motes.push({
        sprite: s,
        t: Math.random(), // life phase 0..1
        speed: 0.22 + Math.random() * 0.2, // cycles per second-ish
        r: Math.random() * 0.3,
        ang: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.8,
        rise: 0.35 + Math.random() * 0.25, // how high a mote climbs over a life
        alpha: 0.35 + Math.random() * 0.3,
      })
    }

    group.visible = false
    scene.add(group)
    return {
      kind: 'cache', group, motes,
      value: spot.value ?? 4,
      collected: false, snapped: false,
      spot,
    }
  }

  for (const s of COIN_SPOTS) pickups.push(makeCoinPickup(s))
  for (const s of CACHE_SPOTS) pickups.push(makeCachePickup(s))

  // Extra caches can be spawned at runtime by other systems.
  function addCache(x, z, value) {
    const p = makeCachePickup({ x, z, value })
    pickups.push(p)
    return p
  }

  // ---------------------------------------------------------------- collect

  function sparkleBurst(center) {
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softDot,
        color: new THREE.Color(GOLDS[i % GOLDS.length]).multiplyScalar(1.6),
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      }))
      s.position.copy(center)
      s.scale.setScalar(0.04 + Math.random() * 0.05)
      s.renderOrder = FX_RENDER_ORDER
      scene.add(s)
      bursts.push({
        sprite: s, t: 0, life: 0.5 + Math.random() * 0.35,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 1.3,
          0.9 + Math.random() * 1.1,
          (Math.random() - 0.5) * 1.3
        ),
      })
    }
  }

  const _center = new THREE.Vector3()
  function collect(p) {
    p.collected = true
    p.group.getWorldPosition(_center)
    _center.y += 0.25
    sparkleBurst(_center)
    ui.flyCoins(_center, camera, p.value, Math.min(Math.max(p.value, 2), 6))
    scene.remove(p.group)
    p.group.traverse((o) => { if (o.material && o.material.dispose) o.material.dispose() })
  }

  // ---------------------------------------------------------------- GUI

  if (gui) {
    const f = gui.addFolder('Coin Pickups')
    f.add(cfg, 'glitterNear', 1, 20, 0.5).name('Glitter full at (m)')
    f.add(cfg, 'glitterFar', 2, 30, 0.5).name('Glitter gone at (m)')
    f.add({
      respawn: () => {
        for (const p of pickups) {
          if (!p.collected) continue
          p.collected = false
          p.snapped = false
          p.group.visible = false
          scene.add(p.group)
        }
        console.log('Pickups respawned')
      },
    }, 'respawn').name('Respawn collected')
    f.close()
  }

  // ---------------------------------------------------------------- update

  let time = 0
  const _camPos = new THREE.Vector3()
  const _flat = new THREE.Vector3()

  function update(dt) {
    time += dt
    camera.getWorldPosition(_camPos)

    for (const p of pickups) {
      if (p.collected) continue

      // snap to the floor once the collider exists (silently retries)
      if (!p.snapped) {
        const y = floorYAt(p.group.position.x, p.group.position.z)
        if (y === null) continue
        p.group.position.y = y
        p.group.visible = true
        p.snapped = true
      }

      // proximity collect (horizontal ring, generous vertical band)
      _flat.copy(p.group.position)
      const dy = _camPos.y - _flat.y
      _flat.y = _camPos.y
      const dist = _flat.distanceTo(_camPos)
      if (dist < cfg.collectRadius && Math.abs(dy) < 3) {
        collect(p)
        continue
      }

      if (p.kind === 'coin') {
        const bob = Math.sin(time * 2 + p.phase) * 0.025
        const h = 0.18 + bob
        p.coin.position.y = h
        p.halo.position.y = h
        p.glint.position.y = h + 0.035
        // the medallion "spins" by squashing horizontally, matching the HUD coin
        const spin = Math.sin(time * 2.2 + p.phase)
        p.coin.scale.set(0.13 * (0.25 + 0.75 * Math.abs(spin)), 0.13, 1)
        // halo breathes softly
        p.halo.material.opacity = 0.32 + 0.16 * Math.sin(time * 1.6 + p.phase)
        // glint twinkles slowly so it catches the eye without strobing
        const tw = 0.55 + 0.45 * Math.sin(time * 1.3 + p.phase * 2)
        p.glint.material.opacity = 0.3 + 0.45 * tw
        p.glint.material.rotation = time * 0.4 + p.phase
      } else {
        // glitter fades in with distance: invisible far, unmistakable close
        const fade = THREE.MathUtils.clamp(
          (cfg.glitterFar - dist) / Math.max(cfg.glitterFar - cfg.glitterNear, 0.001), 0, 1)
        if (fade <= 0) {
          if (p.group.visible) p.group.visible = false
          continue
        }
        if (!p.group.visible) p.group.visible = true
        for (const m of p.motes) {
          m.t += dt * m.speed
          if (m.t >= 1) { // recycle at ground level with a new drift path
            m.t -= 1
            m.ang = Math.random() * Math.PI * 2
            m.r = Math.random() * 0.3
          }
          m.ang += m.spin * dt
          const a = m.t
          m.sprite.position.set(
            Math.cos(m.ang) * m.r,
            0.04 + a * m.rise,
            Math.sin(m.ang) * m.r
          )
          // soft in/out over the mote's life
          const lifeFade = Math.sin(a * Math.PI)
          m.sprite.material.opacity = m.alpha * lifeFade * fade
        }
      }
    }

    // collect-burst sparkles
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i]
      b.t += dt
      const a = b.t / b.life
      b.vel.y -= 1.4 * dt
      b.sprite.position.addScaledVector(b.vel, dt)
      b.sprite.material.opacity = 1 - a
      if (a >= 1) {
        scene.remove(b.sprite)
        b.sprite.material.dispose()
        bursts.splice(i, 1)
      }
    }
  }

  return {
    update,
    addCache,
    get remaining() { return pickups.filter((p) => !p.collected).length },
    get pickups() { return pickups },
  }
}
