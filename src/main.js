import * as THREE from 'three'
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { SplatMesh, SparkRenderer } from '@sparkjsdev/spark'
import { GUI } from 'lil-gui'
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh'
import { createGunSystem } from './gun.js'
import { createNpcSystem } from './npc.js'
import { createMistSystem } from './fog.js'
import { createDroneSystem } from './drone.js'
import { createQuestSystem } from './quest.js'
import { createPickupSystem } from './pickups.js'
import { createErrandSystem } from './errands.js'
import { createPropSystem } from './props.js'
import { createArcaneUI } from './ui.js'
import './style.css'

// Fast raycasts (BVH) — used by fog line-of-sight checks and NPC floor snaps
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree
THREE.Mesh.prototype.raycast = acceleratedRaycast

// Scene setup
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x000000) // Black background

const camera = new THREE.PerspectiveCamera(
  75, // FOV - standard FPS camera FOV (matches example)
  window.innerWidth / window.innerHeight,
  0.1,
  5000 // far plane extended so splat sky / distant geometry isn't clipped
)

const renderer = new THREE.WebGLRenderer({
  antialias: false, // Off for FPS; splats don't benefit (Spark perf guide)
  powerPreference: 'high-performance'
})
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)) // Cap for FPS on retina
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.VSMShadowMap
document.getElementById('canvas-container').appendChild(renderer.domElement)

// Spark renderer for splats (focal distance & aperture angle; Spark auto-adds one if missing, we add explicitly so we can control it)
const spark = new SparkRenderer({ renderer })
spark.focalDistance = 1 // match Ln(Focal distance) = 0
scene.add(spark)

// Post-processing (vignette, saturation, contrast, brightness, chromatic aberration, film grain)
const postProcessingParams = {
  enabled: true,
  vignetteIntensity: 0.4,
  vignetteSmoothness: 0.65,
  saturation: 1.41,
  contrast: 1.06,
  brightness: 1.30,
  chromaticAberration: 0.3,
  filmGrain: 0.05,
  exposure: 1.2,
  toneMapping: false, // Reinhard (compress highlights)
  sharpStrength: 0.25,
  bloomEnabled: true,
  bloomStrength: 0.6,
  bloomRadius: 0.4,
  bloomThreshold: 0.8
}

const PostProcessShader = {
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    vignetteIntensity: { value: 0.21 },
    vignetteSmoothness: { value: 0.65 },
    saturation: { value: 1.00 },
    contrast: { value: 1.00 },
    brightness: { value: 1.00 },
    chromaticAberration: { value: 0.20 },
    filmGrain: { value: 0.05 },
    time: { value: 0 },
    exposure: { value: 1.0 },
    toneMapping: { value: 1.0 },
    sharpStrength: { value: 0.25 },
    // Bufo's tincture: 0..1 envelope + its own continuous clock (the grain
    // `time` wraps every 10s, which would make the warp jump)
    trip: { value: 0 },
    tripTime: { value: 0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 resolution;
    uniform float vignetteIntensity;
    uniform float vignetteSmoothness;
    uniform float saturation;
    uniform float contrast;
    uniform float brightness;
    uniform float chromaticAberration;
    uniform float filmGrain;
    uniform float time;
    uniform float exposure;
    uniform float toneMapping;
    uniform float sharpStrength;
    uniform float trip;
    uniform float tripTime;
    varying vec2 vUv;

    float random(vec2 st) {
      return fract(sin(dot(st.xy, vec2(12.9898, 78.233))) * 43758.5453123);
    }

    void main() {
      vec2 uv = vUv;

      // Tincture trip: the whole screen rolls, breathes, and runs liquid
      if (trip > 0.001) {
        vec2 d = uv - 0.5;
        // slow drunken roll around the screen center
        float ang = sin(tripTime * 1.7) * 0.07 * trip;
        float cs = cos(ang);
        float sn = sin(ang);
        d = vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs);
        // breathing zoom, in and out like a heartbeat
        float zoom = 1.0 - 0.09 * trip * (0.5 + 0.5 * sin(tripTime * 2.6));
        uv = 0.5 + d * zoom;
        // two layers of liquid warp at different frequencies
        uv += vec2(
          sin(uv.y * 12.0 + tripTime * 3.1) + 0.6 * sin(uv.y * 27.0 - tripTime * 2.3),
          cos(uv.x * 10.0 + tripTime * 2.7) + 0.6 * cos(uv.x * 21.0 + tripTime * 3.9)
        ) * 0.009 * trip;
      }

      vec2 dir = uv - 0.5;
      float dist = length(dir);
      vec2 dirNorm = (dist > 0.001) ? dir / dist : vec2(0.0);

      // Chromatic aberration: offset R/B in radial direction (scale so it's visible)
      // (the trip cranks it way past the GUI range)
      float caOffset = (chromaticAberration + trip * 5.0) * 0.035 * dist;
      float r = texture2D(tDiffuse, uv + dirNorm * caOffset).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - dirNorm * caOffset).b;
      vec3 color = vec3(r, g, b);

      // Brightness
      color *= brightness;

      // Contrast
      color = (color - 0.5) * contrast + 0.5;

      // Saturation
      float lum = dot(color, vec3(0.299, 0.587, 0.114));
      color = mix(vec3(lum), color, saturation);

      // Tincture trip: ghost double-vision, drifting rainbow tint, oversaturation
      if (trip > 0.001) {
        vec2 ghostOff = vec2(sin(tripTime * 1.3), cos(tripTime * 1.1)) * 0.014 * trip;
        vec3 ghost = texture2D(tDiffuse, uv + ghostOff).rgb * brightness;
        color = mix(color, ghost, 0.35 * trip);
        float lumT = dot(color, vec3(0.299, 0.587, 0.114));
        vec3 rainbow = 0.5 + 0.5 * cos(tripTime * 1.5 + lumT * 6.2831 + vec3(0.0, 2.094, 4.188));
        color = mix(color, color * (0.55 + rainbow), 0.4 * trip);
        color = mix(vec3(lumT), color, 1.0 + 0.6 * trip);
      }

      // Sharpening (unsharp mask: color + (color - blur) * strength; blur uses same pipeline)
      vec2 pixelSize = 1.0 / resolution;
      vec3 c1 = texture2D(tDiffuse, uv + vec2(pixelSize.x, 0.0)).rgb;
      vec3 c2 = texture2D(tDiffuse, uv - vec2(pixelSize.x, 0.0)).rgb;
      vec3 c3 = texture2D(tDiffuse, uv + vec2(0.0, pixelSize.y)).rgb;
      vec3 c4 = texture2D(tDiffuse, uv - vec2(0.0, pixelSize.y)).rgb;
      c1 = (c1 * brightness - 0.5) * contrast + 0.5;
      c2 = (c2 * brightness - 0.5) * contrast + 0.5;
      c3 = (c3 * brightness - 0.5) * contrast + 0.5;
      c4 = (c4 * brightness - 0.5) * contrast + 0.5;
      float lum1 = dot(c1, vec3(0.299, 0.587, 0.114));
      float lum2 = dot(c2, vec3(0.299, 0.587, 0.114));
      float lum3 = dot(c3, vec3(0.299, 0.587, 0.114));
      float lum4 = dot(c4, vec3(0.299, 0.587, 0.114));
      c1 = mix(vec3(lum1), c1, saturation);
      c2 = mix(vec3(lum2), c2, saturation);
      c3 = mix(vec3(lum3), c3, saturation);
      c4 = mix(vec3(lum4), c4, saturation);
      vec3 blur = (color + c1 + c2 + c3 + c4) * 0.2;
      color = color + (color - blur) * sharpStrength;

      // Vignette (darken edges)
      float vignette = 1.0 - vignetteIntensity * smoothstep(1.0 - vignetteSmoothness, 1.0, dist * 2.0);
      color *= vignette;

      // Film grain
      float grain = (random(uv + time) - 0.5) * filmGrain;
      color += grain;

      // Exposure
      color *= exposure;

      // Tone mapping (Reinhard: compress highlights)
      if (toneMapping > 0.5) {
        color = color / (color + 1.0);
      }

      gl_FragColor = vec4(color, 1.0);
    }
  `
}

const composer = new EffectComposer(renderer)
composer.addPass(new RenderPass(scene, camera))
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  postProcessingParams.bloomStrength,
  postProcessingParams.bloomRadius,
  postProcessingParams.bloomThreshold
)
bloomPass.enabled = postProcessingParams.bloomEnabled
composer.addPass(bloomPass)
const postProcessPass = new ShaderPass(PostProcessShader)
composer.addPass(postProcessPass)
// Sync initial uniforms from params
postProcessPass.uniforms.resolution.value.set(window.innerWidth, window.innerHeight)
postProcessPass.uniforms.vignetteIntensity.value = postProcessingParams.vignetteIntensity
postProcessPass.uniforms.vignetteSmoothness.value = postProcessingParams.vignetteSmoothness
postProcessPass.uniforms.saturation.value = postProcessingParams.saturation
postProcessPass.uniforms.contrast.value = postProcessingParams.contrast
postProcessPass.uniforms.brightness.value = postProcessingParams.brightness
postProcessPass.uniforms.chromaticAberration.value = postProcessingParams.chromaticAberration
postProcessPass.uniforms.filmGrain.value = postProcessingParams.filmGrain
postProcessPass.uniforms.exposure.value = postProcessingParams.exposure
postProcessPass.uniforms.toneMapping.value = postProcessingParams.toneMapping ? 1 : 0
postProcessPass.uniforms.sharpStrength.value = postProcessingParams.sharpStrength

// Set initial camera position
camera.position.set(0, 2, 0)

// Separate scene for the gun viewmodel: rendered in its own pass after
// post-processing, so world effects (vignette, tone mapping, CA...) never
// touch the gun, and the splat pipeline is never rendered twice.
// The camera lives here; it can still render the main scene just fine.
const gunScene = new THREE.Scene()
gunScene.add(camera)
gunScene.add(new THREE.AmbientLight(0xffffff, 0.6))
const gunKeyLight = new THREE.DirectionalLight(0xffffff, 0.9)
gunKeyLight.position.set(2, 4, 3)
gunScene.add(gunKeyLight)

// Add lighting
const ambientLight = new THREE.AmbientLight(0xffffff, 0.5)
scene.add(ambientLight)

const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8)
directionalLight.position.set(1.5, 25, 1.5) // nearly overhead so shadows pool underneath
directionalLight.target.position.set(0, 0, 0)
scene.add(directionalLight.target)
scene.add(directionalLight)
directionalLight.castShadow = true
directionalLight.shadow.mapSize.set(2048, 2048)
directionalLight.shadow.camera.near = 0.5
directionalLight.shadow.camera.far = 80
directionalLight.shadow.camera.left = -35
directionalLight.shadow.camera.right = 35
directionalLight.shadow.camera.top = 35
directionalLight.shadow.camera.bottom = -35
directionalLight.shadow.bias = -0.0001

// Ground plane: kept for reference/GUI, but shadows are caught by per-NPC
// discs at their feet (see npc.js), so this one stays invisible
const groundGeometry = new THREE.PlaneGeometry(120, 120)
const groundMaterial = new THREE.ShadowMaterial({ opacity: 0 })
groundMaterial.side = THREE.DoubleSide
groundMaterial.depthWrite = false // don't block splat or other transparent objects
const ground = new THREE.Mesh(groundGeometry, groundMaterial)
ground.rotation.x = -Math.PI / 2
ground.position.y = -0.27
ground.receiveShadow = false
ground.renderOrder = -1
scene.add(ground)

// Character controller parameters (can be adjusted via GUI)
// Defaults based on React Three Fiber FPS example
const normalFov = 90
const sprintFov = 100
// Jump arc: timeToJumpApex = how long to reach peak (longer = floatier, shorter = snappier).
// Also affects feel: maxJumpHeight, minJumpHeight; in GUI: Jump Force, Snap Distance, Air Accel Time.
const timeToJumpApex = 0.9
const maxJumpHeight = 0.5
const minJumpHeight = 0.18
const jumpGravity = -(2 * maxJumpHeight) / Math.pow(timeToJumpApex, 2)
const maxJumpVelocity = Math.abs(jumpGravity) * timeToJumpApex
const minJumpVelocity = Math.sqrt(2 * Math.abs(jumpGravity) * minJumpHeight)

let characterParams = {
  walkSpeed: 0.1,
  runSpeed: 0.2,
  eyeHeight: 0.75, // camera height above character body center (eye ≈ 1.7m above feet)

  jumpForce: 0.2, // Scale factor for jump height (GUI: Jump Force)
  autostepMaxHeight: 0.6, // climbs curbs, thresholds, stairs, rubble
  autostepMinWidth: 0.05,
  maxSlopeClimbAngle: 75,
  minSlopeSlideAngle: 30,
  snapToGroundDistance: 0.3, // stays planted walking over bumpy trimesh ground
  characterOffset: 0.1,
  accelerationTimeAirborne: 0.18, // Lower = more air control (tighter feel)
  accelerationTimeGrounded: 0.025,
  velocityXZSmoothing: 0.1,
  velocityXZMin: 0.0001,
  cameraSensitivityX: 0.04,
  cameraSensitivityY: 0.03,
  // Velocity tracking (initialized)
  horizontalVelocity: { x: 0, z: 0 },
  jumpVelocity: 0,
  holdingJump: false,
  jumping: false
}

// Character controller setup
function createCharacterController() {
  if (!world || !RAPIER) return
  
  // Create character controller with offset
  characterController = world.createCharacterController(characterParams.characterOffset)
  characterController.enableAutostep(characterParams.autostepMaxHeight, characterParams.autostepMinWidth, true)
  characterController.setSlideEnabled(true)
  characterController.enableSnapToGround(characterParams.snapToGroundDistance)
  characterController.setApplyImpulsesToDynamicBodies(true)
  characterController.setMaxSlopeClimbAngle(characterParams.maxSlopeClimbAngle * Math.PI / 180)
  characterController.setMinSlopeSlideAngle(characterParams.minSlopeSlideAngle * Math.PI / 180)
  
  // Create kinematic rigid body for character
  const characterBodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(0, 2, 0) // Start above ground
  
  characterRigidBody = world.createRigidBody(characterBodyDesc)
  
  // Human-sized capsule: capsule(halfCylinderHeight, radius) — total height
  // = 2*0.55 + 2*0.35 = 1.8m, 0.7m wide. (The old 1.125/0.5 was secretly a
  // 3.25m-tall, 1m-wide giant that couldn't fit through doorways.)
  const characterColliderDesc = RAPIER.ColliderDesc.capsule(0.55, 0.35)
  characterCollider = world.createCollider(characterColliderDesc, characterRigidBody)
  
  // Create visual representation (capsule mesh - using cylinder + 2 spheres)
  const capsuleGroup = new THREE.Group()
  
  // Cylinder body (height 2.25 total: cylinder 1.25 + 2× radius 0.5)
  const cylinderGeometry = new THREE.CylinderGeometry(0.5, 0.5, 1.25, 16)
  const capsuleMaterial = new THREE.MeshStandardMaterial({ 
    color: 0x00ff00,
    metalness: 0.3,
    roughness: 0.7
  })
  const cylinder = new THREE.Mesh(cylinderGeometry, capsuleMaterial)
  cylinder.rotation.x = Math.PI / 2
  cylinder.position.y = 0.625
  capsuleGroup.add(cylinder)
  
  // Top sphere
  const topSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.5, 16, 16),
    capsuleMaterial
  )
  topSphere.position.y = 1.25
  capsuleGroup.add(topSphere)
  
  // Bottom sphere
  const bottomSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.5, 16, 16),
    capsuleMaterial
  )
  bottomSphere.position.y = 0
  capsuleGroup.add(bottomSphere)
  
  characterMesh = capsuleGroup
  characterMesh.position.set(0, 2, 0)
  characterMesh.visible = false // Hide the green capsule mesh
  scene.add(characterMesh)
  
  console.log('Character controller created')
}

// Gamepad API support (https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API)
const GAMEPAD_DEADZONE = 0.2
const controlsParams = { gamepadEnabled: true, invertLeftStickY: false, invertRightStickY: false, gamepadLookSensitivity: 3.5 }

let preferredGamepadIndex = null
let gamepadActiveLogged = false
function getGamepadState() {
  if (!controlsParams.gamepadEnabled || !navigator.getGamepads) return null
  const gamepads = navigator.getGamepads()
  let gp = null
  if (preferredGamepadIndex != null) {
    const g = gamepads[preferredGamepadIndex]
    if (g && g.connected) gp = g
  }
  if (!gp) {
    for (let i = 0; i < gamepads.length; i++) {
      const g = gamepads[i]
      if (g && g.connected) { gp = g; preferredGamepadIndex = i; break }
    }
  }
  if (!gp) return null
  const ax = (i) => {
    const v = gp.axes[i]
    return v === undefined ? 0 : (Math.abs(v) < GAMEPAD_DEADZONE ? 0 : v)
  }
  const btn = (i) => {
    const b = gp.buttons[i]
    if (!b) return 0
    return typeof b.value === 'number' ? b.value : b.pressed ? 1 : 0
  }
  // Left stick: axes 0 = X, 1 = Y. Many pads have Y negative = up; invertLeftStickY flips for pads where Y positive = up.
  const stickX = ax(0)
  const stickYRaw = ax(1)
  const stickY = controlsParams.invertLeftStickY ? stickYRaw : -stickYRaw
  if (!gamepadActiveLogged) {
    gamepadActiveLogged = true
    console.log('Gamepad input active – move: left stick, look: right stick, jump: A, sprint: L1/L2, shoot: R1/R2')
  }
  // Right stick: axes 2 = X (look), 3 = Y (look). Positive Y = look down on most pads.
  const lookX = ax(2)
  const lookYRaw = ax(3)
  const lookY = controlsParams.invertRightStickY ? -lookYRaw : lookYRaw
  return {
    moveX: stickX,
    moveY: stickY,
    lookX,
    lookY,
    jump: btn(0) >= 0.5,   // A (South)
    sprint: btn(4) >= 0.5 || btn(6) >= 0.5, // L1 (bumper) or L2 (trigger)
    shoot: btn(5) >= 0.5 || btn(7) >= 0.5 // R1 or R2
  }
}

function effectiveInput() {
  const g = getGamepadState()
  return {
    w: keys.w || (g && g.moveY > 0),
    a: keys.a || (g && g.moveX < 0),
    s: keys.s || (g && g.moveY < 0),
    d: keys.d || (g && g.moveX > 0),
    space: keys.space || (g && g.jump),
    shift: keys.shift || (g && g.sprint),
    shoot: g ? g.shoot : false
  }
}

window.addEventListener('gamepadconnected', (e) => {
  preferredGamepadIndex = e.gamepad.index
  console.log('Gamepad connected:', e.gamepad.id, 'index', e.gamepad.index)
})
window.addEventListener('gamepaddisconnected', (e) => {
  if (preferredGamepadIndex === e.gamepad.index) preferredGamepadIndex = null
  gamepadActiveLogged = false
  console.log('Gamepad disconnected:', e.gamepad.id)
})

// Keyboard input handling
window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase()
  if (key === 'w') keys.w = true
  if (key === 'a') keys.a = true
  if (key === 's') keys.s = true
  if (key === 'd') keys.d = true
  if (key === ' ') keys.space = true
  if (key === 'shift') keys.shift = true
})

window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase()
  if (key === 'w') keys.w = false
  if (key === 'a') keys.a = false
  if (key === 's') keys.s = false
  if (key === 'd') keys.d = false
  if (key === ' ') keys.space = false
  if (key === 'shift') keys.shift = false
})

// Initialize Rapier physics world
let world = null
let physicsObjects = []
let RAPIER = null

// Character controller
let characterController = null
let characterRigidBody = null
let characterCollider = null
let characterMesh = null
const keys = {
  w: false,
  a: false,
  s: false,
  d: false,
  space: false,
  shift: false
}

// Rapier Debug Renderer - uses world.debugRender() for accurate collider visualization
// Reuses buffer attributes to avoid per-frame allocations (major FPS win)
class RapierDebugRenderer {
  mesh
  world
  enabled = false // Off by default for better FPS; toggle in GUI

  constructor(scene, world) {
    this.world = world
    this.mesh = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({
        color: 0xffffff,
        vertexColors: true,
        transparent: true,
        opacity: 0.8
      })
    )
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1000
    scene.add(this.mesh)
  }

  update() {
    if (!this.enabled || !this.world) {
      this.mesh.visible = false
      return
    }
    const { vertices, colors } = this.world.debugRender()
    const posAttr = this.mesh.geometry.attributes.position
    const colorAttr = this.mesh.geometry.attributes.color
    const vertexCount = vertices.length / 3
    // Reuse existing buffers when size matches to avoid GC and GPU upload churn
    if (posAttr && posAttr.array.length === vertices.length) {
      posAttr.array.set(vertices)
      colorAttr.array.set(colors)
    } else {
      this.mesh.geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3))
      this.mesh.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4))
    }
    this.mesh.geometry.setDrawRange(0, vertexCount)
    this.mesh.geometry.attributes.position.needsUpdate = true
    this.mesh.geometry.attributes.color.needsUpdate = true
    this.mesh.visible = true
  }
}

let rapierDebugRenderer = null

// Initialize Rapier using compat version (works better with Vite)
import('@dimforge/rapier3d-compat').then(async (RAPIERModule) => {
  RAPIER = RAPIERModule
  
  // Initialize Rapier (required for compat version)
  await RAPIER.init()
  console.log('Rapier initialized')
  
  // World gravity: -0.1 for floaty orbs (character is kinematic so unaffected)
  const gravity = new RAPIER.Vector3(0.0, -.5, 0.0)
  world = new RAPIER.World(gravity)
  
  console.log('Rapier physics world created', {
    gravity: { x: world.gravity.x, y: world.gravity.y, z: world.gravity.z }
  })
  
  // Create Rapier debug renderer
  rapierDebugRenderer = new RapierDebugRenderer(scene, world)
  console.log('Rapier debug renderer created')
  
  // Create character controller
  createCharacterController()
}).catch(error => {
  console.error('Failed to initialize Rapier:', error)
})

// First-person camera controls using PointerLockControls
const pointerLockControls = new PointerLockControls(camera, renderer.domElement)

// Placement gizmo: drag arrows on a character/prop while its GUI tab is open.
// One shared TransformControls — whichever tab was opened last owns it.
// (Press Esc to free the mouse, then drag the arrows.)
const placementControls = new TransformControls(camera, renderer.domElement)
placementControls.setSize(0.85)
scene.add(placementControls.getHelper())
let placementOnDrop = null
let placementDragAxis = null
let placementLastDragEnd = 0
placementControls.addEventListener('dragging-changed', (e) => {
  if (e.value) {
    placementDragAxis = placementControls.axis
  } else {
    placementLastDragEnd = performance.now()
    if (placementOnDrop) placementOnDrop(placementDragAxis)
  }
})
const placementGizmo = {
  attach(object, onDrop = null) {
    placementOnDrop = onDrop
    placementControls.attach(object)
  },
  detach(object = null) {
    // only detach if the closing tab still owns the gizmo
    if (object && placementControls.object !== object) return
    placementOnDrop = null
    placementControls.detach()
  },
  get busy() {
    // the click event lands AFTER mouseup ends the drag, so a short grace
    // window keeps that click from re-locking the pointer mid-editing
    return placementControls.dragging || placementControls.axis !== null ||
      performance.now() - placementLastDragEnd < 400
  },
}

// Ball shooter: shared geometry, random teal hues per ball
const shotBallGeometry = new THREE.SphereGeometry(0.32, 12, 12) // radius 0.32 = diameter 0.64
// Random teal hue: yellow-teal (140–160°), green-teal (160–180°), cyan-teal (180–200°)
function randomTealHex() {
  const hue = (140 + Math.random() * 60) / 360 // 140–200° in 0–1
  const saturation = 0.75 + Math.random() * 0.25
  const lightness = 0.5 + Math.random() * 0.15
  const c = new THREE.Color().setHSL(hue, saturation, lightness)
  return c.getHex()
}
const SHOT_BALL_SPEED = 15
const MAX_SHOT_BALLS = 150
const SHOT_INTERVAL_MS = 120
const shotBalls = [] // { mesh, rigidBody } for cleanup
let shooting = false
let lastShotTime = 0
const shootSpawnOffset = { y: -1 } // GUI: where balls spawn (Y up/down from eye)

function shootBall() {
  if (!world || !RAPIER) return
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize()
  const spawn = camera.position.clone().add(forward.clone().multiplyScalar(1.2))
  spawn.y += shootSpawnOffset.y
  const color = randomTealHex()
  const material = new THREE.MeshStandardMaterial({
    color,
    metalness: 0.3,
    roughness: 0.7,
    emissive: color,
    emissiveIntensity: 1.1 // strong glow so bloom really pops (blue/green especially)
  })
  const mesh = new THREE.Mesh(shotBallGeometry, material)
  mesh.position.copy(spawn)
  mesh.castShadow = true
  mesh.receiveShadow = true
  scene.add(mesh)
  const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(spawn.x, spawn.y, spawn.z)
    .setCanSleep(false)
  const rigidBody = world.createRigidBody(bodyDesc)
  const colliderDesc = RAPIER.ColliderDesc.ball(0.32).setDensity(1.0)
  world.createCollider(colliderDesc, rigidBody)
  rigidBody.setLinvel(new RAPIER.Vector3(forward.x * SHOT_BALL_SPEED, forward.y * SHOT_BALL_SPEED, forward.z * SHOT_BALL_SPEED), true)
  physicsObjects.push({ mesh, rigidBody })
  shotBalls.push({ mesh, rigidBody })
  while (shotBalls.length > MAX_SHOT_BALLS) {
    const old = shotBalls.shift()
    scene.remove(old.mesh)
    old.mesh.material.dispose()
    const idx = physicsObjects.findIndex(o => o.rigidBody === old.rigidBody)
    if (idx !== -1) physicsObjects.splice(idx, 1)
    world.removeRigidBody(old.rigidBody, true)
  }
}

// Click: when not locked, request pointer lock (firing is handled on mousedown).
// Only for clicks on the game canvas itself — clicking GUI panels must NOT
// steal the mouse back, or the placement gizmo can never be dragged
document.addEventListener('click', (e) => {
  if (e.target !== renderer.domElement) return
  if (placementGizmo.busy) return // clicking/dragging the placement arrows
  if (document.pointerLockElement !== renderer.domElement && characterRigidBody) {
    pointerLockControls.lock()
  }
})

// R: reload the gun, F: fire
window.addEventListener('keydown', (event) => {
  if (document.pointerLockElement !== renderer.domElement) return
  const key = event.key.toLowerCase()
  if (key === 'r') gun.reload()
  if (key === 'f' && !event.repeat) gun.fire()
})

// Hold to shoot: mousedown (when locked) = fire now + continuous fire, mouseup = stop
document.addEventListener('mousedown', () => {
  if (document.pointerLockElement === renderer.domElement) {
    gun.fire()
    lastShotTime = performance.now()
    shooting = true
  }
})
document.addEventListener('mouseup', () => {
  shooting = false
})

// Handle pointer lock changes
document.addEventListener('pointerlockchange', () => {
  const isLocked = document.pointerLockElement === renderer.domElement
  // The gizmo only responds to a free cursor — while playing, the centered
  // (hidden) mouse must never hover-grab an arrow
  placementControls.enabled = !isLocked
  if (isLocked) {
    console.log('Pointer locked - First person mode enabled')
  } else {
    console.log('Pointer unlocked')
  }
})

// Load the scene splat (industrial alleyway with intricate piping — big city)
// .rad = Spark 2 streaming LoD format: shows a coarse version instantly and
// pages detail in/out around the player, so the huge scene stays smooth
// Scale 1: the collider GLB is in the splat's native (metric) units
const village = new SplatMesh({ url: '/city.rad', paged: true })
village.scale.set(1, 1, 1)
village.rotation.y = 0 // Set Y rotation to 0
village.position.set(0, 0, 0)
scene.add(village)

// Load the collider-v2.glb model (Draco-compressed; DRACOLoader is set on loader)
let colliderModel = null
let colliderRigidBody = null
let colliderCollider = null

// Function to create collider from the loaded model
function createColliderFromModel() {
  if (!colliderModel || !world || !RAPIER) {
    console.warn('Cannot create collider: model, world, or RAPIER not ready')
    return
  }
  
  // Remove existing collider if it exists
  if (colliderCollider && colliderRigidBody) {
    world.removeCollider(colliderCollider, true)
    world.removeRigidBody(colliderRigidBody, true)
    colliderCollider = null
    colliderRigidBody = null
  }
  
  // Update matrices so each mesh's full world transform (including transforms
  // baked inside the GLB by the collider-builder tool) is current
  colliderModel.updateMatrixWorld(true)
  
  // Bake every mesh into ONE world-space trimesh so nothing in the file's
  // node hierarchy is lost (the old code ignored baked node transforms)
  const allVertices = []
  const allIndices = []
  let vertexOffset = 0
  const _v = new THREE.Vector3()
  
  colliderModel.traverse((child) => {
    if (child.isMesh) {
      const posAttr = child.geometry.attributes.position
      const index = child.geometry.index
      if (!posAttr || !index) return
      for (let i = 0; i < posAttr.count; i++) {
        _v.fromBufferAttribute(posAttr, i).applyMatrix4(child.matrixWorld)
        allVertices.push(_v.x, _v.y, _v.z)
      }
      for (let i = 0; i < index.count; i++) {
        allIndices.push(index.getX(i) + vertexOffset)
      }
      vertexOffset += posAttr.count
    }
  })
  
  if (allIndices.length > 0) {
    const verticesArray = new Float32Array(allVertices)
    const indicesArray = new Uint32Array(allIndices)
    
    // Vertices are already in world space, so the rigid body sits at identity
    colliderRigidBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    const colliderDesc = RAPIER.ColliderDesc.trimesh(verticesArray, indicesArray)
    colliderCollider = world.createCollider(colliderDesc, colliderRigidBody)
    
    // Report the walkable floor height so spawn issues are easy to diagnose
    let minY = Infinity, maxY = -Infinity
    for (let i = 1; i < allVertices.length; i += 3) {
      if (allVertices[i] < minY) minY = allVertices[i]
      if (allVertices[i] > maxY) maxY = allVertices[i]
    }
    console.log('Static mesh collider created', {
      verticesCount: verticesArray.length / 3,
      indicesCount: indicesArray.length / 3,
      worldYRange: [minY.toFixed(2), maxY.toFixed(2)]
    })
    
    // If the player already sank below the floor during loading, rescue them
    if (characterRigidBody) {
      const t = characterRigidBody.translation()
      if (t.y < 0.5) {
        characterRigidBody.setTranslation(new RAPIER.Vector3(0, 2, 0), true)
        characterRigidBody.setNextKinematicTranslation(new RAPIER.Vector3(0, 2, 0))
        console.log('Player was below the floor — respawned at start')
      }
    }
  } else {
    console.warn('No indexed mesh found in collider model')
  }
}

const loader = new GLTFLoader()
// Set up DRACO loader for compressed models
const dracoLoader = new DRACOLoader()
dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')
loader.setDRACOLoader(dracoLoader)

loader.load(
  '/models/citycollider.glb',
  async (gltf) => {
    const model = gltf.scene
    // Match splat's transform (scale 1 — collider is in splat units)
    model.scale.set(1, 1, 1)
    model.rotation.y = 0
    model.position.set(0, 0, 0)
    model.visible = false // Hidden by default for FPS; toggle in GUI

    // Build BVH acceleration BEFORE publishing the model — other systems
    // (drones, NPCs, fog) start raycasting via getColliderModel() the moment
    // it's non-null, and firstHitOnly raycasts throw without a bounds tree
    model.traverse((o) => {
      if (o.isMesh && o.geometry && !o.geometry.boundsTree) o.geometry.computeBoundsTree()
      // Raycasts must hit walls from BOTH sides — the fog occlusion check
      // shoots rays that often approach faces from behind, and one-sided
      // materials make those rays pass straight through
      if (o.isMesh && o.material) o.material.side = THREE.DoubleSide
    })

    colliderModel = model
    scene.add(colliderModel)

    // Depth-only occluder: an invisible copy of the collider that writes
    // ONLY to the depth buffer, so fog sprites are clipped by walls exactly
    // like real geometry. Ordering is the whole trick — Spark's splats are
    // transparent-pass at renderOrder 0, so drawing this at renderOrder 5
    // (after them, before the mist at 8) means the splats never depth-test
    // against it (no dark silhouettes), but the fog does.
    const occluderMat = new THREE.MeshBasicMaterial({
      colorWrite: false,     // draws nothing visible
      depthWrite: true,
      transparent: true,     // forces it into the transparent pass, after splats
      side: THREE.DoubleSide,
    })
    const occluder = model.clone()
    occluder.traverse((o) => {
      if (o.isMesh) {
        o.material = occluderMat
        o.renderOrder = 5
      }
    })
    occluder.visible = true
    scene.add(occluder)

    console.log('Collider model loaded successfully')
    
    // Wait for physics to be ready, then create collider
    const waitForPhysics = async () => {
      while (!world || !RAPIER) {
        await new Promise(resolve => setTimeout(resolve, 100))
      }
    }
    await waitForPhysics()
    
    // Create collider after model is positioned and scaled
    createColliderFromModel()
    
    // Update GUI controls after model loads
    updateColliderGUI()
  },
  (progress) => {
    console.log('Loading collider progress:', (progress.loaded / progress.total * 100) + '%')
  },
  (error) => {
    console.error('Error loading collider model:', error)
  }
)

// Create GUI for controls
const gui = new GUI({ title: 'Controls' })
gui.domElement.style.position = 'absolute'
gui.domElement.style.top = '10px'
gui.domElement.style.left = '10px'
gui.domElement.style.zIndex = '100'

// One button that saves the whole world state: every NPC placement, every
// prop placement, and the current gun tune, all into localStorage at once.
// (Edits already auto-save as you make them — this is the belt-and-suspenders
// "I want to be SURE" button.)
const saveAllBtn = gui.add({
  saveAll: () => {
    npcSystem.saveAll()
    propSystem.saveAll()
    gun.tune.save()
    saveAllBtn.name('Saved!')
    setTimeout(() => saveAllBtn.name('SAVE EVERYTHING'), 1500)
    console.log('Saved: NPC placements, prop placements, gun tune')
  },
}, 'saveAll').name('SAVE EVERYTHING')

// Arcane gun viewmodel (glow, particles, bullets, recoil, magic reload)
const gun = createGunSystem({ scene, camera, gui })

// Arcane UI kit: coin counter, quest tracker, talk prompt, dialogue plate
const ui = createArcaneUI()

// NPCs (idle-animated characters the player can talk to)
const npcSystem = createNpcSystem({ scene, camera, gui, getColliderModel: () => colliderModel, ui, placementGizmo })

// Decorative props (the mushroom-lit tavern stall)
const propSystem = createPropSystem({ scene, gui, getColliderModel: () => colliderModel, placementGizmo })

// Environmental mist (procedural drifting puffs, confined to the walkable area)
const mist = createMistSystem({ scene, camera, gui, getColliderModel: () => colliderModel })

// Damage feedback: red screen flash + camera shake when the player is hit
const damageOverlay = document.createElement('div')
damageOverlay.style.cssText = [
  'position:fixed', 'inset:0', 'pointer-events:none', 'z-index:50',
  'background:radial-gradient(ellipse at center, rgba(255,0,30,0) 35%, rgba(255,0,30,0.55) 100%)',
  'opacity:0', 'transition:opacity 0.45s ease-out',
].join(';')
document.body.appendChild(damageOverlay)

let damageShake = 0
function onPlayerHit() {
  damageOverlay.style.transition = 'none'
  damageOverlay.style.opacity = '1'
  // let the style apply, then fade out
  requestAnimationFrame(() => {
    damageOverlay.style.transition = 'opacity 0.45s ease-out'
    damageOverlay.style.opacity = '0'
  })
  damageShake = 1
}

// Drone fighter enemies: slowly chase the player and fire bursts
const dronePlayerPos = () => {
  if (!characterRigidBody) return null
  const t = characterRigidBody.translation()
  return new THREE.Vector3(t.x, t.y + characterParams.eyeHeight, t.z)
}
const drone = createDroneSystem({
  scene,
  gui,
  getColliderModel: () => colliderModel,
  getPlayerPos: dronePlayerPos,
  onPlayerHit,
})
// the little Ringed Sentinels — center-mounted gun, scattered down the alley
const sentinelSpawns = [
  { x: 1.5, y: 2.4, z: -12 },
  { x: -1.4, y: 2.8, z: -15.5 },
  { x: 0.4, y: 2.1, z: -18 },
  { x: -0.9, y: 2.6, z: -7.5 },
]
const sentinels = sentinelSpawns.map((spawn, i) =>
  createDroneSystem({
    scene,
    gui,
    getColliderModel: () => colliderModel,
    getPlayerPos: dronePlayerPos,
    onPlayerHit,
    name: `Ringed Sentinel ${i + 1}`,
    modelUrl: '/drone2.glb',
    settingsUrl: '/drone2-settings.json',
    spawn,
  })
)
const allDrones = [drone, ...sentinels]

// Player bullets damage whichever drone they pass (red flash, breakdown, death fall)
gun.setHitTest((pos, prevPos) => {
  let hit = false
  for (const d of allDrones) if (d.tryHit(pos, prevPos)) hit = true
  return hit
})

// Gizmo's quest: clear the drones out of the alley, get paid
const quest = createQuestSystem({ scene, camera, npcSystem, getDrones: () => allDrones, ui })

// World coins: spinning pickups on the paths, glitter caches in the corners
const pickups = createPickupSystem({ scene, camera, gui, getColliderModel: () => colliderModel, ui })

// Courier errands: repeatable deliveries between characters, paid in coin
const errands = createErrandSystem({ scene, camera, npcSystem, ui, questSystem: quest })

// Physics debug controls
const physicsFolder = gui.addFolder('Physics Debug')
physicsFolder.add({ showWireframes: false }, 'showWireframes').name('Show Wireframes').onChange((value) => {
  if (rapierDebugRenderer) {
    rapierDebugRenderer.enabled = value
    console.log('Rapier debug renderer:', value ? 'ON' : 'OFF')
  }
})
physicsFolder.add({ showColliderMesh: false }, 'showColliderMesh').name('Show Collider Mesh').onChange((value) => {
  if (colliderModel) {
    colliderModel.visible = value
    console.log('Collider mesh:', value ? 'VISIBLE' : 'HIDDEN')
  }
})

// Post Processing
const postFolder = gui.addFolder('Post Processing')
postFolder.add(postProcessingParams, 'enabled').name('Enable Post Processing')
postFolder.add(postProcessingParams, 'vignetteIntensity', 0, 2, 0.01).name('Vignette Intensity').onChange((v) => {
  postProcessPass.uniforms.vignetteIntensity.value = v
  if (!(keys.shift || getGamepadState()?.sprint)) currentVignetteIntensity = v // sync when not sprinting
})
postFolder.add(postProcessingParams, 'vignetteSmoothness', 0, 1, 0.01).name('Vignette Smoothness').onChange((v) => {
  postProcessPass.uniforms.vignetteSmoothness.value = v
})
postFolder.add(postProcessingParams, 'saturation', 0, 2, 0.01).name('Saturation').onChange((v) => {
  postProcessPass.uniforms.saturation.value = v
})
postFolder.add(postProcessingParams, 'contrast', 0, 2, 0.01).name('Contrast').onChange((v) => {
  postProcessPass.uniforms.contrast.value = v
})
postFolder.add(postProcessingParams, 'brightness', 0, 2, 0.01).name('Brightness').onChange((v) => {
  postProcessPass.uniforms.brightness.value = v
})
postFolder.add(postProcessingParams, 'chromaticAberration', 0, 2, 0.01).name('Chromatic Aberration').onChange((v) => {
  postProcessPass.uniforms.chromaticAberration.value = v
  if (!(keys.shift || getGamepadState()?.sprint)) currentChromaticAberration = v // sync when not sprinting
})
postFolder.add(postProcessingParams, 'filmGrain', 0, 0.2, 0.005).name('Film Grain').onChange((v) => {
  postProcessPass.uniforms.filmGrain.value = v
})
postFolder.add(postProcessingParams, 'exposure', 0.25, 3, 0.05).name('Exposure').onChange((v) => {
  postProcessPass.uniforms.exposure.value = v
})
postFolder.add(postProcessingParams, 'toneMapping').name('Tone Mapping (Reinhard)').onChange((v) => {
  postProcessPass.uniforms.toneMapping.value = v ? 1 : 0
})
postFolder.add(postProcessingParams, 'sharpStrength', 0, 1, 0.05).name('Sharpening').onChange((v) => {
  postProcessPass.uniforms.sharpStrength.value = v
})
postFolder.add(postProcessingParams, 'bloomEnabled').name('Bloom').onChange((v) => {
  bloomPass.enabled = v
})
postFolder.add(postProcessingParams, 'bloomStrength', 0, 2, 0.05).name('Bloom Strength').onChange((v) => {
  bloomPass.strength = v
})
postFolder.add(postProcessingParams, 'bloomRadius', 0, 1, 0.01).name('Bloom Radius').onChange((v) => {
  bloomPass.radius = v
})
postFolder.add(postProcessingParams, 'bloomThreshold', 0, 1, 0.05).name('Bloom Threshold').onChange((v) => {
  bloomPass.threshold = v
})

// Spark (splat depth-of-field: focal distance & aperture angle)
const sparkFolder = gui.addFolder('Spark')
const sparkFocalParams = { logFocalDistance: 0 }
sparkFolder.add(sparkFocalParams, 'logFocalDistance', -2, 2, 0.01).name('Ln(Focal distance)').onChange((v) => {
  spark.focalDistance = Math.exp(v)
})
sparkFolder.add(spark, 'apertureAngle', 0, 0.01 * Math.PI, 0.0005).name('Aperture angle').listen()

// Ground (shadow-receiving plane; Y transform in GUI)
const groundFolder = gui.addFolder('Ground')
groundFolder.add(ground.position, 'y', -10, 10, 0.1).name('Y').listen()

// Ball shooter: where orbs spawn (Y offset from eye)
const shooterFolder = gui.addFolder('Shoot from')
shooterFolder.add(shootSpawnOffset, 'y', -2, 2, 0.1).name('Y (up/down)').listen()

// FPS Character Controls
const fpsFolder = gui.addFolder('FPS Controls')
fpsFolder.add(characterParams, 'eyeHeight', -1.5, 2.5, 0.025).name('Eye Height')
fpsFolder.add(characterParams, 'walkSpeed', 0.01, 0.5, 0.01).name('Walk Speed')
fpsFolder.add(characterParams, 'runSpeed', 0.01, 0.5, 0.01).name('Run Speed')
fpsFolder.add(characterParams, 'jumpForce', 0.1, 1.0, 0.1).name('Jump Force').onChange(() => {
  // Jump force is a scale factor, actual velocity is calculated from maxJumpHeight
})
fpsFolder.add(characterParams, 'autostepMaxHeight', 0.1, 3, 0.1).name('Step Height').onChange(() => {
  if (characterController) {
    characterController.enableAutostep(characterParams.autostepMaxHeight, characterParams.autostepMinWidth, true)
  }
})
fpsFolder.add(characterParams, 'autostepMinWidth', 0.01, 1, 0.01).name('Step Width').onChange(() => {
  if (characterController) {
    characterController.enableAutostep(characterParams.autostepMaxHeight, characterParams.autostepMinWidth, true)
  }
})
fpsFolder.add(characterParams, 'maxSlopeClimbAngle', 0, 90, 1).name('Max Climb Angle').onChange(() => {
  if (characterController) {
    characterController.setMaxSlopeClimbAngle(characterParams.maxSlopeClimbAngle * Math.PI / 180)
  }
})
fpsFolder.add(characterParams, 'minSlopeSlideAngle', 0, 90, 1).name('Min Slide Angle').onChange(() => {
  if (characterController) {
    characterController.setMinSlopeSlideAngle(characterParams.minSlopeSlideAngle * Math.PI / 180)
  }
})
fpsFolder.add(characterParams, 'snapToGroundDistance', 0.01, 0.5, 0.01).name('Snap Distance').onChange(() => {
  if (characterController) {
    characterController.enableSnapToGround(characterParams.snapToGroundDistance)
  }
})
fpsFolder.add(characterParams, 'accelerationTimeGrounded', 0.01, 0.1, 0.005).name('Ground Accel Time')
fpsFolder.add(characterParams, 'accelerationTimeAirborne', 0.1, 0.5, 0.01).name('Air Accel Time')
fpsFolder.add(characterParams, 'velocityXZSmoothing', 0.01, 0.5, 0.01).name('Velocity Smoothing')
fpsFolder.add(characterParams, 'cameraSensitivityX', 0.01, 0.1, 0.01).name('Mouse Sens X')
fpsFolder.add(characterParams, 'cameraSensitivityY', 0.01, 0.1, 0.01).name('Mouse Sens Y')

// Controls: keyboard + Gamepad API
const controlsFolder = gui.addFolder('Controls')
controlsFolder.add(controlsParams, 'gamepadEnabled').name('Gamepad')
controlsFolder.add(controlsParams, 'invertLeftStickY').name('Invert left stick Y')
controlsFolder.add(controlsParams, 'invertRightStickY').name('Invert right stick Y (look)')
controlsFolder.add(controlsParams, 'gamepadLookSensitivity', 0.5, 5, 0.25).name('Right stick look speed')

// Position controls (closed by default)
const positionFolder = gui.addFolder('Splat Position')
positionFolder.add(village.position, 'x', -40, 40, 0.01).name('X').listen()
positionFolder.add(village.position, 'y', -40, 40, 0.01).name('Y').listen()
positionFolder.add(village.position, 'z', -40, 40, 0.01).name('Z').listen()
positionFolder.close()

// Rotation controls (closed by default)
const rotationFolder = gui.addFolder('Splat Rotation')
const rotationObj = {
  x: 0,
  y: 0,
  z: 0,
  get xDeg() { return (this.x * 180) / Math.PI },
  set xDeg(val) { this.x = (val * Math.PI) / 180; village.rotation.x = this.x },
  get yDeg() { return (this.y * 180) / Math.PI },
  set yDeg(val) { this.y = (val * Math.PI) / 180; village.rotation.y = this.y },
  get zDeg() { return (this.z * 180) / Math.PI },
  set zDeg(val) { this.z = (val * Math.PI) / 180; village.rotation.z = this.z }
}
rotationFolder.add(rotationObj, 'xDeg', -180, 180, 1).name('X (deg)').onChange(() => {
  village.rotation.x = rotationObj.x
})
rotationFolder.add(rotationObj, 'yDeg', -180, 180, 1).name('Y (deg)').onChange(() => {
  village.rotation.y = rotationObj.y
})
rotationFolder.add(rotationObj, 'zDeg', -180, 180, 1).name('Z (deg)').onChange(() => {
  village.rotation.z = rotationObj.z
})
rotationFolder.close()

// Scale controls (closed by default)
const scaleFolder = gui.addFolder('Splat Scale')
scaleFolder.add(village.scale, 'x', 0.1, 5, 0.01).name('X').listen()
scaleFolder.add(village.scale, 'y', 0.1, 5, 0.01).name('Y').listen()
scaleFolder.add(village.scale, 'z', 0.1, 5, 0.01).name('Z').listen()
// Uniform scale helper
const uniformScaleObj = { value: 1 }
scaleFolder.add(uniformScaleObj, 'value', 0.1, 10, 0.01).name('Uniform Scale').onChange((val) => {
  village.scale.setScalar(val)
  if (colliderModel) {
    colliderModel.scale.setScalar(val)
    // Recreate collider when scale changes
    createColliderFromModel()
  }
})
scaleFolder.close()

// Collider GUI controls
let colliderPositionFolder = null
let colliderRotationFolder = null
let colliderScaleFolder = null

function updateColliderGUI() {
  if (!colliderModel) return
  
  // Physics vertices are baked in world space, so any transform change
  // requires rebuilding the trimesh from the model's new world matrix
  const syncPhysicsBody = () => {
    createColliderFromModel()
  }
  
  // Collider Position controls
  colliderPositionFolder = gui.addFolder('Collider Position')
  colliderPositionFolder.add(colliderModel.position, 'x', -40, 40, 0.01).name('X').listen().onChange(() => {
    syncPhysicsBody()
  })
  colliderPositionFolder.add(colliderModel.position, 'y', -40, 40, 0.01).name('Y').listen().onChange(() => {
    syncPhysicsBody()
  })
  colliderPositionFolder.add(colliderModel.position, 'z', -40, 40, 0.01).name('Z').listen().onChange(() => {
    syncPhysicsBody()
  })
  colliderPositionFolder.close() // Close by default
  
  // Collider Rotation controls
  colliderRotationFolder = gui.addFolder('Collider Rotation')
  const colliderRotationObj = {
    x: 0,
    y: 0,
    z: 0,
    get xDeg() { return (this.x * 180) / Math.PI },
    set xDeg(val) { this.x = (val * Math.PI) / 180; colliderModel.rotation.x = this.x },
    get yDeg() { return (this.y * 180) / Math.PI },
    set yDeg(val) { this.y = (val * Math.PI) / 180; colliderModel.rotation.y = this.y },
    get zDeg() { return (this.z * 180) / Math.PI },
    set zDeg(val) { this.z = (val * Math.PI) / 180; colliderModel.rotation.z = this.z }
  }
  colliderRotationFolder.add(colliderRotationObj, 'xDeg', -180, 180, 1).name('X (deg)').onChange(() => {
    colliderModel.rotation.x = colliderRotationObj.x
    colliderModel.updateMatrixWorld(true) // Update quaternion from rotation
    syncPhysicsBody()
  })
  colliderRotationFolder.add(colliderRotationObj, 'yDeg', -180, 180, 1).name('Y (deg)').onChange(() => {
    colliderModel.rotation.y = colliderRotationObj.y
    colliderModel.updateMatrixWorld(true) // Update quaternion from rotation
    syncPhysicsBody()
  })
  colliderRotationFolder.add(colliderRotationObj, 'zDeg', -180, 180, 1).name('Z (deg)').onChange(() => {
    colliderModel.rotation.z = colliderRotationObj.z
    colliderModel.updateMatrixWorld(true) // Update quaternion from rotation
    syncPhysicsBody()
  })
  colliderRotationFolder.close() // Close by default
  
  // Collider Scale controls
  colliderScaleFolder = gui.addFolder('Collider Scale')
  colliderScaleFolder.add(colliderModel.scale, 'x', 0.1, 10, 0.01).name('X').listen()
  colliderScaleFolder.add(colliderModel.scale, 'y', 0.1, 10, 0.01).name('Y').listen()
  colliderScaleFolder.add(colliderModel.scale, 'z', 0.1, 10, 0.01).name('Z').listen()
  // Uniform scale helper for collider
  const colliderUniformScaleObj = { value: 1 }
  colliderScaleFolder.add(colliderUniformScaleObj, 'value', 0.1, 10, 0.01).name('Uniform Scale').onChange((val) => {
    colliderModel.scale.setScalar(val)
    // Recreate collider when scale changes
    createColliderFromModel()
    syncPhysicsBody() // Sync position/rotation after recreating
  })
  colliderScaleFolder.close() // Close by default
}

// Auto-fit camera when splat loads
village.initialized.then(() => {
  const box = village.getBoundingBox()
  const center = box.getCenter(new THREE.Vector3())
  const size = box.getSize(new THREE.Vector3())
  const min = box.min
  const max = box.max
  
  console.log(`Village splat loaded! ${village.numSplats} splats`)
  console.log(`Splat position: (${village.position.x}, ${village.position.y}, ${village.position.z})`)
  console.log(`Splat bounding box center: (${center.x.toFixed(2)}, ${center.y.toFixed(2)}, ${center.z.toFixed(2)})`)
  console.log(`Splat bounding box min: (${min.x.toFixed(2)}, ${min.y.toFixed(2)}, ${min.z.toFixed(2)})`)
  console.log(`Splat bounding box max: (${max.x.toFixed(2)}, ${max.y.toFixed(2)}, ${max.z.toFixed(2)})`)
  console.log(`Splat bounding box size: (${size.x.toFixed(2)}, ${size.y.toFixed(2)}, ${size.z.toFixed(2)})`)
  console.log(`Scale: ${village.scale.x}, ${village.scale.y}, ${village.scale.z}`)
  
  const maxDim = Math.max(size.x, size.y, size.z)
  const fov = camera.fov * (Math.PI / 180)
  let cameraZ = Math.abs(maxDim / 2 / Math.tan(fov / 2))
  cameraZ *= 0.8 // Closer up (reduced from 1.5 to 0.8)
  
  // Don't auto-position camera if character controller exists
  if (!characterRigidBody) {
    camera.position.set(center.x, center.y, center.z + cameraZ)
  }
})

// Vignette fade: current value lerps toward target (run mode = 0.8, rest = GUI value)
let currentVignetteIntensity = postProcessingParams.vignetteIntensity
const VIGNETTE_FADE_SPEED = 4 // lerp factor per second
// Chromatic aberration fade in run mode (target 0.4 when sprinting)
let currentChromaticAberration = postProcessingParams.chromaticAberration

// Bufo's tincture trip: saying yes to a free sample warps the whole screen
// for a few seconds — liquid distortion, double vision, heavy chromatic
// aberration. Anyone can trigger it with a 'bufo-trip' window event.
let tripLevel = 0
let tripUntil = 0
let tripClock = 0
window.addEventListener('bufo-trip', (e) => {
  tripUntil = performance.now() + (e.detail?.duration ?? 5000)
})

// FPS counter
let frameCount = 0
let lastTime = performance.now()
let fps = 0

const fpsElement = document.createElement('div')
fpsElement.style.position = 'absolute'
fpsElement.style.top = '10px'
fpsElement.style.right = '10px'
fpsElement.style.color = '#00ff00'
fpsElement.style.fontFamily = 'monospace'
fpsElement.style.fontSize = '14px'
fpsElement.style.backgroundColor = 'rgba(0, 0, 0, 0.7)'
fpsElement.style.padding = '5px 10px'
fpsElement.style.borderRadius = '3px'
fpsElement.style.zIndex = '1000'
fpsElement.style.pointerEvents = 'none'
fpsElement.textContent = 'FPS: 0'
fpsElement.style.display = 'none' // hidden by default; toggle in GUI
document.body.appendChild(fpsElement)
gui.add({
  get showFps() { return fpsElement.style.display !== 'none' },
  set showFps(v) { fpsElement.style.display = v ? 'block' : 'none' },
}, 'showFps').name('Show FPS')

// Fullscreen button (bottom right)
const fullscreenBtn = document.createElement('button')
fullscreenBtn.id = 'fullscreen-btn'
fullscreenBtn.setAttribute('aria-label', 'Toggle fullscreen')
fullscreenBtn.textContent = '⛶'
fullscreenBtn.title = 'Fullscreen'
function updateFullscreenButton() {
  const isFullscreen = !!(document.fullscreenElement || document.webkitFullscreenElement)
  fullscreenBtn.textContent = isFullscreen ? '⤢' : '⛶'
  fullscreenBtn.title = isFullscreen ? 'Exit fullscreen' : 'Fullscreen'
}
fullscreenBtn.addEventListener('click', () => {
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    (document.exitFullscreen || document.webkitExitFullscreen).call(document)
  } else {
    const el = document.documentElement
    ;(el.requestFullscreen || el.webkitRequestFullscreen).call(el)
  }
})
document.addEventListener('fullscreenchange', updateFullscreenButton)
document.addEventListener('webkitfullscreenchange', updateFullscreenButton)
document.body.appendChild(fullscreenBtn)

// Reusable euler for gamepad look (same order as PointerLockControls: YXZ)
const gamepadLookEuler = new THREE.Euler(0, 0, 0, 'YXZ')
const GAMEPAD_LOOK_PITCH_MIN = -Math.PI / 2
const GAMEPAD_LOOK_PITCH_MAX = Math.PI / 2

// Debug handle (used by automated checks; harmless in normal play)
window.__debug = {
  get pos() { return characterRigidBody ? characterRigidBody.translation() : null },
  get placement() { return placementControls },
  get props() { return propSystem.props },
  get ui() { return ui },
  get camera() { return camera },
  get keys() { return { ...keys } },
  get mist() { return mist },
  get drone() { return drone },
  get sentinels() { return sentinels },
  get npcs() { return npcSystem.npcs },
  get quest() { return quest },
  get pickups() { return pickups },
  get errands() { return errands },
  get gun() { return gun },
  get ui() { return ui },
  teleport(x, y, z) {
    if (!characterRigidBody) return
    characterRigidBody.setTranslation(new RAPIER.Vector3(x, y, z), true)
    characterRigidBody.setNextKinematicTranslation(new RAPIER.Vector3(x, y, z))
  },
}

// Animation loop
const clock = new THREE.Clock()

function animate() {
  requestAnimationFrame(animate)
  // Clamp delta: after the tab sits idle/backgrounded, the first frame back
  // can report minutes of "elapsed time," which would slam every animation
  // and time-accumulating shader forward in a single step
  const delta = Math.min(clock.getDelta(), 0.1)
  
  const input = effectiveInput()
  const isLocked = document.pointerLockElement === renderer.domElement
  // Gamepad: request pointer lock on first fire when not locked (like click)
  if (input.shoot && !isLocked && characterRigidBody) pointerLockControls.lock()
  const shootingNow = (shooting || input.shoot) && isLocked
  // Gamepad right stick: look (apply when pointer locked so mouse and gamepad both drive camera)
  const g = getGamepadState()
  if (isLocked && g && (g.lookX !== 0 || g.lookY !== 0) && controlsParams.gamepadEnabled) {
    const sens = controlsParams.gamepadLookSensitivity * delta
    gamepadLookEuler.setFromQuaternion(camera.quaternion)
    gamepadLookEuler.y -= g.lookX * sens
    gamepadLookEuler.x -= g.lookY * sens
    gamepadLookEuler.x = Math.max(GAMEPAD_LOOK_PITCH_MIN, Math.min(GAMEPAD_LOOK_PITCH_MAX, gamepadLookEuler.x))
    camera.quaternion.setFromEuler(gamepadLookEuler)
  }
  // Hold-to-shoot: fire at interval while mouse or gamepad fire (when pointer locked)
  if (shootingNow) {
    const now = performance.now()
    if (now - lastShotTime >= SHOT_INTERVAL_MS) {
      gun.fire()
      lastShotTime = now
    }
  }

  // Gun viewmodel: idle sway, recoil, bullets, particles, reload magic
  gun.update(delta)

  // NPCs: idle animations + talk prompt proximity
  npcSystem.update(delta)

  // Environmental mist drift
  mist.update(delta)

  // Drone fighters: chase + shoot at the player
  for (const d of allDrones) d.update(delta)

  // Quest marker + coin payout
  quest.update(delta)

  // World coin pickups + courier errands
  pickups.update(delta)
  errands.update(delta)

  // The key and chest appear in the world once the first quest is underway
  if (quest.state !== 'brief') propSystem.revealQuestItems()
  
  // Step physics simulation
  if (world) {
    world.timestep = Math.min(delta, 0.1) // Set timestep before stepping
    
    // Update character controller movement (BEFORE world.step())
    if (characterController && characterRigidBody && characterCollider) {
      const grounded = characterController.computedGrounded()
      const isSprinting = input.shift
      const speed = characterParams.walkSpeed * (isSprinting ? characterParams.runSpeed / characterParams.walkSpeed : 1)
      
      // Calculate movement direction based on camera and input (keyboard + gamepad)
      const frontVector = new THREE.Vector3(0, 0, Number(input.s) - Number(input.w))
      const sideVector = new THREE.Vector3(Number(input.a) - Number(input.d), 0, 0)
      
      const cameraWorldDirection = new THREE.Vector3()
      camera.getWorldDirection(cameraWorldDirection)
      const cameraYaw = Math.atan2(cameraWorldDirection.x, cameraWorldDirection.z)
      const up = new THREE.Vector3(0, 1, 0)
      
      const direction = new THREE.Vector3()
      direction.subVectors(frontVector, sideVector).normalize().multiplyScalar(speed)
      direction.applyAxisAngle(up, cameraYaw).multiplyScalar(-1)
      
      // Velocity smoothing (matches example)
      const horizontalVelocitySmoothing = characterParams.velocityXZSmoothing * 
        (grounded ? characterParams.accelerationTimeGrounded : characterParams.accelerationTimeAirborne)
      const horizontalVelocityLerpFactor = 1 - Math.pow(horizontalVelocitySmoothing, 0.116) // Fixed timestep like example
      
      characterParams.horizontalVelocity.x = THREE.MathUtils.lerp(
        characterParams.horizontalVelocity.x, 
        direction.x, 
        horizontalVelocityLerpFactor
      )
      characterParams.horizontalVelocity.z = THREE.MathUtils.lerp(
        characterParams.horizontalVelocity.z, 
        direction.z, 
        horizontalVelocityLerpFactor
      )
      
      if (Math.abs(characterParams.horizontalVelocity.x) < characterParams.velocityXZMin) {
        characterParams.horizontalVelocity.x = 0
      }
      if (Math.abs(characterParams.horizontalVelocity.z) < characterParams.velocityXZMin) {
        characterParams.horizontalVelocity.z = 0
      }
      
      // Jump physics (matches example with proper gravity calculation)
      
      if (input.space && grounded) {
        characterParams.jumping = true
        characterParams.holdingJump = true
        characterParams.jumpVelocity = maxJumpVelocity * (characterParams.jumpForce / 0.5)
      }
      
      if (!input.space && grounded) {
        characterParams.jumping = false
      }
      
      if (characterParams.jumping && characterParams.holdingJump && !input.space) {
        if (characterParams.jumpVelocity > minJumpVelocity) {
          characterParams.jumpVelocity = minJumpVelocity
        }
      }
      
      if (!colliderRigidBody) {
        // level collision not loaded yet — hold the player in place so they
        // can't fall through the not-yet-existing floor and get stuck in it
        characterParams.jumpVelocity = 0
      } else if (!input.space && grounded) {
        characterParams.jumpVelocity = 0
      } else {
        characterParams.jumpVelocity += jumpGravity * delta
      }
      
      characterParams.holdingJump = input.space
      
      // Compute movement direction
      const movementDirection = {
        x: characterParams.horizontalVelocity.x,
        y: characterParams.jumpVelocity,
        z: characterParams.horizontalVelocity.z
      }
      
      // Compute collider movement
      characterController.computeColliderMovement(characterCollider, movementDirection)
      
      // Get corrected movement
      const translation = characterRigidBody.translation()
      const newPosition = new THREE.Vector3(translation.x, translation.y, translation.z)
      const movement = characterController.computedMovement()
      newPosition.add(movement)
      
      characterRigidBody.setNextKinematicTranslation(newPosition)
      
      // Update character mesh position
      if (characterMesh) {
        characterMesh.position.set(newPosition.x, newPosition.y, newPosition.z)
      }
      
      // Feed movement state to the gun (walk bob, jump lag, landing dip)
      const horizSpeed = Math.sqrt(characterParams.horizontalVelocity.x ** 2 + characterParams.horizontalVelocity.z ** 2)
      gun.setMovementState({
        speed: horizSpeed,
        grounded,
        vertVel: characterParams.jumpVelocity,
        sprinting: input.shift
      })
    }
    
    world.step()

    // Safety net: if the player ever ends up far below the level (fall-through
    // during a slow load, bad spawn, etc.), respawn instead of soft-locking WASD
    if (characterRigidBody) {
      const t = characterRigidBody.translation()
      if (t.y < -5) {
        characterRigidBody.setTranslation(new RAPIER.Vector3(0, 2, 0), true)
        characterRigidBody.setNextKinematicTranslation(new RAPIER.Vector3(0, 2, 0))
        characterParams.jumpVelocity = 0
        console.log('Player fell below the level — respawned at start')
      }
    }

    // Update camera to follow character immediately (first-person view)
    // Camera is attached to kinematic body and moves with it in real-time
    if (characterRigidBody) {
      const translation = characterRigidBody.translation()
      // Camera is at character's eye level (adjustable via GUI)
      const cameraPosition = new THREE.Vector3(translation.x, translation.y + characterParams.eyeHeight, translation.z)
      // Clamp the follow factor: at low fps, delta*30 exceeds 1 and the camera
      // overshoots the target every frame — a visible vibration when moving fast
      camera.position.lerp(cameraPosition, Math.min(delta * 30, 1))
      
      // FOV change for sprint (keyboard shift or gamepad L1/L2)
      const isSprinting = input.shift
      const currentSpeed = characterParams.horizontalVelocity ? 
        Math.sqrt(characterParams.horizontalVelocity.x ** 2 + characterParams.horizontalVelocity.z ** 2) : 0
      
      if (camera instanceof THREE.PerspectiveCamera) {
        const targetFov = isSprinting && currentSpeed > 0.1 ? sprintFov : normalFov
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(10 * delta, 1))
        camera.updateProjectionMatrix()
      }

      // Damage camera shake (decaying random jolt; the follow-lerp above
      // pulls the camera back so it never drifts)
      if (damageShake > 0) {
        camera.position.x += (Math.random() - 0.5) * 0.09 * damageShake
        camera.position.y += (Math.random() - 0.5) * 0.09 * damageShake
        damageShake = Math.max(damageShake - delta * 4, 0)
      }
    }
    
    // Update Three.js meshes from physics bodies
    physicsObjects.forEach(({ mesh, rigidBody }) => {
      const translation = rigidBody.translation()
      const rotation = rigidBody.rotation()
      
      mesh.position.set(translation.x, translation.y, translation.z)
      mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w)
    })
  }
  
  // Update Rapier debug renderer (shows actual collider positions from physics world)
  if (rapierDebugRenderer) {
    rapierDebugRenderer.update()
  }
  
  // Running mode: vignette + chromatic aberration fade up when sprinting (shift or L1/L2 + moving), fade back to GUI values when not
  const currentSpeed = characterParams.horizontalVelocity
    ? Math.sqrt(characterParams.horizontalVelocity.x ** 2 + characterParams.horizontalVelocity.z ** 2)
    : 0
  const isRunningMode = input.shift && currentSpeed > 0.1
  const targetVignette = isRunningMode ? 0.8 : postProcessingParams.vignetteIntensity
  currentVignetteIntensity = THREE.MathUtils.lerp(currentVignetteIntensity, targetVignette, Math.min(delta * VIGNETTE_FADE_SPEED, 1))
  postProcessPass.uniforms.vignetteIntensity.value = currentVignetteIntensity
  // Sprint keeps CA at the GUI value — the boosted 0.4 read as a color-split
  // "glitch" against the new scene's neon lights
  const targetChromaticAberration = postProcessingParams.chromaticAberration
  currentChromaticAberration = THREE.MathUtils.lerp(currentChromaticAberration, targetChromaticAberration, Math.min(delta * VIGNETTE_FADE_SPEED, 1))
  postProcessPass.uniforms.chromaticAberration.value = currentChromaticAberration

  // Tincture trip: the dose creeps up slowly (~4s to fully hit), peaks,
  // then wears off with the same woozy come-down
  const tripActive = performance.now() < tripUntil
  tripLevel = THREE.MathUtils.lerp(tripLevel, tripActive ? 1 : 0, Math.min(delta * (tripActive ? 0.6 : 1.3), 1))
  if (!tripActive && tripLevel < 0.004) tripLevel = 0
  tripClock += delta
  // smoothstep the envelope so the onset starts as a whisper, not a jolt
  const tripEased = tripLevel * tripLevel * (3 - 2 * tripLevel)
  postProcessPass.uniforms.trip.value = tripEased
  postProcessPass.uniforms.tripTime.value = tripClock
  
  // Render (with or without post-processing)
  // Wrap the grain time: getElapsedTime() grows forever (even while the tab
  // is idle), and large values destroy float precision in the grain shader,
  // turning noise into streaky lines across the screen
  postProcessPass.uniforms.time.value = clock.getElapsedTime() % 10
  camera.updateMatrixWorld() // camera is parented to gunScene; refresh before world render
  if (postProcessingParams.enabled) {
    composer.render()
  } else {
    renderer.render(scene, camera)
  }

  // Gun viewmodel pass: drawn after post-processing so vignette/tone-mapping/
  // brightness/CA never affect the gun. Depth is cleared so the gun also never
  // clips into walls.
  renderer.autoClear = false
  renderer.clearDepth()
  renderer.render(gunScene, camera)
  renderer.autoClear = true
  
  // Update FPS counter
  frameCount++
  const currentTime = performance.now()
  if (currentTime >= lastTime + 1000) {
    fps = Math.round((frameCount * 1000) / (currentTime - lastTime))
    frameCount = 0
    lastTime = currentTime
    fpsElement.textContent = `FPS: ${fps}`
  }
}

animate()

// Handle window resize
window.addEventListener('resize', () => {
  const w = window.innerWidth
  const h = window.innerHeight
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  renderer.setSize(w, h)
  composer.setSize(w, h)
  composer.setPixelRatio(renderer.getPixelRatio())
  bloomPass.resolution.set(w, h)
  postProcessPass.uniforms.resolution.value.set(w, h)
})
