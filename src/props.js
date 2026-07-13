// Static decorative props (tavern stall, etc.)
// Loads GLB props, snaps them to the collider floor, and exposes the same
// placement GUI workflow as the NPCs (move, rotate, scale, copy values).

import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const PROP_DEFS = [
  {
    name: 'Tavern Stall',
    file: '/props/tavern-stall.glb',
    position: [1.05, 0.0, -10.5],
    rotationY: -90, // counter faces into the alley
    scale: 1.0,
    footOffset: 0.0,
    emissiveIntensity: 1.6, // glowing mushrooms pop with bloom
  },
  {
    name: 'Crate Vault',
    file: '/props/crate-vault.glb',
    position: [-2.3, 0.0, -6.2],
    rotationY: 18,
    scale: 1.0,
    footOffset: 0.0,
  },
  {
    name: 'Timber Vault',
    file: '/props/timber-vault.glb',
    position: [2.4, 0.0, -12.6],
    rotationY: -35,
    scale: 1.0,
    footOffset: 0.0,
  },
  {
    name: 'Slime Vessel',
    file: '/props/slime-vessel.glb',
    position: [-2.1, 0.0, -11.0],
    rotationY: 40,
    scale: 1.0,
    footOffset: 0.0,
    emissiveIntensity: 1.8,
  },
  {
    name: 'Curio Stall',
    file: '/props/relic.glb',
    position: [2.3, 0.0, -17.5],
    rotationY: -90,
    scale: 1.0,
    footOffset: 0.0,
    emissiveIntensity: 1.5, // lantern + trinkets
  },
  {
    name: 'Cauldron of Luminesce',
    file: '/props/cauldron.glb',
    position: [-2.5, 0.0, -21.6],
    rotationY: 60, // simmering next to Bufo's pitch
    scale: 0.8,
    footOffset: 0.0,
    emissiveIntensity: 1.8,
  },
  {
    name: 'Tavern Table',
    file: '/props/tavern-table.glb',
    position: [2.35, 0.0, -9.6],
    rotationY: -70,
    scale: 1.0,
    footOffset: 0.0,
    emissiveIntensity: 1.4,
  },
  {
    name: 'Lantern Table',
    file: '/props/lantern-table.glb',
    position: [1.7, 0.0, -25.3],
    rotationY: -115, // by the Velvet Lantern
    scale: 1.0,
    footOffset: 0.0,
    emissiveIntensity: 1.5,
  },
  {
    name: "Seer's Table",
    file: '/props/seer-table.glb',
    position: [-2.55, 0.0, -19.0],
    rotationY: 80, // Oma reads fortunes here
    scale: 1.0,
    footOffset: 0.0,
    emissiveIntensity: 1.5,
  },
  // Quest items: hidden until a quest begins, then they appear in the world
  {
    name: 'Emerald Gate Chest',
    file: '/props/gate-chest.glb',
    position: [-2.4, 0.0, -30.6],
    rotationY: 40, // tucked in the dark corner near COG
    scale: 0.8,
    footOffset: 0.0,
    emissiveIntensity: 1.6,
    questHidden: true,
  },
  {
    name: 'Elixir of the Ancient',
    file: '/props/elixir.glb',
    position: [-1.95, 0.0, -30.2],
    rotationY: -20, // beside the chest it unlocks
    scale: 0.28,
    footOffset: 0.0,
    emissiveIntensity: 1.4,
    questHidden: true,
  },
]

export function createPropSystem({ scene, gui, getColliderModel, placementGizmo }) {
  const props = []

  // Placement edits auto-save to the browser and re-apply on load, same as NPCs
  const SAVE_KEY = 'fpsarcane-prop-placements'
  let savedPlacements = {}
  try { savedPlacements = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') } catch { savedPlacements = {} }
  function persist(prop) {
    const p = prop.group.position
    savedPlacements[prop.def.name] = {
      position: [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)],
      rotationY: +THREE.MathUtils.radToDeg(prop.baseYaw).toFixed(1),
      scale: prop.group.children[0].scale.x,
      footOffset: prop.def.footOffset || 0,
    }
    localStorage.setItem(SAVE_KEY, JSON.stringify(savedPlacements))
  }

  const folder = gui ? gui.addFolder('Props') : null
  if (folder) {
    folder.add({
      copyAll: () => {
        const lines = props.map((pr) => {
          const p = pr.group.position
          return `${pr.def.name}: position: [${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}], rotationY: ${THREE.MathUtils.radToDeg(pr.baseYaw).toFixed(0)}, scale: ${pr.group.children[0].scale.x}, footOffset: ${(pr.def.footOffset || 0).toFixed(3)}`
        }).join('\n')
        console.log('All prop placements:\n' + lines)
        navigator.clipboard?.writeText(lines).catch(() => {})
      },
    }, 'copyAll').name('Copy ALL placements')
    folder.add({
      reset: () => {
        localStorage.removeItem(SAVE_KEY)
        location.reload()
      },
    }, 'reset').name('Reset saved placements')
    folder.close()
  }

  // Snap a prop's base onto the collider floor by raycasting straight down
  const _ray = new THREE.Raycaster()
  const _down = new THREE.Vector3(0, -1, 0)
  function snapToFloor(prop) {
    const collider = getColliderModel && getColliderModel()
    if (!collider) return false
    _ray.set(
      new THREE.Vector3(prop.group.position.x, prop.group.position.y + 3, prop.group.position.z),
      _down
    )
    _ray.far = 20
    const hits = _ray.intersectObject(collider, true)
    if (!hits.length) return false
    prop.group.position.y = hits[0].point.y + (prop.def.footOffset || 0)
    return true
  }

  // Quest items (key + chest) stay invisible until the first quest begins
  let questItemsRevealed = false

  const loader = new GLTFLoader()
  for (const def of PROP_DEFS) {
    loader.load(
      def.file,
      (gltf) => {
        const model = gltf.scene
        const group = new THREE.Group()
        group.add(model)
        model.scale.setScalar(def.scale)
        group.position.fromArray(def.position)
        group.rotation.y = THREE.MathUtils.degToRad(def.rotationY)

        // Re-apply auto-saved placement edits from a previous session
        const savedP = savedPlacements[def.name]
        if (savedP) {
          group.position.fromArray(savedP.position)
          group.rotation.y = THREE.MathUtils.degToRad(savedP.rotationY)
          if (savedP.scale != null) model.scale.setScalar(savedP.scale)
          if (savedP.footOffset != null) def.footOffset = savedP.footOffset
        }

        // Rest the model's bounding-box bottom on the group origin, so the
        // floor snap puts its legs (not its pivot) on the ground
        const bbox = new THREE.Box3().setFromObject(model)
        model.position.y -= bbox.min.y

        model.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true
            o.receiveShadow = true
            const mats = Array.isArray(o.material) ? o.material : [o.material]
            for (const m of mats) {
              // Same treatment as NPCs: the splat scene has no env map, so
              // metallic surfaces render black — flatten to matte
              if ('metalness' in m) m.metalness = Math.min(m.metalness ?? 0, 0.2)
              if ('envMapIntensity' in m) m.envMapIntensity = 0.15
              if (m.emissive && def.emissiveIntensity != null) {
                m.emissiveIntensity = def.emissiveIntensity
              }
              m.needsUpdate = true
            }
          }
        })

        scene.add(group)
        const prop = { def, group, baseYaw: group.rotation.y }
        // quest items stay invisible until the first quest begins
        if (def.questHidden && !questItemsRevealed) group.visible = false
        props.push(prop)
        addPropGui(prop)

        // Snap to the floor as soon as the collider is available
        const trySnap = setInterval(() => {
          if (snapToFloor(prop)) clearInterval(trySnap)
        }, 300)
        setTimeout(() => clearInterval(trySnap), 15000)

        const size = bbox.getSize(new THREE.Vector3())
        console.log(`Prop "${def.name}" loaded (${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)} m)`)
      },
      undefined,
      (e) => console.error(`Failed to load prop ${def.name}`, e)
    )
  }

  function addPropGui(prop) {
    if (!folder) return
    const f = folder.addFolder(prop.def.name)
    // Same drag-arrow gizmo as the characters get
    if (placementGizmo) {
      f.onOpenClose((changed) => {
        if (changed !== f) return
        if (changed._closed) {
          placementGizmo.detach(prop.group)
        } else {
          placementGizmo.attach(prop.group, (axis) => {
            if (!axis || !axis.includes('Y')) snapToFloor(prop)
            persist(prop)
          })
        }
      })
    }
    f.add(prop.group, 'visible').name('Visible')
    f.add(prop.group.position, 'x', -60, 60, 0.05).name('X').listen().onChange(() => { snapToFloor(prop); persist(prop) })
    f.add(prop.group.position, 'y', -10, 10, 0.05).name('Y (manual)').listen().onChange(() => persist(prop))
    f.add(prop.group.position, 'z', -60, 60, 0.05).name('Z').listen().onChange(() => { snapToFloor(prop); persist(prop) })
    const footObj = {
      get off() { return prop.def.footOffset || 0 },
      set off(v) { prop.def.footOffset = v; snapToFloor(prop); persist(prop) },
    }
    f.add(footObj, 'off', -0.5, 0.5, 0.005).name('Foot offset')
    f.add({ snap: () => { snapToFloor(prop); persist(prop) } }, 'snap').name('Snap to floor')
    const rotObj = {
      get deg() { return THREE.MathUtils.radToDeg(prop.baseYaw) },
      set deg(v) {
        prop.baseYaw = THREE.MathUtils.degToRad(v)
        prop.group.rotation.y = prop.baseYaw
        persist(prop)
      },
    }
    f.add(rotObj, 'deg', -180, 180, 1).name('Rotate (deg)')
    const scaleObj = {
      get s() { return prop.group.children[0].scale.x },
      set s(v) { prop.group.children[0].scale.setScalar(v); persist(prop) },
    }
    f.add(scaleObj, 's', 0.2, 4, 0.01).name('Scale')
    f.add({
      copy: () => {
        const p = prop.group.position
        const s = `position: [${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}], rotationY: ${rotObj.deg.toFixed(0)}, scale: ${scaleObj.s}, footOffset: ${(prop.def.footOffset || 0).toFixed(3)}`
        console.log(`Prop ${prop.def.name} →`, s)
        navigator.clipboard?.writeText(s).catch(() => {})
      },
    }, 'copy').name('Copy placement values')
    f.close()
  }

  // Called when the first quest starts: quest items pop into the world
  function revealQuestItems() {
    if (questItemsRevealed) return
    questItemsRevealed = true
    for (const p of props) {
      if (p.def.questHidden) p.group.visible = true
    }
  }

  return {
    props, revealQuestItems,
    saveAll: () => { for (const p of props) persist(p) },
  }
}
