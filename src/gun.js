// Arcane gun system — ported from the gun-animator tool.
// Loads /gun.glb as a first-person viewmodel, applies the glow/liquid shader,
// ambient particles, bullet bolts, recoil kick, idle sway, and the ammo/reload
// magic (wispy ribbons + optional wisp-mesh veil sucked into the barrel).
//
// Drop the animator's "Download settings file" JSON at /public/gun-settings.json
// and every slider you tuned there is applied here automatically.

import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js'

const AXES = {
  X: new THREE.Vector3(1, 0, 0),
  Y: new THREE.Vector3(0, 1, 0),
  Z: new THREE.Vector3(0, 0, 1),
}

const RIBBON_SEGS = 60

// The splat scene renders in the transparent pass; anything glowy must draw
// after it or it gets painted over (bullets "disappearing" in some spots)
const FX_RENDER_ORDER = 10


export function createGunSystem({ scene, camera, gui }) {
  // ---------------------------------------------------------------- settings

  const settings = { modelRotX: -90, modelRotY: 90, modelRotZ: 0 }

  const glowUniforms = {
    uTime: { value: 0 },
    uGlowIntensity: { value: 2.0 },
    uPulseSpeed: { value: 2.5 },
    uPulseAmount: { value: 0.35 },
    uSatThreshold: { value: 0.25 },
    uLiquidMix: { value: 0.85 },
    uFlowSpeed: { value: 1.5 },
    uFlowScale: { value: 25.0 },
    uDistort: { value: 0.012 },
    // per-gun color grade (post processing on just the gun's materials)
    uGunContrast: { value: 1.0 },
    uGunSaturation: { value: 1.0 },
    uGunBrightness: { value: 1.0 },
  }

  const particleCfg = {
    enabled: true, count: 24, size: 0.02, color: '#8fe3ff', opacity: 0.85,
    surfaceDist: 0.12, hoverAmount: 0.3, hoverSpeed: 0.6, additive: true,
    offsetX: 0, offsetY: 0, offsetZ: 0,
  }

  const bulletCfg = {
    fireAxis: 'Z', flipDir: false, speed: 14, range: 40, size: 0.035,
    shape: 'bolt', boltStretch: 5, color: '#7fe0ff', glow: 3,
    trail: true, trailLength: 0.6, trailOpacity: 0.5,
    flash: true, flashSize: 0.14, animateKick: true,
    muzzleX: 0, muzzleY: 0, muzzleZ: 0, muzzleAuto: true,
  }

  const recoilCfg = {
    duration: 0.35, kickBack: 0.08, kickUpDeg: 7,
    kickAxis: 'Z', tiltAxis: 'X', flipKick: false, flipTilt: false, snap: 0.15,
  }

  const swayCfg = {
    duration: 3.0, sideAmount: 0.006, bobAmount: 0.018, rollDeg: 0.8,
    sideAxis: 'X', upAxis: 'Y', rollAxis: 'Z',
    intensity: 0.35, // in-game multiplier on the animator's sway amounts
  }

  const playCfg = {
    offsetX: 0.11, offsetY: -0.145, dist: 0.15, scale: 0.38,
    idleWhilePlaying: true,
    holstered: false,
    hideOnSprint: true, // sprinting slings the gun away, stopping redraws it
    bobIntensity: 1, // walk-bob strength multiplier
  }

  const ammoCfg = {
    magSize: 60, reloadTime: 1.8,
    ribbonCount: 7, wispColorA: '#7a3cf0', wispColorB: '#aef6ff',
    ribbonWidth: 0.07, ribbonLength: 0.45, tipSharpness: 2.4, wispiness: 0.7,
    swirlRadius: 0.35, swirlTurns: 3.2, orbitFrac: 0.6, mistSpeed: 1.6,
    intensity: 1.8, sparkleCount: 20,
    meshWispMode: 'veil', meshWispCount: 2, meshWispSize: 0.55,
    meshWispGlow: 1.6, meshWispSpin: 0.6,
  }

  let clips = {} // { fire, idle, reload } from the animator's clip library

  // ---------------------------------------------------------------- state

  let ready = false
  let modelRoot = null
  let bones = []
  const boneByName = new Map()
  const restPose = new Map()
  let gunCenter = new THREE.Vector3()
  let gunHalfSize = new THREE.Vector3(0.5, 0.5, 0.5)
  let gunSpan = 1

  const rig = new THREE.Group()
  camera.add(rig)
  const particleGroup = new THREE.Group()
  const muzzleGroup = new THREE.Group()
  rig.add(particleGroup, muzzleGroup)

  let time = 0

  // ---------------------------------------------------------------- textures

  function makeSoftDotTexture() {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const ctx = c.getContext('2d')
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.4, 'rgba(255,255,255,0.6)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }
  const softDotTexture = makeSoftDotTexture()

  function makeStarTexture() {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const ctx = c.getContext('2d')
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.25, 'rgba(255,255,255,0.5)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'
    ctx.lineCap = 'round'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(32, 4); ctx.lineTo(32, 60)
    ctx.moveTo(4, 32); ctx.lineTo(60, 32)
    ctx.stroke()
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }
  const starTexture = makeStarTexture()

  // ---------------------------------------------------------------- HUD

  const ammoEl = document.createElement('div')
  Object.assign(ammoEl.style, {
    position: 'fixed', right: '20px', bottom: '18px',
    fontSize: '30px', fontWeight: '800', letterSpacing: '0.06em',
    color: '#cfe9ff', textShadow: '0 0 14px rgba(127,224,255,0.8)',
    pointerEvents: 'none', zIndex: '1000', fontFamily: 'monospace',
  })
  document.body.appendChild(ammoEl)

  const crosshairEl = document.createElement('div')
  Object.assign(crosshairEl.style, {
    position: 'fixed', top: '50%', left: '50%',
    width: '6px', height: '6px', margin: '-3px 0 0 -3px',
    borderRadius: '50%', background: 'rgba(255,255,255,0.9)',
    boxShadow: '0 0 6px rgba(127,224,255,0.9)',
    pointerEvents: 'none', zIndex: '999',
  })
  document.body.appendChild(crosshairEl)

  let ammo = ammoCfg.magSize
  let reloading = false

  function updateHud() {
    if (reloading) {
      ammoEl.textContent = 'RELOADING'
      ammoEl.style.color = '#c17dff'
      ammoEl.style.textShadow = '0 0 14px rgba(193,125,255,0.9)'
    } else {
      ammoEl.textContent = `${ammo} / ${ammoCfg.magSize}`
      ammoEl.style.color = ammo === 0 ? '#ff7d7d' : '#cfe9ff'
      ammoEl.style.textShadow =
        ammo === 0 ? '0 0 14px rgba(255,125,125,0.9)' : '0 0 14px rgba(127,224,255,0.8)'
    }
  }
  updateHud()

  // ---------------------------------------------------------------- glow shader

  function patchMaterialForGlow(mat) {
    if (mat.userData._glowPatched) return
    mat.userData._glowPatched = true
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, glowUniforms)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
          uniform float uTime; uniform float uGlowIntensity; uniform float uPulseSpeed;
          uniform float uPulseAmount; uniform float uSatThreshold; uniform float uLiquidMix;
          uniform float uFlowSpeed; uniform float uFlowScale; uniform float uDistort;
          uniform float uGunContrast; uniform float uGunSaturation; uniform float uGunBrightness;`)
        .replace('#include <map_fragment>', /* glsl */ `
          float glowMask = 0.0;
          vec3 glowColor = vec3(0.0);
          #ifdef USE_MAP
            vec4 baseTex = texture2D( map, vMapUv );
            float texMax = max( max( baseTex.r, baseTex.g ), baseTex.b );
            float texMin = min( min( baseTex.r, baseTex.g ), baseTex.b );
            float saturation = texMax - texMin;
            glowMask = smoothstep( uSatThreshold, uSatThreshold + 0.15, saturation );
            float t = uTime * uFlowSpeed;
            vec2 wob1 = vec2(
              sin( vMapUv.y * uFlowScale + t ),
              cos( vMapUv.x * uFlowScale * 1.2 - t * 1.35 )
            );
            vec2 wob2 = vec2(
              sin( vMapUv.y * uFlowScale * 2.3 - t * 0.7 + 1.7 ),
              cos( vMapUv.x * uFlowScale * 1.9 + t * 0.9 )
            );
            vec2 duv = vMapUv + uDistort * ( wob1 * 0.65 + wob2 * 0.35 );
            vec4 flowTex = texture2D( map, duv );
            vec4 sampledDiffuseColor = mix( baseTex, flowTex, glowMask * uLiquidMix );
            glowColor = sampledDiffuseColor.rgb;
            diffuseColor *= sampledDiffuseColor;
          #endif`)
        .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
          float pulse = 1.0 + uPulseAmount * sin( uTime * uPulseSpeed );
          totalEmissiveRadiance += glowColor * glowMask * uGlowIntensity * pulse;`)
        // color grade at the very end, after tone mapping + color space, so
        // the sliders behave like post processing but only touch the gun
        .replace('#include <dithering_fragment>', /* glsl */ `#include <dithering_fragment>
          vec3 gradeC = gl_FragColor.rgb;
          gradeC = ( gradeC - 0.5 ) * uGunContrast + 0.5;
          float gradeL = dot( gradeC, vec3( 0.299, 0.587, 0.114 ) );
          gradeC = mix( vec3( gradeL ), gradeC, uGunSaturation );
          gl_FragColor.rgb = max( gradeC * uGunBrightness, 0.0 );`)
    }
    mat.needsUpdate = true
  }

  // ---------------------------------------------------------------- pose helpers

  const _pq = new THREE.Quaternion()
  const _pqi = new THREE.Quaternion()

  function offsetBoneWorld(bone, rest, worldOffset) {
    bone.parent.getWorldQuaternion(_pq)
    _pqi.copy(_pq).invert()
    bone.position.copy(rest.p).add(worldOffset.clone().applyQuaternion(_pqi))
  }

  function rotateBoneWorld(bone, rest, worldAxis, deg) {
    bone.parent.getWorldQuaternion(_pq)
    _pqi.copy(_pq).invert()
    const delta = new THREE.Quaternion().setFromAxisAngle(worldAxis, THREE.MathUtils.degToRad(deg))
    bone.quaternion.copy(_pqi.clone().multiply(delta).multiply(_pq).multiply(rest.q))
  }

  function applyRestPose() {
    for (const b of bones) {
      const r = restPose.get(b)
      b.position.copy(r.p)
      b.quaternion.copy(r.q)
      b.scale.copy(r.s)
    }
  }

  function findRootBone() {
    return bones.find((b) => !(b.parent && b.parent.isBone)) || bones[0]
  }

  const _qa = new THREE.Quaternion()
  const _qb = new THREE.Quaternion()
  const lerp = (a, b, t) => a + (b - a) * t

  function sampleKeys(keys, t) {
    if (!keys || !keys.length) return
    const applyPose = (pose) => {
      for (const b of bones) {
        const d = pose[b.name]
        if (!d) continue
        b.position.fromArray(d.p)
        b.quaternion.fromArray(d.q)
        b.scale.fromArray(d.s)
      }
    }
    if (t <= keys[0].time) return applyPose(keys[0].pose)
    if (t >= keys[keys.length - 1].time) return applyPose(keys[keys.length - 1].pose)
    let i = 0
    while (i < keys.length - 1 && keys[i + 1].time < t) i++
    const k0 = keys[i]
    const k1 = keys[i + 1]
    const a = (t - k0.time) / Math.max(k1.time - k0.time, 1e-6)
    for (const b of bones) {
      const d0 = k0.pose[b.name]
      const d1 = k1.pose[b.name]
      if (!d0 || !d1) continue
      b.position.set(lerp(d0.p[0], d1.p[0], a), lerp(d0.p[1], d1.p[1], a), lerp(d0.p[2], d1.p[2], a))
      _qa.fromArray(d0.q)
      _qb.fromArray(d1.q)
      b.quaternion.slerpQuaternions(_qa, _qb, a)
      b.scale.set(lerp(d0.s[0], d1.s[0], a), lerp(d0.s[1], d1.s[1], a), lerp(d0.s[2], d1.s[2], a))
    }
  }

  function bulletDirection() {
    return AXES[bulletCfg.fireAxis].clone().multiplyScalar(bulletCfg.flipDir ? -1 : 1)
  }

  // ---------------------------------------------------------------- loading

  const loader = new GLTFLoader()

  let wispMeshTemplate = null
  loader.load('/wisp.glb', (g) => {
    g.scene.traverse((o) => {
      if (!wispMeshTemplate && o.isMesh) {
        o.geometry.computeBoundingSphere()
        o.geometry.computeBoundingBox()
        const size = o.geometry.boundingBox.getSize(new THREE.Vector3())
        const longAxis =
          size.x >= size.y && size.x >= size.z ? new THREE.Vector3(1, 0, 0)
            : size.y >= size.z ? new THREE.Vector3(0, 1, 0)
              : new THREE.Vector3(0, 0, 1)
        wispMeshTemplate = {
          geometry: o.geometry,
          radius: o.geometry.boundingSphere?.radius || 1,
          longAxis,
        }
      }
    })
  }, undefined, () => {})

  // ------------------------------------------------------------- weapons
  // Every gun the player can carry. Switch in the GUI; the pick is saved.
  const WEAPONS = {
    'Gun 1': '/guns/gun1.glb',
    'Gun 2': '/guns/gun2.glb',
    'Gun 3': '/guns/gun3.glb',
    'Gun 4': '/guns/gun4.glb',
    'Gun 5': '/guns/gun5.glb',
    'Gun 6': '/guns/gun6.glb',
    'Gun 7': '/guns/gun7.glb',
    'Gun 8': '/guns/gun8.glb',
    'Gun 9': '/guns/gun9.glb',
    'Classic (rigged)': '/guns/classic.glb',
  }
  let currentWeapon = 'Gun 9'

  // baseline placement per weapon (saved tune overrides these)
  const WEAPON_DEFAULTS = {
    'Classic (rigged)': { rot: [-90, 90, 0], offsetX: 0.11, offsetY: -0.145, dist: 0.15, scale: 0.38 },
    _generic: { rot: [0, -99, 0], offsetX: 0.16, offsetY: -0.22, dist: 0.26, scale: 0.455 },
  }

  // Snapshot of the stock effect settings (taken at init, after the settings
  // file loads). Every weapon switch resets to this before applying that
  // weapon's own saved tune — so tweaks NEVER leak from one gun to another.
  let baseline = null
  function captureBaseline() {
    baseline = {
      glow: Object.fromEntries(
        Object.entries(glowUniforms).filter(([k]) => k !== 'uTime').map(([k, u]) => [k, u.value])
      ),
      particles: { ...particleCfg },
      bullets: { ...bulletCfg },
      recoil: { ...recoilCfg },
      sway: { ...swayCfg },
      reloadFx: { ...ammoCfg },
    }
  }
  function restoreBaseline() {
    if (!baseline) return
    for (const [k, v] of Object.entries(baseline.glow)) glowUniforms[k].value = v
    Object.assign(particleCfg, baseline.particles)
    Object.assign(bulletCfg, baseline.bullets)
    Object.assign(recoilCfg, baseline.recoil)
    Object.assign(swayCfg, baseline.sway)
    Object.assign(ammoCfg, baseline.reloadFx)
  }

  function applyWeaponDefaults(name) {
    restoreBaseline() // clean slate: stock effects, no leftovers from the last gun
    const d = WEAPON_DEFAULTS[name] || WEAPON_DEFAULTS._generic
    settings.modelRotX = d.rot[0]
    settings.modelRotY = d.rot[1]
    settings.modelRotZ = d.rot[2]
    playCfg.offsetX = d.offsetX
    playCfg.offsetY = d.offsetY
    playCfg.dist = d.dist
    playCfg.scale = d.scale
    bulletCfg.muzzleAuto = true
    // then the saved tune for this specific weapon, if there is one
    const t = tuneStore.perWeapon[name]
    if (t) applyTune(t)
  }

  async function init() {
    // saved settings from the animator, if present
    try {
      const r = await fetch('/gun-settings.json')
      if (r.ok && (r.headers.get('content-type') || '').includes('json')) {
        applySettingsJson(await r.json())
      }
    } catch { /* defaults are fine */ }
    captureBaseline()
    loadTuneStore()
    if (WEAPONS[tuneStore.current]) currentWeapon = tuneStore.current
    applyWeaponDefaults(currentWeapon)
    loadWeapon(currentWeapon)
  }

  function clearGunModel() {
    if (!modelRoot) return
    const mount = modelRoot.parent === rig || !modelRoot.parent ? modelRoot : modelRoot.parent
    rig.remove(mount)
    bones.length = 0
    boneByName.clear()
    restPose.clear()
    modelRoot = null
    ready = false
  }

  function loadWeapon(name) {
    currentWeapon = name
    const url = WEAPONS[name] || '/gun.glb'
    loader.load(url, (gltf) => {
      clearGunModel()
      modelRoot = gltf.scene
      modelRoot.rotation.set(
        THREE.MathUtils.degToRad(settings.modelRotX),
        THREE.MathUtils.degToRad(settings.modelRotY),
        THREE.MathUtils.degToRad(settings.modelRotZ)
      )
      modelRoot.traverse((o) => {
        if (o.isBone) {
          bones.push(o)
          boneByName.set(o.name, o)
        }
        if (o.isMesh) {
          o.frustumCulled = false
          const mats = Array.isArray(o.material) ? o.material : [o.material]
          mats.forEach(patchMaterialForGlow)
        }
      })
      // Static (boneless) gun models get a pose pivot between the rig and
      // the mesh, so the recoil/sway/reload animation code — which moves a
      // "root bone" — still has something to move
      let mountRoot = modelRoot
      if (!bones.length) {
        const pivot = new THREE.Group()
        pivot.name = 'PosePivot'
        pivot.add(modelRoot)
        mountRoot = pivot
        bones.push(pivot)
      }
      for (const b of bones) {
        restPose.set(b, { p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() })
      }

      mountRoot.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(mountRoot)
      box.getCenter(gunCenter)
      box.getSize(gunHalfSize).multiplyScalar(0.5)
      gunSpan = Math.max(gunHalfSize.x, gunHalfSize.y, gunHalfSize.z) * 1.2 + 0.01

      rig.add(mountRoot)
      buildParticles()
      placeMuzzle()
      applyRigPlacement()
      ammo = ammoCfg.magSize
      updateHud()
      ready = true
      console.log(`Gun loaded (${name}) — ${bones.length} bones, span ${gunSpan.toFixed(2)}`)
    }, undefined, (e) => console.error(`Failed to load weapon ${name} (${url})`, e))
  }

  function switchWeapon(name) {
    if (!WEAPONS[name]) return
    applyWeaponDefaults(name)
    currentWeapon = name
    // remember the pick, but don't write a tune entry for a gun the player
    // hasn't touched — untouched guns should stay at their stock settings
    tuneStore.current = name
    localStorage.setItem(GUN_TUNE_KEY, JSON.stringify(tuneStore))
    loadWeapon(name)
  }

  // Q flips to the next gun in the list — each one arrives wearing exactly
  // the settings you saved for it
  const WEAPON_ORDER = Object.keys(WEAPONS)
  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'q' || e.repeat) return
    const tag = (e.target && e.target.tagName) || ''
    if (tag === 'INPUT' || tag === 'TEXTAREA') return
    const next = WEAPON_ORDER[(WEAPON_ORDER.indexOf(currentWeapon) + 1) % WEAPON_ORDER.length]
    switchWeapon(next)
  })

  // Re-orient the gun model live (GUI sliders) and re-derive everything that
  // depends on its bounding box: center, framing, muzzle spot, particles
  function refreshModelOrientation() {
    if (!modelRoot) return
    applyRestPose()
    modelRoot.rotation.set(
      THREE.MathUtils.degToRad(settings.modelRotX),
      THREE.MathUtils.degToRad(settings.modelRotY),
      THREE.MathUtils.degToRad(settings.modelRotZ)
    )
    // measure outside the rig so camera/rig transforms don't leak into the box
    const mount = modelRoot.parent === rig || !modelRoot.parent ? modelRoot : modelRoot.parent
    rig.remove(mount)
    mount.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(mount)
    box.getCenter(gunCenter)
    box.getSize(gunHalfSize).multiplyScalar(0.5)
    gunSpan = Math.max(gunHalfSize.x, gunHalfSize.y, gunHalfSize.z) * 1.2 + 0.01
    rig.add(mount)
    placeMuzzle()
    applyRigPlacement()
    buildParticles()
  }

  // GUI tweaks to the gun survive refreshes (same idea as NPC placements).
  // Each weapon keeps its own tune, plus which weapon is currently chosen.
  const GUN_TUNE_KEY = 'fpsarcane-gun-tune'
  let tuneStore = { current: null, perWeapon: {} }

  function persistGunTune() {
    tuneStore.current = currentWeapon
    tuneStore.perWeapon[currentWeapon] = {
      modelRotX: settings.modelRotX, modelRotY: settings.modelRotY, modelRotZ: settings.modelRotZ,
      offsetX: playCfg.offsetX, offsetY: playCfg.offsetY, dist: playCfg.dist, scale: playCfg.scale,
      muzzleAuto: bulletCfg.muzzleAuto,
      muzzleX: bulletCfg.muzzleX, muzzleY: bulletCfg.muzzleY, muzzleZ: bulletCfg.muzzleZ,
      // the full animator surface: every glow uniform (except the clock) and
      // every effect config, so all the GUI folders survive refreshes
      glow: Object.fromEntries(
        Object.entries(glowUniforms).filter(([k]) => k !== 'uTime').map(([k, u]) => [k, u.value])
      ),
      particles: { ...particleCfg },
      bullets: { ...bulletCfg },
      recoil: { ...recoilCfg },
      sway: { ...swayCfg },
      reloadFx: { ...ammoCfg },
    }
    localStorage.setItem(GUN_TUNE_KEY, JSON.stringify(tuneStore))
  }

  function applyTune(t) {
    Object.assign(settings, { modelRotX: t.modelRotX, modelRotY: t.modelRotY, modelRotZ: t.modelRotZ })
    Object.assign(playCfg, { offsetX: t.offsetX, offsetY: t.offsetY, dist: t.dist, scale: t.scale })
    if (t.muzzleAuto != null) {
      bulletCfg.muzzleAuto = t.muzzleAuto
      bulletCfg.muzzleX = t.muzzleX
      bulletCfg.muzzleY = t.muzzleY
      bulletCfg.muzzleZ = t.muzzleZ
    }
    if (t.liquid) { // old save format, superseded by t.glow
      glowUniforms.uFlowSpeed.value = t.liquid.flowSpeed
      glowUniforms.uDistort.value = t.liquid.distort
      glowUniforms.uPulseSpeed.value = t.liquid.pulseSpeed
      glowUniforms.uPulseAmount.value = t.liquid.pulseAmount
    }
    if (t.glow) {
      for (const [k, v] of Object.entries(t.glow)) {
        if (glowUniforms[k]) glowUniforms[k].value = v
      }
    }
    if (t.particles) Object.assign(particleCfg, t.particles)
    if (t.bullets) Object.assign(bulletCfg, t.bullets)
    if (t.recoil) Object.assign(recoilCfg, t.recoil)
    if (t.sway) Object.assign(swayCfg, t.sway)
    if (t.reloadFx) Object.assign(ammoCfg, t.reloadFx)
  }

  function loadTuneStore() {
    try {
      const t = JSON.parse(localStorage.getItem(GUN_TUNE_KEY) || 'null')
      if (!t) return
      // migrate the old single-gun save format (fields at the top level)
      if (t.modelRotX != null) tuneStore = { current: 'Gun 9', perWeapon: { 'Gun 9': t } }
      else if (t.perWeapon) tuneStore = t
    } catch { /* corrupt save — defaults win */ }
  }

  function applySettingsJson(s) {
    Object.assign(settings, s.settings || {})
    for (const [k, v] of Object.entries(s.glow || {})) {
      if (glowUniforms[k]) glowUniforms[k].value = v
    }
    if (s.glowEnabled === false) {
      glowUniforms.uGlowIntensity.value = 0
      glowUniforms.uLiquidMix.value = 0
    }
    Object.assign(particleCfg, s.particles || {})
    Object.assign(bulletCfg, s.bullets || {})
    delete bulletCfg.autoFire
    delete bulletCfg.fireRate
    Object.assign(recoilCfg, s.recoil || {})
    Object.assign(swayCfg, s.sway || {})
    Object.assign(playCfg, s.play || {})
    Object.assign(ammoCfg, s.ammo || {})
    clips = s.clips || {}
    console.log('Gun settings loaded from /gun-settings.json')
  }

  const rigBasePos = new THREE.Vector3()
  const rigBaseQuat = new THREE.Quaternion()

  function applyRigPlacement() {
    if (playCfg.scale === 0) playCfg.scale = Math.round((0.3 / gunSpan) * 1000) / 1000
    const q = new THREE.Quaternion().setFromUnitVectors(bulletDirection(), new THREE.Vector3(0, 0, -1))
    rig.quaternion.copy(q)
    rig.scale.setScalar(playCfg.scale)
    rig.position
      .set(playCfg.offsetX, playCfg.offsetY, -playCfg.dist)
      .sub(gunCenter.clone().applyQuaternion(q).multiplyScalar(playCfg.scale))
    rigBasePos.copy(rig.position)
    rigBaseQuat.copy(rig.quaternion)
  }

  // ------------------------------------------------------------- holster

  let holsterT = 0 // 0 = drawn, 1 = fully away
  let drawBounceT = -1 // settle-bounce timer after drawing
  const _holsterTilt = new THREE.Quaternion()
  const _holsterEuler = new THREE.Euler()

  let lastHolstered = false
  function setHolstered(v) {
    playCfg.holstered = v
    if (v === lastHolstered) return
    lastHolstered = v
    ammoEl.style.display = v ? 'none' : ''
    crosshairEl.style.display = v ? 'none' : ''
    if (!v) drawBounceT = -1
  }

  function updateHolster(dt) {
    const target = playCfg.holstered ? 1 : 0
    if (holsterT !== target) {
      // hiding is a slower flourish, drawing snaps back fast
      const step = dt * (playCfg.holstered ? 3.2 : 6)
      const before = holsterT
      holsterT = holsterT < target ? Math.min(holsterT + step, 1) : Math.max(holsterT - step, 0)
      if (before > 0 && holsterT === 0) drawBounceT = 0 // just finished drawing
    }
    rig.visible = holsterT < 0.999
    rig.position.copy(rigBasePos)
    rig.quaternion.copy(rigBaseQuat)

    if (holsterT > 0) {
      const e = holsterT * holsterT * (3 - 2 * holsterT) // smoothstep
      // sweep: down, out to the right, slightly pulled back
      rig.position.x += 0.24 * e
      rig.position.y -= 0.62 * e
      rig.position.z += 0.16 * e
      // twirl: tilt down + yaw out + barrel roll, like slinging it away
      _holsterEuler.set(-1.6 * e, 0.8 * e, 1.4 * e)
      _holsterTilt.setFromEuler(_holsterEuler)
      rig.quaternion.copy(_holsterTilt).multiply(rigBaseQuat)
    } else if (drawBounceT >= 0) {
      // small springy settle after the draw
      drawBounceT += dt
      const b = Math.sin(drawBounceT * 16) * Math.exp(-drawBounceT * 7) * 0.12
      _holsterTilt.setFromAxisAngle(AXES.X, b)
      rig.quaternion.copy(_holsterTilt).multiply(rigBaseQuat)
      rig.position.y -= b * 0.15
      if (drawBounceT > 0.9) drawBounceT = -1
    }
  }

  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'h') return
    const tag = (e.target && e.target.tagName) || ''
    if (tag === 'INPUT' || tag === 'TEXTAREA') return
    setHolstered(!playCfg.holstered)
  })

  // ------------------------------------------------- movement animation
  // Fed by the character controller each frame (speed, grounded, vertical vel)

  const moveState = { speed: 0, grounded: true, vertVel: 0, sprinting: false }
  function setMovementState(s) { Object.assign(moveState, s) }

  let bobPhase = 0
  let bobAmp = 0
  let airLag = 0
  let landT = -1
  let airTime = 0
  let wasAirborne = false
  let sprintT = 0
  let autoHolstered = false // holstered by sprinting, not by the player
  let sprintHoldT = 0 // how long the sprint state has been held
  const _moveTilt = new THREE.Quaternion()
  const _sprintEuler = new THREE.Euler()

  function updateMovementAnim(dt) {
    // Debounce grounded: snap-to-ground makes it flicker every few frames
    // while standing still, so only sustained air counts as a jump/fall
    if (moveState.grounded) airTime = 0
    else airTime += dt
    const airborne = airTime > 0.1

    // Sprinting makes the gun vanish (the holster sparkle-poof); easing off
    // the sprint draws it right back. Debounced so a single quick tap of
    // shift doesn't flicker the gun away and back.
    if (playCfg.hideOnSprint) {
      const running = moveState.sprinting && moveState.speed > 0.06 && !airborne
      sprintHoldT = running ? sprintHoldT + dt : 0
      if (sprintHoldT > 0.12 && !playCfg.holstered) {
        autoHolstered = true
        setHolstered(true)
      } else if (!running && autoHolstered && playCfg.holstered) {
        autoHolstered = false
        setHolstered(false)
      }
    }

    if (holsterT > 0.5) { wasAirborne = airborne; return }
    const k = playCfg.bobIntensity

    // --- walk/run bob: fades in with speed, faster + wider when sprinting
    const speedNorm = Math.min(moveState.speed / 0.1, 2) // 1 ≈ walking, 2 ≈ sprinting
    const target = airborne ? 0 : speedNorm
    bobAmp += (target - bobAmp) * Math.min(dt * 8, 1)
    if (bobAmp > 0.01) {
      bobPhase += dt * (7 + 3.5 * speedNorm)
      rig.position.x += Math.cos(bobPhase) * 0.009 * bobAmp * k
      rig.position.y -= Math.abs(Math.sin(bobPhase)) * 0.011 * bobAmp * k
      // subtle roll with the side-to-side sway
      _moveTilt.setFromAxisAngle(AXES.Z, Math.cos(bobPhase) * 0.012 * bobAmp * k)
      rig.quaternion.premultiply(_moveTilt)
    }

    // --- sprint: lower the gun while running with shift
    const sprintTarget = moveState.sprinting && speedNorm > 0.6 && !airborne ? 1 : 0
    sprintT += (sprintTarget - sprintT) * Math.min(dt * 6, 1)
    if (sprintT > 0.01) {
      const e = sprintT * sprintT * (3 - 2 * sprintT)
      rig.position.y -= 0.11 * e
      rig.position.x += 0.045 * e
      _sprintEuler.set(-0.55 * e, 0.28 * e, 0.18 * e) // barrel down, angled across
      _moveTilt.setFromEuler(_sprintEuler)
      rig.quaternion.premultiply(_moveTilt)
    }

    // --- jump: gun lags against vertical motion (dips going up, floats falling)
    const targetLag = airborne
      ? THREE.MathUtils.clamp(moveState.vertVel * 0.09, -0.055, 0.045)
      : 0
    airLag += (targetLag - airLag) * Math.min(dt * 9, 1)
    if (Math.abs(airLag) > 0.002) {
      rig.position.y -= airLag * k
      _moveTilt.setFromAxisAngle(AXES.X, airLag * 1.6 * k)
      rig.quaternion.premultiply(_moveTilt)
    }

    // --- landing: springy dip, only after genuinely being in the air
    if (wasAirborne && !airborne && airTime === 0) landT = 0
    wasAirborne = airborne
    if (landT >= 0) {
      landT += dt
      const b = Math.sin(landT * 13) * Math.exp(-landT * 7.5) * 0.05 * k
      rig.position.y -= b
      _moveTilt.setFromAxisAngle(AXES.X, b * 1.2)
      rig.quaternion.premultiply(_moveTilt)
      if (landT > 0.9) landT = -1
    }
  }

  // ---------------------------------------------------------------- particles

  let particles = null
  let particleData = []

  function buildParticles() {
    if (particles) {
      particleGroup.remove(particles)
      particles.geometry.dispose()
      particles.material.dispose()
      particles = null
    }
    particleData = []
    if (!particleCfg.enabled || particleCfg.count === 0 || !modelRoot) return
    let mesh = null
    modelRoot.traverse((o) => { if (!mesh && o.isMesh) mesh = o })
    if (!mesh) return
    // Sample in RIG-local space (not world space): the points live under the
    // rig, so world coords would bake in the camera position and float away
    mesh.updateWorldMatrix(true, false)
    rig.updateWorldMatrix(true, false)
    const rigInv = new THREE.Matrix4().copy(rig.matrixWorld).invert()
    const meshToRig = new THREE.Matrix4().multiplyMatrices(rigInv, mesh.matrixWorld)
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(meshToRig)
    const sampler = new MeshSurfaceSampler(mesh).build()
    const dist = particleCfg.surfaceDist * gunSpan
    const positions = new Float32Array(particleCfg.count * 3)
    const _p = new THREE.Vector3()
    const _n = new THREE.Vector3()
    for (let i = 0; i < particleCfg.count; i++) {
      sampler.sample(_p, _n)
      _p.applyMatrix4(meshToRig)
      _n.applyMatrix3(normalMatrix).normalize()
      const base = _p.clone().addScaledVector(_n, dist * (0.4 + Math.random()))
      particleData.push({ base, phase: Math.random() * Math.PI * 2, speed: 0.5 + Math.random() })
      positions.set([base.x, base.y, base.z], i * 3)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    particles = new THREE.Points(geo, new THREE.PointsMaterial({
      map: softDotTexture,
      color: new THREE.Color(particleCfg.color),
      size: particleCfg.size * playCfg.scale,
      transparent: true,
      opacity: particleCfg.opacity,
      depthWrite: false,
      blending: particleCfg.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      sizeAttenuation: true,
    }))
    particles.frustumCulled = false
    particles.renderOrder = FX_RENDER_ORDER
    particleGroup.add(particles)
    particleGroup.position.set(particleCfg.offsetX, particleCfg.offsetY, particleCfg.offsetZ)
  }

  function updateParticles() {
    if (!particles) return
    const hover = particleCfg.hoverAmount * gunSpan * 0.06
    const pos = particles.geometry.attributes.position
    for (let i = 0; i < particleData.length; i++) {
      const p = particleData[i]
      const t = time * p.speed * particleCfg.hoverSpeed
      pos.setXYZ(
        i,
        p.base.x + Math.sin(t + p.phase) * hover,
        p.base.y + Math.sin(t * 1.3 + p.phase * 2.1) * hover * 1.4,
        p.base.z + Math.cos(t * 0.8 + p.phase * 1.7) * hover
      )
    }
    pos.needsUpdate = true
  }

  // ---------------------------------------------------------------- muzzle

  function placeMuzzle() {
    if (bulletCfg.muzzleAuto) {
      const dir = bulletDirection()
      const half = Math.abs(gunHalfSize.dot(dir)) + gunSpan * 0.1
      const p = gunCenter.clone().addScaledVector(dir, half)
      muzzleGroup.position.copy(p)
      // keep the GUI sliders in sync so switching to manual doesn't jump
      bulletCfg.muzzleX = +p.x.toFixed(3)
      bulletCfg.muzzleY = +p.y.toFixed(3)
      bulletCfg.muzzleZ = +p.z.toFixed(3)
    } else {
      muzzleGroup.position.set(bulletCfg.muzzleX, bulletCfg.muzzleY, bulletCfg.muzzleZ)
    }
    muzzleMarker.scale.setScalar(gunSpan * 0.045)
  }

  // Glowing marker on the muzzle point — turn it on while adjusting where
  // bullets come out, so you can see exactly what you're moving
  const muzzleMarker = new THREE.Mesh(
    new THREE.SphereGeometry(1, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0xffdd55, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
    })
  )
  muzzleMarker.renderOrder = FX_RENDER_ORDER + 1
  muzzleMarker.visible = false
  muzzleGroup.add(muzzleMarker)

  // ---------------------------------------------------------------- bullets

  const bulletGeo = new THREE.SphereGeometry(1, 16, 12)
  const activeBullets = []
  const activeFlashes = []

  // Optional world hit test — set by the game (e.g. drone enemy). Called with
  // the bullet's position before and after each step (a swept segment, so fast
  // bullets can't tunnel through targets); return true to consume the bullet.
  let hitTest = null
  function setHitTest(fn) { hitTest = fn }
  const _prevPos = new THREE.Vector3()

  function spawnBullet() {
    const spawn = muzzleGroup.getWorldPosition(new THREE.Vector3())
    // Aim at the crosshair: bullets converge on the point the camera looks at,
    // instead of flying parallel to the view (which reads as "shooting sideways")
    const camDir = camera.getWorldDirection(new THREE.Vector3())
    const target = camera.getWorldPosition(new THREE.Vector3()).addScaledVector(camDir, bulletCfg.range)
    const dir = target.sub(spawn).normalize()
    const color = new THREE.Color(bulletCfg.color).multiplyScalar(bulletCfg.glow)
    const group = new THREE.Group()
    group.position.copy(spawn)
    group.lookAt(group.position.clone().add(dir))

    const head = new THREE.Mesh(
      bulletGeo,
      new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false })
    )
    head.renderOrder = FX_RENDER_ORDER
    const s = bulletCfg.size
    head.scale.set(s, s, bulletCfg.shape === 'bolt' ? s * bulletCfg.boltStretch : s)
    group.add(head)

    let trailMesh = null
    if (bulletCfg.trail) {
      trailMesh = new THREE.Mesh(
        bulletGeo,
        new THREE.MeshBasicMaterial({
          color, transparent: true, opacity: bulletCfg.trailOpacity,
          blending: THREE.AdditiveBlending, depthWrite: false,
        })
      )
      trailMesh.renderOrder = FX_RENDER_ORDER
      trailMesh.scale.set(s * 0.5, s * 0.5, bulletCfg.trailLength)
      trailMesh.position.z = -(bulletCfg.trailLength * 0.5 + s)
      group.add(trailMesh)
    }

    scene.add(group)
    activeBullets.push({ group, head, trailMesh, dir, dist: 0, speed: bulletCfg.speed })

    if (bulletCfg.flash) {
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softDotTexture,
        color: new THREE.Color(bulletCfg.color).multiplyScalar(2),
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      }))
      flash.renderOrder = FX_RENDER_ORDER
      flash.position.copy(spawn)
      flash.scale.setScalar(bulletCfg.flashSize * 0.4)
      scene.add(flash)
      activeFlashes.push({ sprite: flash, t: 0, life: 0.09 })
    }
  }

  function updateBullets(dt) {
    for (let i = activeBullets.length - 1; i >= 0; i--) {
      const b = activeBullets[i]
      const step = b.speed * dt
      _prevPos.copy(b.group.position)
      b.group.position.addScaledVector(b.dir, step)
      b.dist += step
      const fade = 1 - Math.max(b.dist / bulletCfg.range - 0.8, 0) * 5
      b.head.material.opacity = Math.max(fade, 0)
      if (b.trailMesh) b.trailMesh.material.opacity = Math.max(fade * bulletCfg.trailOpacity, 0)
      if (b.dist > bulletCfg.range || (hitTest && hitTest(b.group.position, _prevPos))) {
        scene.remove(b.group)
        b.head.material.dispose()
        b.trailMesh?.material.dispose()
        activeBullets.splice(i, 1)
      }
    }
    for (let i = activeFlashes.length - 1; i >= 0; i--) {
      const f = activeFlashes[i]
      f.t += dt
      const a = f.t / f.life
      f.sprite.scale.setScalar(bulletCfg.flashSize * (0.4 + a * 0.8))
      f.sprite.material.opacity = 1 - a
      if (a >= 1) {
        scene.remove(f.sprite)
        f.sprite.material.dispose()
        activeFlashes.splice(i, 1)
      }
    }
  }

  // ---------------------------------------------------------------- fire kick

  let fireAnimT = -1
  let fireAnimDur = 0.35
  let lastShotAt = -Infinity

  function triggerFireAnim() {
    if (!bulletCfg.animateKick || !bones.length) return
    const now = performance.now() / 1000
    const interval = now - lastShotAt
    lastShotAt = now
    const clip = clips.fire
    const base = clip && clip.keyframes.length ? clip.duration : recoilCfg.duration
    fireAnimDur = Math.max(Math.min(base, interval * 0.9), 0.06)
    fireAnimT = 0
  }

  function updateFireAnim(dt) {
    if (fireAnimT < 0) return
    fireAnimT += dt
    const clip = clips.fire
    if (clip && clip.keyframes.length) {
      const rate = clip.duration / fireAnimDur
      sampleKeys(clip.keyframes, fireAnimT * rate)
      if (fireAnimT >= fireAnimDur) endFireAnim()
      return
    }
    const d = Math.max(fireAnimDur, 0.01)
    const x = Math.min(fireAnimT / d, 1)
    const attack = recoilCfg.snap
    const amount = x < attack ? x / attack : Math.pow(1 - (x - attack) / (1 - attack), 1.6)
    const root = findRootBone()
    const rest = restPose.get(root)
    const kickDir = AXES[recoilCfg.kickAxis].clone()
      .multiplyScalar(recoilCfg.flipKick ? 1 : -1)
      .applyQuaternion(camera.quaternion)
    const tiltAxis = AXES[recoilCfg.tiltAxis].clone().applyQuaternion(camera.quaternion)
    const tiltSign = recoilCfg.flipTilt ? 1 : -1
    offsetBoneWorld(root, rest, kickDir.multiplyScalar(recoilCfg.kickBack * amount))
    rotateBoneWorld(root, rest, tiltAxis, recoilCfg.kickUpDeg * amount * tiltSign)
    if (x >= 1) endFireAnim()
  }

  function endFireAnim() {
    fireAnimT = -1
    applyRestPose()
  }

  // ---------------------------------------------------------------- idle sway

  function updateIdle() {
    if (!playCfg.idleWhilePlaying || fireAnimT >= 0 || reloading || !bones.length) return
    const idle = clips.idle
    if (idle && idle.keyframes.length) {
      sampleKeys(idle.keyframes, time % Math.max(idle.duration, 0.01))
      return
    }
    const root = findRootBone()
    const rest = restPose.get(root)
    const ph = (time / Math.max(swayCfg.duration, 0.1)) * Math.PI * 2
    const side = AXES[swayCfg.sideAxis].clone().applyQuaternion(camera.quaternion)
    const up = AXES[swayCfg.upAxis].clone().applyQuaternion(camera.quaternion)
    const rollAxis = AXES[swayCfg.rollAxis].clone().applyQuaternion(camera.quaternion)
    const k = swayCfg.intensity
    const offset = side
      .multiplyScalar(Math.sin(ph) * swayCfg.sideAmount * k)
      .addScaledVector(up, (0.5 - 0.5 * Math.cos(ph * 2)) * swayCfg.bobAmount * k)
    offsetBoneWorld(root, rest, offset)
    rotateBoneWorld(root, rest, rollAxis, Math.sin(ph) * swayCfg.rollDeg * k)
  }

  // ---------------------------------------------------------------- reload FX

  let reloadT = 0
  let emptyDelay = 0
  let swirlGroup = null
  let ribbonData = []
  let veilData = []
  let meshWispData = []
  let sparklePoints = null
  let sparkleData = []

  function makeVeilMaterial(warp) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uGlow: { value: ammoCfg.meshWispGlow },
        uWarp: { value: warp },
        uColorA: { value: new THREE.Color(ammoCfg.wispColorA) },
        uColorB: { value: new THREE.Color(ammoCfg.wispColorB) },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uWarp;
        varying float vFres;
        void main() {
          vec3 p = position;
          float w =
            sin(p.y * 3.0 + uTime * 1.6) +
            0.6 * sin(p.x * 5.1 + uTime * 2.3) +
            0.4 * sin(p.z * 7.3 + uTime * 1.1);
          p += normal * w * uWarp;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vec3 n = normalize(normalMatrix * normal);
          vec3 viewDir = normalize(-mv.xyz);
          vFres = pow(1.0 - abs(dot(n, viewDir)), 1.6);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uOpacity;
        uniform float uGlow;
        varying float vFres;
        void main() {
          vec3 col = mix(uColorA, uColorB, vFres) * uGlow;
          gl_FragColor = vec4(col * vFres * uOpacity, 1.0);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  }

  function buildSwirl() {
    if (swirlGroup) {
      muzzleGroup.remove(swirlGroup)
      for (const r of ribbonData) {
        r.core.geometry.dispose(); r.core.material.dispose()
        r.haze.geometry.dispose(); r.haze.material.dispose()
      }
      for (const w of veilData) w.mesh.material.dispose()
      for (const w of meshWispData) w.mesh.material.dispose()
      sparklePoints?.geometry.dispose()
      sparklePoints?.material.dispose()
      swirlGroup = sparklePoints = null
    }
    ribbonData = []
    veilData = []
    meshWispData = []
    sparkleData = []

    const dir = bulletDirection()
    const u = Math.abs(dir.y) > 0.9
      ? new THREE.Vector3(1, 0, 0)
      : new THREE.Vector3(0, 1, 0).cross(dir).normalize()
    const v = dir.clone().cross(u).normalize()
    const R = ammoCfg.swirlRadius * gunSpan
    const colorA = new THREE.Color(ammoCfg.wispColorA)
    const colorB = new THREE.Color(ammoCfg.wispColorB)

    swirlGroup = new THREE.Group()
    swirlGroup.visible = false
    muzzleGroup.add(swirlGroup)

    const _c = new THREE.Color()
    const makeStrip = (colorScale, tint) => {
      const verts = (RIBBON_SEGS + 1) * 3
      const positions = new Float32Array(verts * 3)
      const colors = new Float32Array(verts * 3)
      const indices = []
      for (let k = 0; k < RIBBON_SEGS; k++) {
        const a = k * 3
        const b = (k + 1) * 3
        indices.push(a, a + 1, b, a + 1, b + 1, b)
        indices.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1)
      }
      for (let k = 0; k <= RIBBON_SEGS; k++) {
        const t = k / RIBBON_SEGS
        _c.copy(colorB).lerp(colorA, Math.min(t * 1.7, 1))
        if (tint) _c.lerp(tint, 0.25)
        if (t < 0.12) _c.lerp(new THREE.Color(0xffffff), (1 - t / 0.12) * 0.6)
        _c.multiplyScalar(Math.pow(1 - t, 1.6) * ammoCfg.intensity * colorScale)
        const edge = [_c.r * 0.04, _c.g * 0.04, _c.b * 0.04]
        colors.set(edge, k * 3 * 3)
        colors.set([_c.r, _c.g, _c.b], (k * 3 + 1) * 3)
        colors.set(edge, (k * 3 + 2) * 3)
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      geo.setIndex(indices)
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }))
      mesh.frustumCulled = false
      mesh.renderOrder = FX_RENDER_ORDER
      swirlGroup.add(mesh)
      return mesh
    }

    for (let i = 0; i < ammoCfg.ribbonCount; i++) {
      const tint = colorA.clone().lerp(colorB, Math.random())
      ribbonData.push({
        core: makeStrip(1, null),
        haze: makeStrip(0.22, tint),
        offset: (i / ammoCfg.ribbonCount + Math.random() * 0.08) % 1,
        theta0: Math.random() * Math.PI * 2,
        radJitter: 0.7 + Math.random() * 0.6,
        alongAmp: R * (Math.random() * 1.5 - 0.55),
        lenJitter: 0.6 + Math.random() * 0.8,
        widthJitter: 0.6 + Math.random() * 0.9,
        wobPhase: Math.random() * Math.PI * 2,
        wobFreq: 5 + Math.random() * 5,
        phx: Math.random() * 10,
        phy: Math.random() * 10,
        phz: Math.random() * 10,
        turbSeed: Math.random(),
        u, v, dir,
      })
    }

    if (wispMeshTemplate && ammoCfg.meshWispMode === 'veil' && ammoCfg.meshWispCount > 0) {
      const baseScale = (ammoCfg.meshWispSize * gunSpan) / wispMeshTemplate.radius
      const alignQuat = new THREE.Quaternion().setFromUnitVectors(wispMeshTemplate.longAxis, dir)
      for (let i = 0; i < ammoCfg.meshWispCount; i++) {
        const mat = makeVeilMaterial(wispMeshTemplate.radius * 0.05 * (0.5 + ammoCfg.wispiness))
        const mesh = new THREE.Mesh(wispMeshTemplate.geometry, mat)
        mesh.frustumCulled = false
        mesh.renderOrder = FX_RENDER_ORDER
        mesh.scale.setScalar(baseScale)
        swirlGroup.add(mesh)
        veilData.push({
          mesh, alignQuat,
          baseScale: baseScale * (1 + i * 0.18),
          spinDir: i % 2 === 0 ? 1 : -1,
          spinRate: 0.8 + Math.random() * 0.6,
          phase: Math.random() * Math.PI * 2,
          dir,
        })
      }
    }

    if (wispMeshTemplate && ammoCfg.meshWispMode === 'spirits' && ammoCfg.meshWispCount > 0) {
      const baseScale = (ammoCfg.meshWispSize * gunSpan) / wispMeshTemplate.radius
      for (let i = 0; i < ammoCfg.meshWispCount; i++) {
        const tint = colorA.clone().lerp(colorB, 0.3 + Math.random() * 0.7).lerp(new THREE.Color(0xffffff), 0.3)
        const mat = new THREE.MeshBasicMaterial({
          color: tint.multiplyScalar(ammoCfg.meshWispGlow),
          transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        })
        const mesh = new THREE.Mesh(wispMeshTemplate.geometry, mat)
        mesh.frustumCulled = false
        mesh.renderOrder = FX_RENDER_ORDER
        mesh.scale.setScalar(baseScale)
        swirlGroup.add(mesh)
        meshWispData.push({
          mesh,
          baseScale: baseScale * (0.6 + Math.random() * 0.8),
          offset: (i / ammoCfg.meshWispCount + Math.random() * 0.1) % 1,
          theta0: Math.random() * Math.PI * 2,
          radJitter: 0.7 + Math.random() * 0.6,
          alongAmp: R * (Math.random() * 1.5 - 0.55),
          wobPhase: Math.random() * Math.PI * 2,
          wobFreq: 5 + Math.random() * 5,
          phx: Math.random() * 10, phy: Math.random() * 10, phz: Math.random() * 10,
          turbSeed: Math.random(),
          spinAxis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
          spinSpeed: (Math.random() - 0.5) * 4,
          baseQuat: new THREE.Quaternion().setFromEuler(
            new THREE.Euler(Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, Math.random() * Math.PI * 2)
          ),
          u, v, dir,
        })
      }
    }

    const sPos = new Float32Array(ammoCfg.sparkleCount * 3)
    const sCol = new Float32Array(ammoCfg.sparkleCount * 3)
    for (let i = 0; i < ammoCfg.sparkleCount; i++) {
      const base = new THREE.Vector3(
        (Math.random() * 2 - 1) * R * 1.2,
        (Math.random() * 2 - 1) * R * 1.2,
        (Math.random() * 2 - 1) * R * 1.2
      )
      sparkleData.push({
        base,
        phase: Math.random() * Math.PI * 2,
        tint: colorA.clone().lerp(colorB, Math.random()),
      })
      sPos.set([base.x, base.y, base.z], i * 3)
      sCol.set([1, 1, 1], i * 3)
    }
    const sGeo = new THREE.BufferGeometry()
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3))
    sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3))
    sparklePoints = new THREE.Points(sGeo, new THREE.PointsMaterial({
      map: starTexture, vertexColors: true,
      size: ammoCfg.ribbonWidth * gunSpan * 1.4,
      transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    }))
    sparklePoints.frustumCulled = false
    sparklePoints.renderOrder = FX_RENDER_ORDER
    swirlGroup.add(sparklePoints)
  }

  function startReload() {
    if (reloading || !ready || playCfg.holstered) return
    if (ammo === ammoCfg.magSize) return
    reloading = true
    reloadT = 0
    emptyDelay = 0
    buildSwirl()
    swirlGroup.visible = true
    updateHud()
  }

  function finishReload() {
    reloading = false
    ammo = ammoCfg.magSize
    if (swirlGroup) swirlGroup.visible = false
    updateHud()
    applyRestPose()
  }

  function updateReload(dt) {
    if (!reloading) {
      if (ammo === 0 && ready) {
        emptyDelay += dt
        if (emptyDelay > 0.4) startReload()
      }
      return
    }

    reloadT += dt
    const T = Math.max(ammoCfg.reloadTime, 0.1)
    const x = Math.min(reloadT / T, 1)

    // (no gun mesh motion during reload — the gun stays steady and only the
    // ribbon swirl plays)

    if (!swirlGroup) {
      if (reloadT >= T) finishReload()
      return
    }

    const envelope = Math.min(x * 6, 1) * (x > 0.92 ? (1 - x) / 0.08 : 1)
    const R = ammoCfg.swirlRadius * gunSpan
    const W = ammoCfg.ribbonWidth * gunSpan

    const _pt = new THREE.Vector3()
    const _prev = new THREE.Vector3()
    const _tan = new THREE.Vector3()
    const _side = new THREE.Vector3()
    const _wispSpin = new THREE.Quaternion()

    const noise = (a, b) =>
      Math.sin(a * 1.7 + b) +
      0.5 * Math.sin(a * 3.1 + b * 1.3 + 1.7) +
      0.25 * Math.sin(a * 6.3 + b * 0.7 + 4.2)

    const wisp = ammoCfg.wispiness
    const orbitEnd = Math.min(Math.max(ammoCfg.orbitFrac, 0.05), 0.95)

    const pathPoint = (s, p, out) => {
      const wob =
        1 +
        (0.05 + 0.13 * wisp) * Math.sin(p * s.wobFreq + s.wobPhase + reloadT * 2) +
        0.09 * wisp * Math.sin(p * 17 + s.wobPhase * 2 + reloadT * 7)
      let radial = 1
      let extraSpin = 0
      let alongMix
      if (p < orbitEnd) {
        const q = p / orbitEnd
        alongMix = 1 - 0.35 * q
      } else {
        const q = (p - orbitEnd) / (1 - orbitEnd)
        radial = Math.pow(1 - q, 1.7)
        extraSpin = Math.PI * 2 * 1.3 * q * q
        alongMix = 0.65 * (1 - q)
      }
      const r = R * s.radJitter * radial * wob
      const theta = s.theta0 + ammoCfg.swirlTurns * Math.PI * 2 * p + extraSpin
      const along =
        s.alongAmp * alongMix +
        R * 0.18 * wisp * Math.sin(p * 9 + reloadT * 5 + s.wobPhase) * (1 - p)
      out.set(
        s.u.x * r * Math.cos(theta) + s.v.x * r * Math.sin(theta) + s.dir.x * along,
        s.u.y * r * Math.cos(theta) + s.v.y * r * Math.sin(theta) + s.dir.y * along,
        s.u.z * r * Math.cos(theta) + s.v.z * r * Math.sin(theta) + s.dir.z * along
      )
      const ta = p * (5 + 3 * s.turbSeed) - reloadT * 2.6
      const amp = R * 0.13 * wisp * (0.35 + 0.65 * radial)
      const nx = noise(ta, s.phx)
      const ny = noise(ta * 1.13, s.phy)
      const nz = noise(ta * 0.87, s.phz)
      out.x += (nx * s.u.x + ny * s.v.x + nz * s.dir.x) * amp
      out.y += (nx * s.u.y + ny * s.v.y + nz * s.dir.y) * amp
      out.z += (nx * s.u.z + ny * s.v.z + nz * s.dir.z) * amp
      return out
    }

    for (const s of ribbonData) {
      const head = (x * ammoCfg.mistSpeed + s.offset) % 1
      const corePos = s.core.geometry.attributes.position
      const hazePos = s.haze.geometry.attributes.position
      const len = ammoCfg.ribbonLength * s.lenJitter

      for (let k = 0; k <= RIBBON_SEGS; k++) {
        const t = k / RIBBON_SEGS
        const rawP = head - t * len
        const p = Math.max(rawP, 0.0001)
        pathPoint(s, p, _pt)
        pathPoint(s, Math.max(p - 0.01, 0), _prev)
        _tan.subVectors(_pt, _prev)
        if (_tan.lengthSq() < 1e-10) _tan.copy(s.dir)
        _side.crossVectors(_tan, s.dir)
        if (_side.lengthSq() < 1e-10) _side.copy(s.u)
        _side.normalize()
        const ragged = Math.max(
          1 + 0.45 * wisp * Math.sin(t * 23 + reloadT * 9 + s.wobPhase * 3),
          0.15
        )
        const tailPinch = rawP <= 0 ? 0 : Math.min(rawP * 14, 1)
        const width =
          W * s.widthJitter *
          Math.pow(Math.sin(Math.PI * Math.min(t * 1.2, 1)), ammoCfg.tipSharpness) *
          tailPinch *
          (0.35 + 0.65 * Math.min(p * 8, 1)) *
          ragged
        const cw = width * 0.7
        const hw = width * 2.6
        corePos.setXYZ(k * 3, _pt.x + _side.x * cw, _pt.y + _side.y * cw, _pt.z + _side.z * cw)
        corePos.setXYZ(k * 3 + 1, _pt.x, _pt.y, _pt.z)
        corePos.setXYZ(k * 3 + 2, _pt.x - _side.x * cw, _pt.y - _side.y * cw, _pt.z - _side.z * cw)
        hazePos.setXYZ(k * 3, _pt.x + _side.x * hw, _pt.y + _side.y * hw, _pt.z + _side.z * hw)
        hazePos.setXYZ(k * 3 + 1, _pt.x, _pt.y, _pt.z)
        hazePos.setXYZ(k * 3 + 2, _pt.x - _side.x * hw, _pt.y - _side.y * hw, _pt.z - _side.z * hw)
      }
      corePos.needsUpdate = true
      hazePos.needsUpdate = true
      const cycleFade = Math.min(head * 4, 1) * (head > 0.86 ? (1 - head) / 0.14 : 1)
      s.core.material.opacity = envelope * cycleFade
      s.haze.material.opacity = envelope * cycleFade
    }

    for (const w of veilData) {
      let twist = 0
      let shrink = 1
      if (x > orbitEnd) {
        const q = (x - orbitEnd) / (1 - orbitEnd)
        shrink = Math.max(Math.pow(1 - q, 0.85), 0.03)
        twist = q * q * 7 * w.spinDir
      }
      const breathe = 1 + 0.05 * Math.sin(time * 2 + w.phase)
      w.mesh.scale.setScalar(w.baseScale * breathe * shrink)
      _wispSpin.setFromAxisAngle(w.dir, time * w.spinRate * ammoCfg.meshWispSpin * w.spinDir + twist)
      w.mesh.quaternion.copy(_wispSpin).multiply(w.alignQuat)
      w.mesh.material.uniforms.uTime.value = time
      w.mesh.material.uniforms.uGlow.value = ammoCfg.meshWispGlow
      w.mesh.material.uniforms.uOpacity.value = envelope
    }

    for (const w of meshWispData) {
      const head = (x * ammoCfg.mistSpeed + w.offset) % 1
      pathPoint(w, head, _pt)
      w.mesh.position.copy(_pt)
      const suckShrink =
        head < orbitEnd ? 1 : Math.pow(1 - (head - orbitEnd) / (1 - orbitEnd), 0.8)
      w.mesh.scale.setScalar(
        w.baseScale * (0.5 + 0.5 * Math.min(head * 3, 1)) * (0.2 + 0.8 * suckShrink)
      )
      _wispSpin.setFromAxisAngle(w.spinAxis, reloadT * w.spinSpeed * ammoCfg.meshWispSpin)
      w.mesh.quaternion.copy(_wispSpin).multiply(w.baseQuat)
      const cycleFade = Math.min(head * 4, 1) * (head > 0.86 ? (1 - head) / 0.14 : 1)
      w.mesh.material.opacity = envelope * cycleFade * 0.85
    }

    if (sparklePoints) {
      const sPos = sparklePoints.geometry.attributes.position
      const sCol = sparklePoints.geometry.attributes.color
      const shrinkAll = 1 - 0.65 * x
      for (let i = 0; i < sparkleData.length; i++) {
        const s = sparkleData[i]
        sPos.setXYZ(i, s.base.x * shrinkAll, s.base.y * shrinkAll, s.base.z * shrinkAll)
        const tw = 0.35 + 0.65 * Math.max(Math.sin(reloadT * 9 + s.phase), 0) ** 2
        sCol.setXYZ(i, s.tint.r * tw * 2, s.tint.g * tw * 2, s.tint.b * tw * 2)
      }
      sPos.needsUpdate = true
      sCol.needsUpdate = true
      sparklePoints.material.opacity = envelope
    }

    if (reloadT >= T) finishReload()
  }

  // ---------------------------------------------------------------- public API

  function fire() {
    if (!ready || reloading) return
    if (playCfg.holstered) return setHolstered(false) // shooting draws the gun
    if (holsterT > 0.1) return // still raising it
    if (ammo <= 0) return startReload()
    ammo--
    updateHud()
    triggerFireAnim()
    spawnBullet()
  }

  function update(dt) {
    time += dt
    glowUniforms.uTime.value = time
    if (!ready) return
    updateHolster(dt)
    updateMovementAnim(dt)
    updateIdle()
    updateBullets(dt)
    updateFireAnim(dt)
    updateReload(dt)
    updateParticles()
  }

  // GUI: viewmodel placement (everything else comes from the settings file)
  if (gui) {
    const f = gui.addFolder('Gun')
    const weaponSel = {
      get weapon() { return currentWeapon },
      set weapon(name) { switchWeapon(name) },
    }
    f.add(weaponSel, 'weapon', Object.keys(WEAPONS)).name('Weapon').listen()
    const place = () => { applyRigPlacement(); persistGunTune() }
    const orient = () => { refreshModelOrientation(); persistGunTune() }
    f.add(playCfg, 'offsetX', -1, 1, 0.005).name('Right / left').onChange(place).listen()
    f.add(playCfg, 'offsetY', -1, 1, 0.005).name('Up / down').onChange(place).listen()
    f.add(playCfg, 'dist', 0.05, 3, 0.01).name('Push forward').onChange(place).listen()
    f.add(playCfg, 'scale', 0.01, 2, 0.005).name('Scale').onChange(place).listen()
    f.add(settings, 'modelRotX', -180, 180, 1).name('Rotate X (pitch)').onChange(orient).listen()
    f.add(settings, 'modelRotY', -180, 180, 1).name('Rotate Y (turn)').onChange(orient).listen()
    f.add(settings, 'modelRotZ', -180, 180, 1).name('Rotate Z (roll)').onChange(orient).listen()

    // where the bullets come out — turn the marker on to see the spot
    const fm = f.addFolder('Muzzle (bullet origin)')
    const muzz = () => { placeMuzzle(); persistGunTune() }
    fm.add({ get v() { return muzzleMarker.visible }, set v(x) { muzzleMarker.visible = x } }, 'v')
      .name('Show muzzle marker')
    fm.add(bulletCfg, 'muzzleAuto').name('Auto (barrel tip)').listen().onChange(muzz)
    const manual = (axis) => () => { bulletCfg.muzzleAuto = false; muzz() }
    fm.add(bulletCfg, 'muzzleX', -3, 3, 0.005).name('Muzzle X').listen().onChange(manual('x'))
    fm.add(bulletCfg, 'muzzleY', -3, 3, 0.005).name('Muzzle Y').listen().onChange(manual('y'))
    fm.add(bulletCfg, 'muzzleZ', -3, 3, 0.005).name('Muzzle Z').listen().onChange(manual('z'))
    fm.close()

    const save = () => persistGunTune()
    const saveParticles = () => { buildParticles(); persistGunTune() }

    // glow + churning liquid in the glowing parts (full animator set)
    const fl = f.addFolder('Glow / Liquid')
    fl.add(glowUniforms.uGlowIntensity, 'value', 0, 8, 0.05).name('Glow intensity').onChange(save).listen()
    fl.add(glowUniforms.uPulseSpeed, 'value', 0, 8, 0.05).name('Pulse speed').onChange(save).listen()
    fl.add(glowUniforms.uPulseAmount, 'value', 0, 1, 0.01).name('Pulse amount').onChange(save).listen()
    fl.add(glowUniforms.uSatThreshold, 'value', 0, 0.9, 0.01).name('Color pick threshold').onChange(save).listen()
    fl.add(glowUniforms.uLiquidMix, 'value', 0, 1, 0.01).name('Liquid amount').onChange(save).listen()
    fl.add(glowUniforms.uFlowSpeed, 'value', 0, 8, 0.05).name('Liquid speed').onChange(save).listen()
    fl.add(glowUniforms.uFlowScale, 'value', 2, 80, 0.5).name('Liquid scale').onChange(save).listen()
    fl.add(glowUniforms.uDistort, 'value', 0, 0.1, 0.001).name('Liquid distortion').onChange(save).listen()
    fl.close()

    // post processing that only touches the gun's pixels
    const fg = f.addFolder('Gun post (color grade)')
    fg.add(glowUniforms.uGunContrast, 'value', 0, 2.5, 0.01).name('Contrast').onChange(save).listen()
    fg.add(glowUniforms.uGunSaturation, 'value', 0, 2.5, 0.01).name('Saturation').onChange(save).listen()
    fg.add(glowUniforms.uGunBrightness, 'value', 0, 2.5, 0.01).name('Brightness').onChange(save).listen()
    fg.close()

    // ambient particles hovering around the gun
    const fp = f.addFolder('Particles')
    fp.add(particleCfg, 'enabled').name('Enable').onChange(saveParticles).listen()
    fp.add(particleCfg, 'count', 0, 200, 1).name('Count').onChange(saveParticles).listen()
    fp.add(particleCfg, 'size', 0.001, 0.15, 0.001).name('Size').onChange(saveParticles).listen()
    fp.addColor(particleCfg, 'color').name('Color').onChange(saveParticles).listen()
    fp.add(particleCfg, 'opacity', 0, 1, 0.01).name('Opacity').onChange(saveParticles).listen()
    fp.add(particleCfg, 'surfaceDist', 0, 1, 0.01).name('Distance from gun').onChange(saveParticles).listen()
    fp.add(particleCfg, 'hoverAmount', 0, 2, 0.01).name('Hover amount').onChange(save).listen()
    fp.add(particleCfg, 'hoverSpeed', 0, 4, 0.05).name('Hover speed').onChange(save).listen()
    fp.add(particleCfg, 'additive').name('Glowy blend').onChange(saveParticles).listen()
    fp.close()

    // the bolts themselves
    const fb = f.addFolder('Bullets')
    fb.add(bulletCfg, 'speed', 1, 80, 0.5).name('Speed').onChange(save).listen()
    fb.add(bulletCfg, 'range', 5, 150, 1).name('Range').onChange(save).listen()
    fb.add(bulletCfg, 'size', 0.005, 0.2, 0.001).name('Size').onChange(save).listen()
    fb.add(bulletCfg, 'boltStretch', 1, 14, 0.1).name('Bolt stretch').onChange(save).listen()
    fb.addColor(bulletCfg, 'color').name('Color').onChange(save).listen()
    fb.add(bulletCfg, 'glow', 0, 8, 0.05).name('Glow').onChange(save).listen()
    fb.add(bulletCfg, 'trail').name('Trail').onChange(save).listen()
    fb.add(bulletCfg, 'trailLength', 0.05, 3, 0.05).name('Trail length').onChange(save).listen()
    fb.add(bulletCfg, 'trailOpacity', 0, 1, 0.01).name('Trail opacity').onChange(save).listen()
    fb.add(bulletCfg, 'flash').name('Muzzle flash').onChange(save).listen()
    fb.add(bulletCfg, 'flashSize', 0.02, 0.6, 0.01).name('Flash size').onChange(save).listen()
    fb.close()

    // kick when firing
    const fr = f.addFolder('Recoil')
    fr.add(recoilCfg, 'duration', 0.05, 1.5, 0.01).name('Duration').onChange(save).listen()
    fr.add(recoilCfg, 'kickBack', 0, 0.4, 0.005).name('Kick back').onChange(save).listen()
    fr.add(recoilCfg, 'kickUpDeg', 0, 30, 0.5).name('Kick up (deg)').onChange(save).listen()
    fr.add(recoilCfg, 'snap', 0, 1, 0.01).name('Snappiness').onChange(save).listen()
    fr.close()

    // breathing sway while standing still
    const fs = f.addFolder('Idle sway shape')
    fs.add(swayCfg, 'duration', 0.5, 8, 0.1).name('Cycle time').onChange(save).listen()
    fs.add(swayCfg, 'sideAmount', 0, 0.05, 0.001).name('Side drift').onChange(save).listen()
    fs.add(swayCfg, 'bobAmount', 0, 0.08, 0.001).name('Breathe bob').onChange(save).listen()
    fs.add(swayCfg, 'rollDeg', 0, 6, 0.05).name('Roll (deg)').onChange(save).listen()
    fs.close()

    // the ribbon magic that plays during reload
    const fre = f.addFolder('Reload magic')
    fre.add(ammoCfg, 'magSize', 1, 300, 1).name('Mag size').onChange(() => {
      ammo = Math.min(ammo, ammoCfg.magSize)
      updateHud()
      save()
    }).listen()
    fre.add(ammoCfg, 'reloadTime', 0.3, 6, 0.05).name('Reload time').onChange(save).listen()
    fre.add(ammoCfg, 'ribbonCount', 0, 16, 1).name('Ribbon count').onChange(save).listen()
    fre.addColor(ammoCfg, 'wispColorA').name('Wisp color A').onChange(save).listen()
    fre.addColor(ammoCfg, 'wispColorB').name('Wisp color B').onChange(save).listen()
    fre.add(ammoCfg, 'ribbonWidth', 0.01, 0.3, 0.005).name('Ribbon width').onChange(save).listen()
    fre.add(ammoCfg, 'ribbonLength', 0.1, 1, 0.01).name('Ribbon length').onChange(save).listen()
    fre.add(ammoCfg, 'tipSharpness', 0.5, 6, 0.1).name('Tip sharpness').onChange(save).listen()
    fre.add(ammoCfg, 'wispiness', 0, 1.5, 0.05).name('Wispiness').onChange(save).listen()
    fre.add(ammoCfg, 'swirlRadius', 0.1, 1, 0.01).name('Swirl radius').onChange(save).listen()
    fre.add(ammoCfg, 'swirlTurns', 0.5, 8, 0.1).name('Swirl turns').onChange(save).listen()
    fre.add(ammoCfg, 'orbitFrac', 0.05, 0.95, 0.01).name('Orbit portion').onChange(save).listen()
    fre.add(ammoCfg, 'mistSpeed', 0.2, 5, 0.05).name('Mist speed').onChange(save).listen()
    fre.add(ammoCfg, 'intensity', 0, 5, 0.05).name('Brightness').onChange(save).listen()
    fre.add(ammoCfg, 'sparkleCount', 0, 80, 1).name('Sparkles').onChange(save).listen()
    fre.add(ammoCfg, 'meshWispMode', ['none', 'veil', 'spirits']).name('Mesh wisps').onChange(save).listen()
    fre.add(ammoCfg, 'meshWispCount', 0, 6, 1).name('Wisp count').onChange(save).listen()
    fre.add(ammoCfg, 'meshWispSize', 0.1, 1.5, 0.05).name('Wisp size').onChange(save).listen()
    fre.add(ammoCfg, 'meshWispGlow', 0, 4, 0.05).name('Wisp glow').onChange(save).listen()
    fre.add(ammoCfg, 'meshWispSpin', 0, 3, 0.05).name('Wisp spin').onChange(save).listen()
    fre.close()

    f.add(playCfg, 'holstered').name('Put gun away (H)').listen().onChange(setHolstered)
    f.add(playCfg, 'hideOnSprint').name('Hide gun when running')
    f.add(playCfg, 'idleWhilePlaying').name('Idle sway')
    f.add(swayCfg, 'intensity', 0, 2, 0.05).name('Sway intensity').onChange(save).listen()
    f.add(playCfg, 'bobIntensity', 0, 2, 0.05).name('Walk bob')
    const printBtn = {
      copyValues: () => {
        const s = `weapon: ${currentWeapon}, offsetX: ${playCfg.offsetX}, offsetY: ${playCfg.offsetY}, dist: ${playCfg.dist}, scale: ${playCfg.scale}, ` +
          `modelRotX: ${settings.modelRotX}, modelRotY: ${settings.modelRotY}, modelRotZ: ${settings.modelRotZ}`
        console.log('GUN PLACEMENT →', s)
        navigator.clipboard?.writeText(s).catch(() => {})
      },
    }
    f.add(printBtn, 'copyValues').name('Copy placement values')
    f.add({
      reset: () => {
        localStorage.removeItem(GUN_TUNE_KEY)
        location.reload()
      },
    }, 'reset').name('Reset saved gun tune')
  }

  init()

  return {
    fire, reload: startReload, update, setMovementState, setHitTest,
    // for automated checks and quick tuning from the console
    tune: {
      setRotation(x, y, z) {
        settings.modelRotX = x
        settings.modelRotY = y
        settings.modelRotZ = z
        refreshModelOrientation()
      },
      get settings() { return { ...settings } },
      get weapon() { return currentWeapon },
      switchWeapon,
      save: persistGunTune,
      get fx() { return glowUniforms }, // live uniform access for console/tests
    },
  }
}
