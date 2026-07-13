// Drone fighter enemy — ported from the drone-animator workshop.
// Hovers, slowly chases the player, and fires twin-gun bursts that stop at
// the player with an impact flash. Movement is blocked by the collider mesh
// (raycast-based, so it can't drift through walls).
//
// Tuning lives in /drone-settings.json (exported from the drone-animator
// with "Download settings file"); sensible defaults are used if it's absent.

import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const FX_RENDER_ORDER = 10 // draw drone bolts/flashes after the splat scene

export function createDroneSystem({
  scene, gui, getColliderModel, getPlayerPos, onPlayerHit,
  name = 'Drone Fighter',
  modelUrl = '/drone.glb',
  settingsUrl = '/drone-settings.json',
  spawn = null,
}) {
  // -------------------------------------------------- config (animator defaults)

  const flightCfg = {
    hoverHeight: 1.8,   // meters above the floor under the drone
    bobAmount: 0.12,
    bobSpeed: 1.4,
    swayAmount: 0.08,
  }

  const weaponCfg = {
    fireMode: 'both guns',
    burstCount: 3,
    burstGap: 0.07,
    burstInterval: 1.4,
    speed: 26,
    size: 0.05,
    stretch: 6,
    color: '#ff4d6a',
    glow: 3,
    flash: true,
    flashSize: 0.3,
    impactFlash: true,
    impactSize: 0.35,
  }

  const fxCfg = {
    coreColor: '#59f2ff',
    coreIntensity: 2.2,
    corePulse: 2.4,
  }

  const modelCfg = { scale: 1, rotX: 0, rotY: 180, rotZ: 0 }

  const mountCfg = {
    muzzleX: 0.48, muzzleY: -0.18, muzzleZ: -0.5,
  }

  const aiCfg = {
    enabled: true,
    followSpeed: 1.1,    // m/s — "follow me slowly"
    stopDistance: 4.5,   // keeps this far from the player
    aggroRange: 22,      // only shoots within this range (and with line of sight)
    turnSpeed: 3,        // how quickly it rotates to face the player
    bodyRadius: 0.65,    // collision padding against walls
    spawnX: 0, spawnY: 2.2, spawnZ: -8,
    maxHealth: 10,       // player shots to kill
    hitRadius: 0.8,      // how close a player bullet must pass to count as a hit
    breakAt: 0.35,       // below this health fraction it starts sputtering
  }
  if (spawn) Object.assign(aiCfg, { spawnX: spawn.x, spawnY: spawn.y, spawnZ: spawn.z })

  // deployment: drones stay hidden until the quest calls them in, then swoop
  // down into the alley from above the rooftops
  const deployState = {
    deployed: false,
    arriving: false,
    timer: 0,
    target: new THREE.Vector3(),
  }

  function deploy(delay = 0) {
    if (deployState.deployed) return
    deployState.deployed = true
    deployState.arriving = true
    deployState.timer = delay
    deployState.target.set(aiCfg.spawnX, aiCfg.spawnY, aiCfg.spawnZ)
    // start high above the alley with some lateral scatter, like it's
    // cresting the rooftops
    droneRoot.position.set(
      aiCfg.spawnX + (Math.random() - 0.5) * 5,
      aiCfg.spawnY + 11 + Math.random() * 4,
      aiCfg.spawnZ + (Math.random() - 0.5) * 5
    )
  }

  // health / damage state
  const hurt = {
    health: aiCfg.maxHealth,
    flashT: 0,          // red hurt-flash timer (1 → 0)
    dying: false,       // falling out of the sky
    dead: false,        // gone
    fallVel: 0,
    spin: new THREE.Vector3(),
    sparkTimer: 0,
    fadeT: 0,
  }

  // -------------------------------------------------- scene objects

  const droneRoot = new THREE.Group()
  droneRoot.position.set(aiCfg.spawnX, aiCfg.spawnY, aiCfg.spawnZ)
  const droneModel = new THREE.Group()
  const mountGroup = new THREE.Group() // flight space: forward is always -Z
  droneRoot.add(droneModel, mountGroup)
  scene.add(droneRoot)

  const gunMuzzles = []
  let coreMats = []
  let allMats = [] // every material on the model, with original colors stored
  let loaded = false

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

  // spiky star-burst texture for muzzle flashes (same as the animator's)
  function makeStarFlash() {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')
    ctx.translate(64, 64)
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + (i % 2 ? 0.26 : 0)
      const len = i % 2 ? 30 : 58
      const w = i % 2 ? 7 : 10
      const g = ctx.createLinearGradient(0, 0, Math.cos(ang) * len, Math.sin(ang) * len)
      g.addColorStop(0, 'rgba(255,255,255,0.95)')
      g.addColorStop(0.4, 'rgba(255,255,255,0.45)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(Math.cos(ang + Math.PI / 2) * w * 0.5, Math.sin(ang + Math.PI / 2) * w * 0.5)
      ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len)
      ctx.lineTo(Math.cos(ang - Math.PI / 2) * w * 0.5, Math.sin(ang - Math.PI / 2) * w * 0.5)
      ctx.closePath()
      ctx.fill()
    }
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 26)
    core.addColorStop(0, 'rgba(255,255,255,1)')
    core.addColorStop(0.5, 'rgba(255,255,255,0.5)')
    core.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = core
    ctx.fillRect(-64, -64, 128, 128)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const starFlash = makeStarFlash()

  function applyModelTransform() {
    droneModel.scale.setScalar(modelCfg.scale)
    droneModel.rotation.set(
      THREE.MathUtils.degToRad(modelCfg.rotX),
      THREE.MathUtils.degToRad(modelCfg.rotY),
      THREE.MathUtils.degToRad(modelCfg.rotZ)
    )
  }

  function applyMounts() {
    gunMuzzles.forEach((m, i) => {
      const side = i % 2 ? -1 : 1
      m.position.set(mountCfg.muzzleX * side, mountCfg.muzzleY, mountCfg.muzzleZ)
    })
  }

  // -------------------------------------------------- settings + model loading

  async function loadSettings() {
    try {
      const res = await fetch(settingsUrl)
      if (!res.ok) return
      const s = await res.json()
      Object.assign(flightCfg, s.flight || {})
      Object.assign(weaponCfg, s.weapons || {})
      Object.assign(fxCfg, s.fx || {})
      Object.assign(modelCfg, s.model || {})
      Object.assign(mountCfg, s.mounts || {})
      applyModelTransform()
      applyMounts()
    } catch { /* defaults are fine */ }
  }

  function loadModel() {
    new GLTFLoader().load(modelUrl, (gltf) => {
      const gltfScene = gltf.scene
      // normalize to ~1.2m across, centered (same as the animator)
      gltfScene.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(gltfScene)
      const size = box.getSize(new THREE.Vector3())
      const span = Math.max(size.x, size.y, size.z) || 1
      const fit = 1.2 / span
      gltfScene.scale.setScalar(fit)
      const center = box.getCenter(new THREE.Vector3()).multiplyScalar(fit)
      gltfScene.position.sub(center)
      droneModel.add(gltfScene)

      coreMats = []
      allMats = []
      gltfScene.traverse((o) => {
        if (!o.isMesh) return
        o.frustumCulled = false
        const mats = Array.isArray(o.material) ? o.material : [o.material]
        for (const m of mats) {
          if (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b > 0.05 || m.emissiveMap)) {
            coreMats.push(m)
          }
          if (m.color && !allMats.some((e) => e.mat === m)) {
            allMats.push({
              mat: m,
              color: m.color.clone(),
              opacity: m.opacity,
              transparent: m.transparent,
              emissive: m.emissive ? m.emissive.clone() : null,
              emissiveMap: m.emissiveMap || null,
              emissiveIntensity: m.emissiveIntensity,
            })
          }
        }
      })

      for (let i = 0; i < 2; i++) {
        const muzzle = new THREE.Object3D()
        mountGroup.add(muzzle)
        gunMuzzles.push(muzzle)
      }
      applyMounts()
      applyModelTransform()
      loaded = true
      console.log(`${name} loaded`, { glowMats: coreMats.length })
    })
  }

  loadSettings().then(loadModel)

  // -------------------------------------------------- weapons

  const bolts = []
  const flashes = []
  const boltGeo = new THREE.SphereGeometry(1, 12, 10)

  function fireBolt(muzzle, playerPos) {
    const spawn = muzzle.getWorldPosition(new THREE.Vector3())
    const at = playerPos.clone()
    const hitDist = at.distanceTo(spawn)
    const dir = at.sub(spawn).normalize()

    const color = new THREE.Color(weaponCfg.color).multiplyScalar(weaponCfg.glow)
    const bolt = new THREE.Mesh(boltGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }))
    const s = weaponCfg.size
    bolt.scale.set(s, s, s * weaponCfg.stretch)
    bolt.position.copy(spawn)
    bolt.lookAt(spawn.clone().add(dir))
    bolt.renderOrder = FX_RENDER_ORDER
    scene.add(bolt)
    bolts.push({ mesh: bolt, dir, dist: 0, hitDist })

    if (weaponCfg.flash) spawnMuzzleFlash(spawn, dir)
  }

  function spawnFlash(pos, color, sizeStart, life, riseSpeed = 0) {
    const f = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softDot, color,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }))
    f.position.copy(pos)
    f.scale.setScalar(sizeStart)
    f.renderOrder = FX_RENDER_ORDER
    scene.add(f)
    flashes.push({ sprite: f, t: 0, size: sizeStart, life, riseSpeed })
  }

  function addFlashSprite({ pos, map, color, size, life, grow = 1, spin = 0, vel = null, rot = 0 }) {
    const f = new THREE.Sprite(new THREE.SpriteMaterial({
      map, color,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      rotation: rot,
    }))
    f.position.copy(pos)
    f.scale.setScalar(size)
    f.renderOrder = FX_RENDER_ORDER
    scene.add(f)
    flashes.push({ sprite: f, t: 0, size, life, grow, spin, vel, sq: true })
  }

  const _lastFlash = { at: -1, pos: new THREE.Vector3() }
  function spawnMuzzleFlash(spawn, dir) {
    // when both muzzles share one spot (center-gun drones), don't double up
    const now = performance.now()
    if (now - _lastFlash.at < 16 && _lastFlash.pos.distanceToSquared(spawn) < 0.01) return
    _lastFlash.at = now
    _lastFlash.pos.copy(spawn)

    const s = weaponCfg.flashSize
    const base = new THREE.Color(weaponCfg.color)
    const hot = base.clone().lerp(new THREE.Color(1, 1, 1), 0.55).multiplyScalar(1.4)

    // spiky star core — pops in bright, dies fast
    addFlashSprite({
      pos: spawn, map: starFlash, color: hot,
      size: s, life: 0.08, grow: 0.5,
      rot: Math.random() * Math.PI * 2, spin: (Math.random() - 0.5) * 14,
    })
    // colored halo behind it — soft so bloom doesn't blow out
    addFlashSprite({
      pos: spawn, map: softDot, color: base.clone().multiplyScalar(0.55),
      size: s * 1.5, life: 0.12, grow: 1.2,
    })
    // a few sparks kicked out with the shot
    for (let i = 0; i < 4; i++) {
      const vel = dir.clone().multiplyScalar(2.2 + Math.random() * 1.5)
      vel.x += (Math.random() - 0.5) * 2.4
      vel.y += (Math.random() - 0.5) * 2.4
      vel.z += (Math.random() - 0.5) * 2.4
      addFlashSprite({
        pos: spawn, map: softDot, color: hot,
        size: s * (0.12 + Math.random() * 0.1), life: 0.16 + Math.random() * 0.12,
        grow: -0.6, vel,
      })
    }
  }

  function fireOnce(playerPos) {
    if (!gunMuzzles.length) return
    if (weaponCfg.fireMode === 'both guns') {
      for (const m of gunMuzzles) fireBolt(m, playerPos)
    } else {
      fireBolt(gunMuzzles[fireState.nextBarrel % gunMuzzles.length], playerPos)
      fireState.nextBarrel++
    }
  }

  const fireState = { burstLeft: 0, burstTimer: 0, intervalTimer: 1, nextBarrel: 0 }

  function updateWeapons(dt, playerPos, canShoot) {
    if (fireState.burstLeft > 0) {
      fireState.burstTimer -= dt
      if (fireState.burstTimer <= 0) {
        fireOnce(playerPos)
        fireState.burstLeft--
        fireState.burstTimer = weaponCfg.burstGap
      }
    }
    if (canShoot) {
      fireState.intervalTimer -= dt
      if (fireState.intervalTimer <= 0) {
        fireState.burstLeft = weaponCfg.burstCount
        fireState.burstTimer = 0
        fireState.intervalTimer = weaponCfg.burstInterval
      }
    }
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i]
      const step = weaponCfg.speed * dt
      b.mesh.position.addScaledVector(b.dir, step)
      b.dist += step
      if (b.dist >= b.hitDist) {
        // bolts fly to where the player WAS when fired — if the player is
        // still there, it's a hit; if they moved away, it's a dodged miss
        const hitPlayer = b.mesh.position.distanceTo(playerPos) < 1.2
        if (hitPlayer) {
          // no colored flash in the player's face — the red screen effect
          // (onPlayerHit) is the whole hit feedback
          if (onPlayerHit) onPlayerHit()
        } else if (weaponCfg.impactFlash) {
          spawnFlash(b.mesh.position, new THREE.Color(weaponCfg.color).multiplyScalar(weaponCfg.glow), weaponCfg.impactSize, 0.18)
        }
        scene.remove(b.mesh)
        b.mesh.material.dispose()
        bolts.splice(i, 1)
      }
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i]
      f.t += dt
      const a = f.t / f.life
      f.sprite.material.opacity = f.sq ? (1 - a) * (1 - a) : 1 - a
      const grow = f.grow === undefined ? 1 : f.grow
      f.sprite.scale.setScalar(Math.max(f.size * (1 + a * grow), 0.001))
      if (f.spin) f.sprite.material.rotation += f.spin * dt
      if (f.vel) f.sprite.position.addScaledVector(f.vel, dt)
      if (f.riseSpeed) f.sprite.position.y += f.riseSpeed * dt
      if (a >= 1) {
        scene.remove(f.sprite)
        f.sprite.material.dispose()
        flashes.splice(i, 1)
      }
    }
  }

  // -------------------------------------------------- movement + collision

  const raycaster = new THREE.Raycaster()
  raycaster.firstHitOnly = true // three-mesh-bvh fast path
  const _dir = new THREE.Vector3()
  const _down = new THREE.Vector3(0, -1, 0)
  const _lookPos = new THREE.Vector3()
  const _q = new THREE.Quaternion()
  const _m = new THREE.Matrix4()

  function castCollider(origin, dir, far) {
    const collider = getColliderModel()
    if (!collider) return null
    raycaster.set(origin, dir)
    raycaster.far = far
    const hits = raycaster.intersectObject(collider, true)
    return hits.length ? hits[0] : null
  }

  // Per-drone personality: a random phase and rate multiplier desyncs every
  // instance, and each holds its own hover altitude so a pack spreads out
  // vertically instead of floating in a synced row
  const seed = Math.random() * Math.PI * 2
  const rateMult = 0.8 + Math.random() * 0.5
  const hoverOffset = (Math.random() - 0.5) * 0.9
  // lazy figure-eight wander around the hold position
  const wander = {
    amount: 0.5 + Math.random() * 0.4,
    speedX: 0.23 + Math.random() * 0.14,
    speedZ: 0.16 + Math.random() * 0.12,
  }
  let time = seed * 3

  function updateFlight(dt, playerPos) {
    time += dt
    const pos = droneRoot.position

    // --- horizontal chase (slow follow, stops at stopDistance)
    _dir.set(playerPos.x - pos.x, 0, playerPos.z - pos.z)
    const flatDist = _dir.length()
    if (flatDist > aiCfg.stopDistance && flatDist > 0.001) {
      _dir.divideScalar(flatDist)
      const step = Math.min(aiCfg.followSpeed * dt, flatDist - aiCfg.stopDistance)
      // wall check: don't move if the collider is within (step + body radius)
      const hit = castCollider(pos, _dir, step + aiCfg.bodyRadius)
      if (!hit) {
        pos.addScaledVector(_dir, step)
      } else if (hit.face) {
        // slide along the wall instead of stopping dead
        const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
        n.y = 0
        const slide = _dir.clone().addScaledVector(n, -_dir.dot(n)).normalize()
        if (slide.lengthSq() > 0.01 && !castCollider(pos, slide, step + aiCfg.bodyRadius)) {
          pos.addScaledVector(slide, step)
        }
      }
    }

    // --- slow drifting wander so holding drones still roam a little
    // (wall-checked, so the drift can't push them into the collider)
    const wanderX = Math.sin(time * wander.speedX + seed) * wander.amount
    const wanderZ = Math.sin(time * wander.speedZ + seed * 1.7) * wander.amount
    const prevWX = Math.sin((time - dt) * wander.speedX + seed) * wander.amount
    const prevWZ = Math.sin((time - dt) * wander.speedZ + seed * 1.7) * wander.amount
    _dir.set(wanderX - prevWX, 0, wanderZ - prevWZ)
    const driftLen = _dir.length()
    if (driftLen > 0.0001 && !castCollider(pos, _dir.clone().divideScalar(driftLen), driftLen + aiCfg.bodyRadius)) {
      pos.add(_dir)
    }

    // --- hover height above the floor beneath the drone (per-drone altitude,
    // plus a slow breathing rise/fall so height itself keeps changing)
    const downHit = castCollider(new THREE.Vector3(pos.x, pos.y + 0.5, pos.z), _down, 30)
    if (downHit) {
      const breathe = Math.sin(time * 0.31 + seed) * 0.35
      const desiredY = downHit.point.y + Math.max(flightCfg.hoverHeight + hoverOffset + breathe, 0.8)
      pos.y = THREE.MathUtils.lerp(pos.y, desiredY, Math.min(dt * 2, 1))
    }

    // --- bob/sway offsets applied to the model, not the root (keeps physics clean)
    const bobY = Math.sin(time * flightCfg.bobSpeed * rateMult * Math.PI) * flightCfg.bobAmount
    const swayX = Math.sin(time * flightCfg.bobSpeed * rateMult * 0.7 + seed) * flightCfg.swayAmount
    droneModel.position.set(swayX, bobY, 0)
    mountGroup.position.copy(droneModel.position)

    // --- smoothly turn to face the player
    _lookPos.copy(playerPos)
    // Matrix4.lookAt uses camera convention: -Z points at the target,
    // which matches the drone's front (guns fire along -Z) — no flip needed
    _m.lookAt(pos, _lookPos, droneRoot.up)
    _q.setFromRotationMatrix(_m)
    droneRoot.quaternion.slerp(_q, Math.min(dt * aiCfg.turnSpeed, 1))

    // --- core glow pulse
    const pulse = 1 + 0.25 * Math.sin(time * fxCfg.corePulse)
    for (const m of coreMats) {
      m.emissive.set(fxCfg.coreColor)
      m.emissiveIntensity = fxCfg.coreIntensity * pulse
    }
  }

  // -------------------------------------------------- damage / death

  const _red = new THREE.Color(0x8f1020) // deep dark red — a bruise, not a siren
  const _seg = new THREE.Vector3()
  const _toCenter = new THREE.Vector3()

  // pos = bullet position now, prevPos = last frame — treat as a swept segment
  // so fast bullets can't skip through the drone between frames
  function tryHit(pos, prevPos) {
    if (!loaded || hurt.dying || hurt.dead || !aiCfg.enabled) return false
    if (!deployState.deployed || deployState.timer > 0) return false
    let dist
    if (prevPos) {
      _seg.copy(pos).sub(prevPos)
      const len = _seg.length()
      if (len > 0.0001) {
        _toCenter.copy(droneRoot.position).sub(prevPos)
        const t = THREE.MathUtils.clamp(_toCenter.dot(_seg) / (len * len), 0, 1)
        dist = _toCenter.addScaledVector(_seg, -t).length()
      } else {
        dist = pos.distanceTo(droneRoot.position)
      }
    } else {
      dist = pos.distanceTo(droneRoot.position)
    }
    if (dist > aiCfg.hitRadius) return false
    hurt.health -= 1
    hurt.flashT = 1 // the dark red body pulse is the whole hit feedback
    if (hurt.health <= 0) startDying()
    return true
  }

  function startDying() {
    hurt.dying = true
    hurt.fallVel = 0
    hurt.fadeT = 0
    hurt.spin.set(
      (Math.random() - 0.5) * 4,
      (Math.random() - 0.5) * 6,
      (Math.random() - 0.5) * 4
    )
  }

  function spawnSpark(intensity = 1) {
    const off = new THREE.Vector3(
      (Math.random() - 0.5) * 0.9,
      (Math.random() - 0.5) * 0.6,
      (Math.random() - 0.5) * 0.9
    )
    const colors = [0xffaa33, 0xff6622, 0xfff2aa, 0xff8844]
    const c = new THREE.Color(colors[Math.floor(Math.random() * colors.length)])
    spawnFlash(off.add(droneRoot.position), c.multiplyScalar(2.5), 0.08 + Math.random() * 0.12 * intensity, 0.15)
  }

  // While flashing, the emissive texture mask is lifted so the WHOLE shell can
  // glow — a soft rose-red bloom over the entire body rather than a harsh tint
  let tintActive = false
  function applyHurtTint(dt) {
    if (hurt.flashT <= 0) {
      if (tintActive) {
        tintActive = false
        for (const e of allMats) {
          e.mat.color.copy(e.color)
          if (e.mat.emissive && e.emissive) e.mat.emissive.copy(e.emissive)
          if ('emissiveMap' in e.mat) {
            e.mat.emissiveMap = e.emissiveMap
            e.mat.emissiveIntensity = e.emissiveIntensity
            e.mat.needsUpdate = true
          }
        }
      }
      return
    }
    if (!tintActive) {
      tintActive = true
      for (const e of allMats) {
        if ('emissiveMap' in e.mat && e.mat.emissiveMap) {
          e.mat.emissiveMap = null
          e.mat.needsUpdate = true
        }
      }
    }
    hurt.flashT = Math.max(hurt.flashT - dt * 2.2, 0)
    // one soft heartbeat of dark red per hit: swells up, throbs, fades out
    const pulse = Math.sin(Math.min(hurt.flashT, 1) * Math.PI)
    for (const e of allMats) {
      e.mat.color.copy(e.color).lerp(_red, pulse * 0.3)
      if (e.mat.emissive) {
        e.mat.emissive.copy(_red)
        e.mat.emissiveIntensity = pulse * 0.4
      }
    }
  }

  function respawn() {
    // the GUI respawn button also counts as a deployment (handy for testing)
    deployState.deployed = true
    deployState.arriving = false
    deployState.timer = 0
    hurt.health = aiCfg.maxHealth
    hurt.flashT = 0
    hurt.dying = false
    hurt.dead = false
    hurt.fadeT = 0
    droneRoot.position.set(aiCfg.spawnX, aiCfg.spawnY, aiCfg.spawnZ)
    droneRoot.rotation.set(0, 0, 0)
    droneRoot.visible = aiCfg.enabled
    // full material restore — the death fade and hurt tint touch all of these
    for (const e of allMats) {
      e.mat.color.copy(e.color)
      e.mat.opacity = e.opacity
      e.mat.transparent = e.transparent
      e.mat.depthWrite = true
      if (e.mat.emissive && e.emissive) e.mat.emissive.copy(e.emissive)
      if ('emissiveMap' in e.mat) {
        e.mat.emissiveMap = e.emissiveMap
        e.mat.emissiveIntensity = e.emissiveIntensity
        e.mat.needsUpdate = true
      }
    }
    droneModel.traverse((o) => { if (o.isMesh) o.renderOrder = 0 })
  }

  function updateDying(dt) {
    const pos = droneRoot.position
    // tumble + accelerate down (spin dies off once it's on the ground)
    const grounded = hurt.fadeT > 0
    if (!grounded) {
      hurt.fallVel += 9.8 * dt
      pos.y -= hurt.fallVel * dt
    } else {
      hurt.spin.multiplyScalar(Math.max(1 - dt * 6, 0))
    }
    droneRoot.rotation.x += hurt.spin.x * dt
    droneRoot.rotation.y += hurt.spin.y * dt
    droneRoot.rotation.z += hurt.spin.z * dt

    // floor check — but once the fade has started it must always finish:
    // re-testing the landing condition every frame let raycast jitter freeze
    // a half-faded wreck in the alley forever
    const downHit = castCollider(new THREE.Vector3(pos.x, pos.y + 1, pos.z), _down, 3)
    const floorY = downHit ? downHit.point.y : -0.27
    if (grounded || pos.y <= floorY + 0.35 || pos.y < -5) {
      // impact: one layered fireball — hot white core, orange body, big amber bloom
      if (hurt.fadeT === 0) {
        spawnFlash(pos, new THREE.Color(0xfff2cc).multiplyScalar(3.5), 0.5, 0.18)
        spawnFlash(pos, new THREE.Color(0xff8830).multiplyScalar(3), 1.1, 0.3)
        spawnFlash(pos, new THREE.Color(0xffaa44).multiplyScalar(2), 2.0, 0.45)
        pos.y = Math.max(pos.y, floorY + 0.35)
        // the fading wreck must draw AFTER the splat without writing depth,
        // otherwise it cuts a black box out of the scene behind it
        droneModel.traverse((o) => { if (o.isMesh) o.renderOrder = FX_RENDER_ORDER })
      }
      // the explosion IS the death: the wreck vanishes inside the fireball
      // (quick fade, no lingering sparkles)
      hurt.fadeT += dt
      const a = Math.min(hurt.fadeT / 0.3, 1)
      for (const e of allMats) {
        e.mat.transparent = true
        e.mat.depthWrite = false
        e.mat.opacity = e.opacity * (1 - a)
      }
      if (a >= 1) {
        hurt.dead = true
        droneRoot.visible = false
      }
    }
  }

  function hasLineOfSight(playerPos) {
    const pos = droneRoot.position
    const dist = pos.distanceTo(playerPos)
    _dir.copy(playerPos).sub(pos).normalize()
    const hit = castCollider(pos, _dir, dist - 0.3)
    return !hit
  }

  // -------------------------------------------------- GUI

  if (gui) {
    const f = gui.addFolder(name)
    f.add(aiCfg, 'enabled').name('Enabled')
    f.add(aiCfg, 'followSpeed', 0, 6, 0.05).name('Follow speed')
    f.add(aiCfg, 'stopDistance', 1, 15, 0.1).name('Keep distance')
    f.add(aiCfg, 'aggroRange', 2, 60, 0.5).name('Shoot range')
    f.add(flightCfg, 'hoverHeight', 0.5, 6, 0.05).name('Hover height')
    f.add(weaponCfg, 'burstInterval', 0.3, 6, 0.1).name('Time between bursts')
    f.add(weaponCfg, 'burstCount', 1, 10, 1).name('Burst count')
    f.add(aiCfg, 'maxHealth', 1, 60, 1).name('Max health (shots)')
    f.add(aiCfg, 'hitRadius', 0.3, 2, 0.05).name('Hit radius')
    f.add({ respawn }, 'respawn').name('Respawn drone')
    f.close()
  }

  // -------------------------------------------------- per-frame

  function update(dt) {
    if (!loaded) return
    if (!deployState.deployed) {
      droneRoot.visible = false
      return
    }
    droneRoot.visible = aiCfg.enabled && !hurt.dead && deployState.timer <= 0
    if (!aiCfg.enabled) return
    const playerPos = getPlayerPos()
    if (!playerPos) return

    if (hurt.dead) {
      // keep leftover bolts/flashes animating out
      updateWeapons(dt, playerPos, false)
      return
    }

    if (hurt.dying) {
      updateDying(dt)
      applyHurtTint(dt)
      updateWeapons(dt, playerPos, false)
      return
    }

    // --- fly-in: swoop from above the rooftops down to the hold point
    if (deployState.arriving) {
      if (deployState.timer > 0) {
        deployState.timer -= dt
        return
      }
      const toTarget = _dir.copy(deployState.target).sub(droneRoot.position)
      const dist = toTarget.length()
      const speed = THREE.MathUtils.clamp(dist * 2.2, 2, 10)
      droneRoot.position.addScaledVector(toTarget.normalize(), Math.min(speed * dt, dist))
      // face the player on the way down — menacing
      _lookPos.copy(playerPos)
      _m.lookAt(droneRoot.position, _lookPos, droneRoot.up)
      _q.setFromRotationMatrix(_m)
      droneRoot.quaternion.slerp(_q, Math.min(dt * 5, 1))
      applyHurtTint(dt)
      if (dist < 0.3) deployState.arriving = false
      return
    }

    updateFlight(dt, playerPos)

    // low health: sputter — sparks and jittery flight
    const frac = hurt.health / aiCfg.maxHealth
    if (frac <= aiCfg.breakAt) {
      hurt.sparkTimer -= dt
      if (hurt.sparkTimer <= 0) {
        spawnSpark(1)
        hurt.sparkTimer = 0.12 + Math.random() * 0.25
      }
      droneModel.position.x += (Math.random() - 0.5) * 0.04
      droneModel.position.y += (Math.random() - 0.5) * 0.04
      droneModel.rotation.z += (Math.random() - 0.5) * 0.05
    }

    applyHurtTint(dt)

    const dist = droneRoot.position.distanceTo(playerPos)
    const canShoot = dist <= aiCfg.aggroRange && hasLineOfSight(playerPos)
    updateWeapons(dt, playerPos, canShoot)
  }

  return {
    update, droneRoot, tryHit, respawn, deploy,
    get health() { return hurt.health },
    get dead() { return hurt.dead },
    get deployed() { return deployState.deployed },
  }
}
