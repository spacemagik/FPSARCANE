// Environmental mist — cheap procedural fog for splat scenes.
// A few dozen soft billboard puffs (canvas-generated cloud textures) drift
// slowly near the ground, concentrated away from the player so the distance
// reads hazy while the foreground stays clear. No volumetrics, no depth
// tricks — just sprites, so it costs almost nothing.

import * as THREE from 'three'

export function createMistSystem({ scene, camera, gui, getColliderModel }) {
  // Defaults tuned in-game (saved 2026-07-06); placement reworked for the
  // big city scene — puffs live on walkable floor near the player
  const cfg = {
    enabled: true,
    count: 47,
    color: '#3fbfa8',
    opacity: 0.82,
    size: 8,          // average puff diameter (meters)
    height: 0.5,      // how high the mist band sits above the floor
    minDist: 7,       // puffs spawn at least this far from the player
    maxDist: 25.5,    // ...and at most this far
    nearFade: 2.5,    // puffs within this range of the PLAYER fade out
    driftSpeed: 0.25,
    pulseAmount: 0.35, // slow opacity breathing
    levelBand: 3.5,   // only floor within this many meters of the player's level
  }

  // --- procedural cloud texture (a handful of blurred blobs) ---
  function makeMistTexture(seed) {
    const size = 256
    const c = document.createElement('canvas')
    c.width = c.height = size
    const ctx = c.getContext('2d')
    const rand = (() => {
      let s = seed * 9301 + 49297
      return () => {
        s = (s * 9301 + 49297) % 233280
        return s / 233280
      }
    })()
    const blobs = 10 + Math.floor(rand() * 5)
    for (let i = 0; i < blobs; i++) {
      const x = size * (0.25 + rand() * 0.5)
      const y = size * (0.3 + rand() * 0.4)
      const r = size * (0.14 + rand() * 0.24)
      const a = 0.18 + rand() * 0.22
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, `rgba(255,255,255,${a})`)
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, size, size)
    }
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }
  const textures = [makeMistTexture(1), makeMistTexture(2), makeMistTexture(3), makeMistTexture(4)]

  // --- puff pool ---
  const group = new THREE.Group()
  scene.add(group)
  let puffs = []

  // Find the walkable floor at (x, z) by raycasting down onto the collider,
  // starting just above the player's head so we hit THEIR floor and not a
  // rooftop or bridge far overhead. Returns the floor Y, or null if the spot
  // is outside the collider / on a different level.
  const _floorRay = new THREE.Raycaster()
  _floorRay.firstHitOnly = true
  const _rayDown = new THREE.Vector3(0, -1, 0)
  const _rayUp = new THREE.Vector3(0, 1, 0)
  const _rayOrigin = new THREE.Vector3()
  function floorAt(x, z) {
    const collider = getColliderModel && getColliderModel()
    if (!collider) return null
    camera.getWorldPosition(_camPos)
    const playerFloor = _camPos.y - 1.7 // eye height above feet
    _rayOrigin.set(x, playerFloor + cfg.levelBand, z)
    _floorRay.set(_rayOrigin, _rayDown)
    _floorRay.far = cfg.levelBand * 2
    const hits = _floorRay.intersectObject(collider, true)
    if (!hits.length) return null
    const y = hits[0].point.y
    // only accept floor near the player's level — rejects roofs and spots
    // outside the mesh (ray misses entirely there)
    return Math.abs(y - playerFloor) <= cfg.levelBand ? y : null
  }

  // A spot is only good for fog if it's genuinely street: open to the sky
  // (no ceiling right overhead — rejects room interiors) and not walled off
  // from the player (rejects puffs that clip through buildings).
  const _losRay = new THREE.Raycaster()
  _losRay.firstHitOnly = true
  const _losDir = new THREE.Vector3()
  function isOpenSpot(x, y, z) {
    const collider = getColliderModel && getColliderModel()
    if (!collider) return true
    // ceiling check: start above head height so doorframes/low arches pass
    _rayOrigin.set(x, y + 2.2, z)
    _floorRay.set(_rayOrigin, _rayUp)
    _floorRay.far = 8
    if (_floorRay.intersectObject(collider, true).length) return false
    // wall check: eye to the puff's core — blocked means it's behind a
    // building where sprites can bleed through gaps in the collider
    camera.getWorldPosition(_camPos)
    _losDir.set(x - _camPos.x, y + 1 - _camPos.y, z - _camPos.z)
    const dist = _losDir.length()
    _losDir.normalize()
    _losRay.set(_camPos, _losDir)
    _losRay.far = Math.max(dist - 1, 0)
    return _losRay.intersectObject(collider, true).length === 0
  }

  // Pick a random position on walkable floor within the ring around the
  // player. Returns {x, y, z} or null if no valid spot found.
  function findSpot(tries = 12) {
    camera.getWorldPosition(_camPos)
    for (let i = 0; i < tries; i++) {
      const angle = Math.random() * Math.PI * 2
      const dist = cfg.minDist + Math.random() * (cfg.maxDist - cfg.minDist)
      const x = _camPos.x + Math.cos(angle) * dist
      const z = _camPos.z + Math.sin(angle) * dist
      const y = floorAt(x, z)
      if (y !== null && isOpenSpot(x, y, z)) return { x, y, z }
    }
    return null
  }

  function placePuff(p, spot) {
    const h = p.sprite.scale.y
    // center high enough that the puff sits ON the floor, not half inside it
    p.sprite.position.set(spot.x, spot.y + h * 0.35 + cfg.height * Math.random(), spot.z)
    p.sprite.material.opacity = 0 // fade back in from the update loop
  }

  function build() {
    for (const p of puffs) {
      group.remove(p.sprite)
      p.sprite.material.dispose()
    }
    puffs = []
    if (!cfg.enabled) return
    const color = new THREE.Color(cfg.color)
    const haveCollider = !!(getColliderModel && getColliderModel())
    if (!haveCollider) return // wait for the collider; interval below rebuilds
    for (let i = 0; i < cfg.count; i++) {
      const spot = findSpot()
      if (!spot) continue
      const mat = new THREE.SpriteMaterial({
        map: textures[i % textures.length],
        color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        rotation: Math.random() * Math.PI * 2,
      })
      const sprite = new THREE.Sprite(mat)
      sprite.renderOrder = 8 // after the splat + depth occluder, so walls clip it
      const w = cfg.size * (0.6 + Math.random() * 0.9)
      const h = w * (0.45 + Math.random() * 0.25)
      sprite.scale.set(w, h, 1)
      const p = {
        sprite,
        vel: new THREE.Vector2(Math.random() - 0.5, Math.random() - 0.5).normalize()
          .multiplyScalar(0.5 + Math.random() * 0.8),
        phase: Math.random() * Math.PI * 2,
        pulseFreq: 0.15 + Math.random() * 0.2,
        baseOpacity: 0.6 + Math.random() * 0.4,
        spin: (Math.random() - 0.5) * 0.03,
      }
      placePuff(p, spot)
      group.add(sprite)
      puffs.push(p)
    }
  }

  // The collider loads asynchronously — rebuild with proper placement once
  // it's available so puffs sit inside the alley instead of a blind ring
  if (getColliderModel) {
    const wait = setInterval(() => {
      if (getColliderModel()) {
        clearInterval(wait)
        build()
      }
    }, 400)
    setTimeout(() => clearInterval(wait), 20000)
  }

  // --- per-frame drift + player-distance fade + confinement ---
  let time = 0
  let checkCursor = 0 // round-robin index for the off-mesh check
  const _camPos = new THREE.Vector3()

  function update(dt) {
    if (!puffs.length) return
    time += dt
    camera.getWorldPosition(_camPos)

    // A few puffs per frame get validated against the collider: if one has
    // drifted off the walkable mesh (or the player moved and left it behind),
    // teleport it to fresh floor near the player. Spreads the raycast cost.
    const checksPerFrame = 3
    for (let i = 0; i < checksPerFrame && puffs.length; i++) {
      const p = puffs[checkCursor % puffs.length]
      checkCursor++
      const s = p.sprite
      const dx = s.position.x - _camPos.x
      const dz = s.position.z - _camPos.z
      const tooFar = dx * dx + dz * dz > cfg.maxDist * cfg.maxDist * 1.44
      const floorY = floorAt(s.position.x, s.position.z)
      const offMesh = floorY === null
      // drifted indoors or behind a building? recycle it onto open street
      const boxedIn = !offMesh && !isOpenSpot(s.position.x, floorY, s.position.z)
      if (tooFar || offMesh || boxedIn) {
        const spot = findSpot(6)
        if (spot) placePuff(p, spot)
      }
    }

    for (const p of puffs) {
      const s = p.sprite
      s.position.x += p.vel.x * cfg.driftSpeed * dt
      s.position.z += p.vel.y * cfg.driftSpeed * dt
      s.material.rotation += p.spin * dt

      const dx = s.position.x - _camPos.x
      const dz = s.position.z - _camPos.z
      const dCam = Math.sqrt(dx * dx + dz * dz)
      // fade out puffs near the player so the foreground stays readable
      const nearFade = THREE.MathUtils.smoothstep(dCam, cfg.nearFade, cfg.nearFade * 2)
      // thicken with distance (aerial perspective) so the far end reads foggy
      const farBoost = 0.55 + 0.45 * THREE.MathUtils.smoothstep(dCam, 8, 22)
      const pulse = 1 - cfg.pulseAmount * (0.5 + 0.5 * Math.sin(time * p.pulseFreq * Math.PI * 2 + p.phase))
      const target = Math.min(cfg.opacity * p.baseOpacity * nearFade * farBoost * pulse, 1)
      // ease toward the target so relocated puffs fade in instead of popping
      s.material.opacity = THREE.MathUtils.lerp(s.material.opacity, target, Math.min(dt * 2.5, 1))
    }
  }

  // --- GUI ---
  if (gui) {
    const f = gui.addFolder('Fog / Mist')
    f.add(cfg, 'enabled').name('Enabled').onChange(build)
    f.add(cfg, 'count', 0, 80, 1).name('Puff count').onChange(build)
    f.addColor(cfg, 'color').name('Color').onChange(() => {
      for (const p of puffs) p.sprite.material.color.set(cfg.color)
    })
    f.add(cfg, 'opacity', 0, 1, 0.01).name('Density')
    f.add(cfg, 'size', 2, 25, 0.5).name('Puff size').onChange(build)
    f.add(cfg, 'height', 0.1, 6, 0.1).name('Band height').onChange(build)
    f.add(cfg, 'levelBand', 1, 10, 0.5).name('Level range').onChange(build)
    f.add(cfg, 'minDist', 0, 40, 0.5).name('Min distance').onChange(build)
    f.add(cfg, 'maxDist', 5, 80, 0.5).name('Max distance').onChange(build)
    f.add(cfg, 'nearFade', 0, 20, 0.5).name('Clear radius')
    f.add(cfg, 'driftSpeed', 0, 2, 0.05).name('Drift speed')
    f.add(cfg, 'pulseAmount', 0, 1, 0.05).name('Breathing')
    f.close()
  }

  build()

  return { update, cfg, rebuild: build, get puffs() { return puffs } }
}
