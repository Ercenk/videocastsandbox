import type * as T from 'three'
import { button, el } from './seasonal-client.ts'
import { groundedStep, legAngles, qualityForFrame, type CharacterAction } from './seasonal-motion.ts'
import { createGameSound, createSceneEffects } from './seasonal-effects.ts'

export type World = Awaited<ReturnType<typeof createWorld>>
export type Theme = 'bayram' | 'sila' | 'iftar'

export async function createWorld(root: HTMLElement, theme: Theme) {
  const { WebGLRenderer, SRGBColorSpace, PCFShadowMap, Scene, OrthographicCamera, DirectionalLight, AmbientLight,
    SphereGeometry, BoxGeometry, CylinderGeometry, ConeGeometry, TorusGeometry, MeshStandardMaterial, MeshBasicMaterial,
    Mesh, Group, InstancedMesh, Vector3, Color, BufferGeometry, Float32BufferAttribute } = await import('three')
  const canvas = el('canvas', '', 'world-canvas')
  canvas.setAttribute('aria-label', theme === 'bayram' ? 'Renkli evlerle bayram mahallesi' : theme === 'sila' ? 'Memlekete uzanan üç şeritli yol' : 'Komşularla akşam sofrası')
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
  renderer.outputColorSpace = SRGBColorSpace
  renderer.setClearColor(0x000000, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  root.append(canvas)
  const labels = el('div', '', 'world-labels')
  root.append(labels)
  const scene = new Scene()
  const camera = new OrthographicCamera(-10, 10, 19, -19, .1, 200)
  camera.position.set(0, 25, 30)
  camera.lookAt(0, 0, 0)
  const warm = new DirectionalLight(theme === 'iftar' ? '#ffc06f' : '#fff1cb', 3.4)
  warm.position.set(-12, 24, 16)
  warm.castShadow = true
  warm.shadow.mapSize.set(1024, 1024)
  Object.assign(warm.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 1, far: 100 })
  warm.shadow.normalBias = .05
  const rim = new DirectionalLight(theme === 'sila' ? '#7edcff' : '#f5a8e8', 2.2)
  rim.position.set(12, 10, -12)
  scene.add(new AmbientLight('#e3e3ff', .72), warm, rim)
  const sphere = new SphereGeometry(1, 16, 12)
  const sphereLow = new SphereGeometry(1, 10, 8)
  const cube = new BoxGeometry(1, 1, 1)
  const cylinder = new CylinderGeometry(1, 1, 1, 20)
  const cone = new ConeGeometry(1, 1, 4)
  const torus = new TorusGeometry(1, .12, 8, 24)
  const crownGeometry = new BufferGeometry()
  crownGeometry.setAttribute('position', new Float32BufferAttribute([
    -.48, 2.15, 0, -.6, 2.6, 0, -.24, 2.42, 0, 0, 2.78, 0,
    .24, 2.42, 0, .6, 2.6, 0, .48, 2.15, 0, 0, 2.15, 0,
  ], 3))
  crownGeometry.setIndex([7, 1, 0, 7, 2, 1, 7, 3, 2, 7, 4, 3, 7, 5, 4, 7, 6, 5])
  crownGeometry.computeVertexNormals()
  function crown(parent: T.Object3D) {
    const g = group(parent)
    shape(crownGeometry, '#ffd34d', 0, 0, .33, 1, 1, 1, g)
    box('#e7a82c', 0, 2.18, 0, .98, .12, .66, g)
    for (const x of [-.32, 0, .32]) ball('#fff0b2', x, 2.25, .36, .05, .05, .03, g)
    bake(g)
    return g
  }
  const materials = new Map<string, T.MeshStandardMaterial>()
  function material(color: string) {
    let m = materials.get(color)
    if (!m) { m = new MeshStandardMaterial({ color, roughness: .7 }); materials.set(color, m) }
    return m
  }
  function shape(geometry: T.BufferGeometry, color: string, x: number, y: number, z: number, a: number, b: number, c: number, parent: T.Object3D = scene) {
    const mesh = new Mesh(geometry, material(color))
    mesh.position.set(x, y, z); mesh.scale.set(a, b, c)
    parent.add(mesh)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
  const ball = (color: string, x: number, y: number, z: number, a: number, b = a, c = a, parent: T.Object3D = scene) => shape(sphere, color, x, y, z, a, b, c, parent)
  const box = (color: string, x: number, y: number, z: number, a: number, b: number, c: number, parent: T.Object3D = scene) => shape(cube, color, x, y, z, a, b, c, parent)
  const disk = (color: string, x: number, y: number, z: number, a: number, b: number, parent: T.Object3D = scene) => shape(cylinder, color, x, y, z, a, b, a, parent)
  function group(parent: T.Object3D = scene) { const g = new Group(); parent.add(g); return g }
  function bake(parent: T.Object3D) {
    parent.updateWorldMatrix(true, true)
    const inverse = parent.matrixWorld.clone().invert()
    const sets = new Map<T.BufferGeometry, T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[]>()
    parent.traverse(node => {
      if (node instanceof Mesh && !(node instanceof InstancedMesh) && node.material instanceof MeshStandardMaterial) {
        const list = sets.get(node.geometry) ?? []
        list.push(node); sets.set(node.geometry, list)
      }
    })
    for (const [geometry, meshes] of sets) {
      const batch = new InstancedMesh(geometry, new MeshStandardMaterial({ roughness: .7 }), meshes.length)
      batch.castShadow = batch.receiveShadow = true
      meshes.forEach((mesh, i) => {
        batch.setMatrixAt(i, mesh.matrixWorld.clone().premultiply(inverse))
        batch.setColorAt(i, mesh.material.color)
        mesh.removeFromParent()
      })
      parent.add(batch)
    }
  }
  const shirts = ['#fa646c', '#36bad2', '#ffc64a', '#a881eb', '#55c2a0', '#ed8951']
  interface CharacterRig {
    legs: { hip: T.Group; knee: T.Group; ankle: T.Group }[]
    arms: { shoulder: T.Group; elbow: T.Group }[]
    x: number; z: number; distance: number; heading: number; moving: boolean; coarse: boolean; elder: boolean; offering: boolean
    dress?: (variant: number) => void
  }
  const characters = new WeakMap<T.Group, CharacterRig>()
  const characterPosition = new Vector3(), characterScale = new Vector3()
  const actors = new Set<T.Group>()
  const characterBatches = new Map<T.BufferGeometry, T.InstancedMesh<T.BufferGeometry, T.MeshStandardMaterial>>()
  const foregroundCharacters = new Map<T.BufferGeometry, T.InstancedMesh<T.BufferGeometry, T.MeshStandardMaterial>>()
  let foregroundFrame = -1
  const instance = new Group(), instanceColor = new Color()
  function batchCharacters() {
    for (const batches of [characterBatches, foregroundCharacters]) batches.forEach(batch => { batch.count = 0 })
    scene.updateMatrixWorld(true)
    for (const actor of actors) {
      let connected = false, visible = true
      for (let parent: T.Object3D | null = actor; parent; parent = parent.parent) {
        visible &&= parent.visible
        if (parent === scene) connected = true
      }
      if (!connected || !visible) continue
      const foreground = actor.userData.foreground === true
      const batches = foreground ? foregroundCharacters : characterBatches
      actor.traverse(node => {
        if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial) || node.material.transparent) return
        if (!node.visible && !node.userData.characterSource) return
        for (let parent = node.parent; parent && parent !== actor; parent = parent.parent) if (!parent.visible) return
        node.userData.characterSource = true; node.visible = false
        let batch = batches.get(node.geometry)
        if (!batch) {
          batch = new InstancedMesh(node.geometry, new MeshStandardMaterial({ roughness: .7 }), 2048)
          batch.count = 0
          batch.name = 'jointed-character-batch'; batch.frustumCulled = false
          batch.renderOrder = foreground ? 10 : 0
          if (foreground) batch.onBeforeRender = () => {
            if (foregroundFrame !== renderer.info.render.frame) {
              renderer.clearDepth()
              foregroundFrame = renderer.info.render.frame
            }
          }
          batch.castShadow = batch.receiveShadow = true; scene.add(batch)
          batches.set(node.geometry, batch)
        }
        const count = node instanceof InstancedMesh ? node.count : 1
        for (let i = 0; i < count; i++) {
          if (batch.count >= batch.instanceMatrix.count) throw new Error('Karakter görüntü sınırı aşıldı.')
          if (node instanceof InstancedMesh) {
            node.getMatrixAt(i, instance.matrix); instance.matrix.premultiply(node.matrixWorld)
            node.getColorAt(i, instanceColor)
          } else { instance.matrix.copy(node.matrixWorld); instanceColor.copy(node.material.color) }
          batch.setMatrixAt(batch.count, instance.matrix); batch.setColorAt(batch.count++, instanceColor)
        }
      })
    }
    for (const batches of [characterBatches, foregroundCharacters]) batches.forEach(batch => {
      batch.visible = batch.count > 0
      batch.instanceMatrix.addUpdateRange(0, batch.count * 16); batch.instanceMatrix.needsUpdate = true
      if (batch.instanceColor) {
        batch.instanceColor.addUpdateRange(0, batch.count * 3); batch.instanceColor.needsUpdate = true
      }
    })
  }
  function person(index = 0, elder = false, parent: T.Object3D = scene, offerRightHand = false) {
    const g = group(parent), skin = ['#f6bd92', '#b96f50', '#e3a276', '#81503f'][index % 4], shirt = shirts[index % shirts.length]
    if (elder) {
      const look = group(g); look.name = 'elder-look'
      let coat = '#a85168'
      const dress = (variant: number) => {
        if (look.userData.variant === variant) return
        look.traverse(node => {
          if (node instanceof InstancedMesh) {
            node.dispose()
            for (const value of Array.isArray(node.material) ? node.material : [node.material]) value.dispose()
          }
        })
        look.clear(); look.userData.variant = variant
        const previous = new Color(coat), next = ['#a85168', '#88634c', '#429c91', '#55845c', '#8357a1', '#376b94', '#a14d70', '#554f75'][variant % 8]
        coat = next
        const color = new Color(), replacement = new Color(next)
        g.traverse(node => {
          if (/^elder-(left|right)-(upper|lower)-leg$/.test(node.name)) node.visible = variant % 2 === 1
          if (!(node instanceof InstancedMesh)) return
          for (let i = 0; i < node.count; i++) {
            node.getColorAt(i, color)
            if (Math.abs(color.r - previous.r) + Math.abs(color.g - previous.g) + Math.abs(color.b - previous.b) < 1e-6)
              node.setColorAt(i, replacement)
          }
          if (node.instanceColor) node.instanceColor.needsUpdate = true
        })
        ball(coat, 0, 1.6, 0, .4, .62, .28, look)
        box(variant % 2 ? '#eee5c5' : '#f3d9b3', 0, 1.7, .27, .18, .8, .03, look)
        for (let i = 0; i < 3; i++) ball('#f2c56f', .17, 1.4 + i * .2, .28, .025, .025, .02, look)
        const hair = variant === 0 ? '#67504b' : variant === 4 ? '#6b3e37' : '#d6d2c7'
        ball(hair, 0, 2.67, -.13, .43, .3, .37, look)
        ball(skin, 0, 2.52, .06, .37, .4, .34, look)
        ball(hair, -.18, 2.8, -.02, .25, .1, .28, look)
        if (variant === 0 || variant === 4) {
          for (const s of [-1, 1]) ball(hair, s * .32, 2.51, -.06, .12, variant === 0 ? .24 : .17, .25, look)
        }
        for (const s of [-1, 1]) {
          ball('#5c3c39', s * .13, 2.57, .38, .026, .035, .02, look)
          ball('#8e665c', s * .13, 2.66, .35, .065, .018, .025, look).rotation.z = s * -.1
          ball('#eaa18a', s * .25, 2.45, .32, .065, .035, .02, look)
          if ([1, 4, 7].includes(variant)) shape(torus, '#99664c', s * .14, 2.57, .39, .1, .1, .1, look)
        }
        ball('#a05d55', 0, 2.35, .36, .09, .035, .02, look)
        ball('#fff1d2', 0, 2.37, .38, .075, .018, .015, look)
        bake(look)
        if (variant % 2 === 0) {
          const skirt = group(look); skirt.name = 'elder-skirt'
          shape(cone, coat, 0, .95, 0, .65, 1.5, .55, skirt); bake(skirt)
          if (variant === 0 || variant === 4) {
            const styledHair = group(look); styledHair.name = 'elder-hair'
            ball(hair, 0, 2.84, -.1, .44, .22, .37, styledHair)
            for (const s of [-1, 1]) {
              ball(hair, s * .29, 2.76, .2, .16, .12, .17, styledHair)
              if (variant === 0) ball(hair, s * .34, 2.45, -.04, .15, .47, .29, styledHair)
            }
            if (variant === 4) ball(hair, 0, 2.99, -.3, .25, .25, .22, styledHair)
            bake(styledHair)
          }
        }
        if (variant % 2) {
          const moustache = group(look); moustache.name = 'elder-moustache'
          for (const s of [-1, 1]) ball(variant === 3 || variant === 5 ? '#65524a' : '#d7d1be', s * .075, 2.42, .405, .095, .045, .035, moustache)
          if (variant === 1 || variant === 7) ball('#d7d1be', 0, 2.3, .3, .23, .15, .16, moustache)
          bake(moustache)
          const cap = group(look); cap.name = 'elder-cap'
          ball(variant === 3 ? '#d9bc75' : '#534e55', 0, 2.86, -.08, .44, .14, .36, cap)
          box(variant === 3 ? '#d9bc75' : '#534e55', 0, 2.8, .23, .7, .04, .35, cap); bake(cap)
        } else if (variant === 2 || variant === 6) {
          const scarf = group(look); scarf.name = 'elder-headscarf'
          const fabric = variant === 2 ? '#ece2ba' : '#a779a8'
          ball(fabric, 0, 2.63, -.21, .45, .46, .36, scarf)
          for (const s of [-1, 1]) ball(fabric, s * .31, 2.39, -.025, .14, .33, .22, scarf)
          ball(fabric, -.2, 2.12, .25, .12, .25, .08, scarf); bake(scarf)
        }
      }
      dress(index % 8)
      const legs = [1, -1].map(s => {
        const side = s === 1 ? 'left' : 'right'
        const hip = group(g); hip.name = `elder-${side}-leg`; hip.position.set(s * .18, .995, 0)
        const upper = group(hip); upper.name = `elder-${side}-upper-leg`; upper.visible = index % 2 === 1
        ball('#564653', 0, -.225, 0, .14, .25, .17, upper); bake(upper)
        const knee = group(hip); knee.name = `elder-${side}-knee`; knee.position.y = -.45
        const lower = group(knee); lower.name = `elder-${side}-lower-leg`; lower.visible = index % 2 === 1
        ball('#564653', 0, -.225, 0, .13, .25, .16, lower); bake(lower)
        const ankle = group(knee); ankle.name = `elder-${side}-foot`; ankle.position.y = -.45
        ball('#743c44', 0, 0, .1, .19, .12, .29, ankle); bake(ankle)
        return { hip, knee, ankle }
      })
      const sleeve = (arm: T.Group, from: number[], to: number[], width: number) => {
          const start = new Vector3(...from), end = new Vector3(...to)
          const center = start.clone().add(end).multiplyScalar(.5)
          const mesh = ball(coat, center.x, center.y, center.z, width, start.distanceTo(end) / 2 + .06, width, arm)
          mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), end.sub(start).normalize())
      }
      const arms = [1, -1].map(s => {
        const side = s === 1 ? 'left' : 'right'
        const shoulder = group(g); shoulder.name = `elder-${side}-arm`; shoulder.position.set(s * .38, 2.02, .02)
        const offering = s === -1 && offerRightHand
        const joint: [number, number, number] = offering ? [-.24, -.42, .2] : [s * .06, -.39, .035]
        sleeve(shoulder, [0, 0, 0], joint, .14); bake(shoulder)
        const elbow = group(shoulder); elbow.name = `elder-${side}-elbow`; elbow.position.set(...joint)
        sleeve(elbow, [0, 0, 0], offering ? [-.02, .06, .53] : [s * .06, -.39, .035], .12)
        if (offering) ball('#f3d9b3', -.02, .06, .53, .125, .1, .065, elbow)
        else ball(skin, s * .06, -.45, .055, .11, .14, .1, elbow)
        bake(elbow)
        if (offering) {
          // Facing +Z: anatomical right is -X. The offered hand stays fixed during input.
          const hand = group(elbow); hand.name = 'elder-offered-hand'; hand.position.set(-.02, .06, .66)
          ball(skin, 0, 0, 0, .15, .07, .2, hand).name = 'offered-palm'
          for (let i = 0; i < 4; i++) {
            const finger = ball(skin, -.105 + i * .07, -.035, .24 + (i === 1 || i === 2 ? .025 : 0), .039, .045, .14, hand)
            finger.rotation.x = .12
          }
          ball(skin, .155, -.035, .065, .065, .05, .11, hand).rotation.y = -.4
        }
        return { shoulder, elbow }
      })
      characters.set(g, { legs, arms, x: g.position.x, z: g.position.z, distance: 0, heading: 0, moving: false,
        coarse: false, elder: true, offering: offerRightHand, dress })
      actors.add(g)
      return g
    }
    ball('#423452', 0, .05, 0, .58, .04, .35, g)
    ball(shirt, 0, .94, 0, .39, .46, .28, g)
    ball(skin, 0, 1.68, .01, .47, .47, .41, g)
    ball(elder ? '#ece3d9' : '#473044', 0, 1.92, -.13, .48, .3, .39, g)
    ball(skin, 0, 1.62, .39, .09, .11, .1, g)
    for (const s of [-1, 1]) {
      ball('#352736', s * .17, 1.72, .388, .041, .055, .03, g)
      ball('#f0847b', s * .29, 1.56, .34, .075, .035, .025, g)
      if (elder) {
        const ring = shape(torus, '#876443', s * .18, 1.72, .41, .12, .12, .12, g)
        ring.rotation.x = .02
      }
    }
    ball('#9f534f', 0, 1.48, .389, .095, .03, .025, g)
    bake(g)
    g.name = `character-${index}`
    const legs = [1, -1].map(s => {
      const side = s === 1 ? 'left' : 'right'
      const hip = group(g); hip.name = `character-${side}-leg`; hip.position.set(s * .18, .805, 0)
      ball('#33415e', 0, -.175, 0, .14, .185, .16, hip); bake(hip)
      const knee = group(hip); knee.name = `character-${side}-knee`; knee.position.y = -.35
      ball('#33415e', 0, -.175, 0, .12, .185, .14, knee); bake(knee)
      const ankle = group(knee); ankle.name = `character-${side}-foot`; ankle.position.y = -.35
      ball('#fff1dc', 0, 0, .1, .17, .12, .26, ankle); bake(ankle)
      return { hip, knee, ankle }
    })
    const arms = [1, -1].map(s => {
      const side = s === 1 ? 'left' : 'right'
      const shoulder = group(g); shoulder.name = `character-${side}-arm`; shoulder.position.set(s * .39, 1.2, .02)
      ball(shirt, 0, -.15, 0, .14, .18, .15, shoulder); bake(shoulder)
      const elbow = group(shoulder); elbow.name = `character-${side}-elbow`; elbow.position.y = -.3
      ball(skin, 0, -.14, 0, .115, .16, .12, elbow)
      ball(skin, 0, -.3, .03, .13, .11, .14, elbow); bake(elbow)
      return { shoulder, elbow }
    })
    characters.set(g, { legs, arms, x: g.position.x, z: g.position.z, distance: 0, heading: 0, moving: false,
      coarse: false, elder: false, offering: false })
    actors.add(g)
    return g
  }
  function animateCharacter(actor: T.Group, action: CharacterAction, time: number, dt: number, focused = false) {
    const rig = characters.get(actor)
    if (!rig) throw new Error('Bu karakterin eklemli hareket modeli yok.')
    const coarse = quality === 2 && !focused
    if (coarse !== rig.coarse) {
      actor.traverse(node => {
        if (node instanceof Mesh && (node.geometry === sphere || node.geometry === sphereLow)) node.geometry = coarse ? sphereLow : sphere
      })
      rig.coarse = coarse
    }
    actor.getWorldPosition(characterPosition); actor.getWorldScale(characterScale)
    const dx = characterPosition.x - rig.x, dz = characterPosition.z - rig.z
    const moving = action === 'walk' || action === 'run' || action === 'carry' && Math.hypot(dx, dz) > .0001
    const stride = action === 'run' ? .64 : .56
    if (moving && rig.moving) rig.distance += Math.hypot(dx, dz) / characterScale.x
    else if (!moving || !rig.moving) rig.distance = 0
    rig.x = characterPosition.x; rig.z = characterPosition.z; rig.moving = moving
    if (moving) {
      if (Math.hypot(dx, dz) > .001) rig.heading = Math.atan2(dx, dz)
      const difference = rig.heading - actor.rotation.y
      actor.rotation.y += Math.atan2(Math.sin(difference), Math.cos(difference)) * Math.min(1, dt * 14)
    } else if (action === 'clap' || action === 'wave') actor.rotation.y *= Math.max(0, 1 - dt * 8)
    rig.legs.forEach(({ hip, knee, ankle }, i) => {
      const step = moving && !reducedMotion ? groundedStep(rig.distance + i * stride / 2, stride) : { z: 0, y: 0 }
      const sitting = action === 'sit'
      hip.position.y = (rig.elder ? .995 : .805) - (action === 'run' ? .01 : 0)
      const scale = rig.elder ? .45 / .35 : 1
      const pose = legAngles((sitting ? .34 : step.z) / scale, (sitting ? .455 : .12 + step.y) / scale, hip.position.y / scale)
      hip.rotation.x = pose.upper; knee.rotation.x = pose.knee; ankle.rotation.x = pose.ankle
    })
    rig.arms.forEach(({ shoulder, elbow }, i) => {
      if (rig.offering) {
        shoulder.rotation.set(i === 0 && !reducedMotion ? Math.sin(time * 1.5) * .012 : 0, 0, 0)
        elbow.rotation.set(0, 0, 0)
        return
      }
      const s = i === 0 ? 1 : -1
      const cycle = reducedMotion ? 0 : Math.sin(rig.distance / stride * Math.PI * 2 + i * Math.PI)
      shoulder.rotation.set(moving ? cycle * (action === 'run' ? .7 : .48) : Math.sin(time * 1.5 + i) * .035, 0, s * .12)
      elbow.rotation.set(-.18 - (moving ? Math.abs(cycle) * .4 : 0), 0, 0)
      if (action === 'wave' && i === 1) {
        shoulder.rotation.set(-.3, 0, -2.55); elbow.rotation.x = .6 + (reducedMotion ? 0 : Math.sin(time * 7) * .3)
      } else if (action === 'clap') {
        shoulder.rotation.set(-1.25, 0, -s * (.58 + (reducedMotion ? 0 : Math.sin(time * 7) * .16))); elbow.rotation.x = -1.15
      } else if (action === 'hug') {
        shoulder.rotation.set(-1.1, 0, -s * .58); elbow.rotation.x = -.8
      } else if (action === 'carry') {
        shoulder.rotation.set(-.8, 0, s * .1); elbow.rotation.x = -1.25
      } else if (action === 'sit') {
        shoulder.rotation.set(-.2, 0, 0); elbow.rotation.x = -.4
      } else if (i === 0 && actor.getObjectByName('character-carried-bag')?.visible) {
        shoulder.rotation.set(-.05, 0, .12); elbow.rotation.x = -.5
      }
    })
  }
  function dressElder(actor: T.Group, variant: number) {
    const rig = characters.get(actor)
    if (!rig?.dress) throw new Error('Bu karakterin büyükler için görünüm modeli yok.')
    rig.dress(variant)
  }
  function tree(x: number, z: number, size = 1, parent: T.Object3D = scene) {
    const g = group(parent); g.position.set(x, 0, z); g.scale.setScalar(size)
    disk('#9e7251', 0, .8, 0, .18, 1.6, g)
    for (const [dx, dy] of [[-.35, 0], [.35, .2], [0, .7]]) ball('#4b9d65', dx, 1.9 + dy, 0, .9, 1, .8, g)
    return g
  }
  function house(index: number, x: number, z: number, parent: T.Object3D = scene) {
    const g = group(parent); g.position.set(x, 0, z)
    const color = ['#f4bd51', '#e77875', '#62bec4', '#b28cd2', '#ef9d59', '#83b96c', '#ed95ac', '#8caddb', '#d6a86a', '#bfc35b', '#b77991', '#69b99c', '#dd8b62', '#bda2e3', '#e9b65b', '#77b9c9'][index % 16]
    box('#9c826a', 0, .12, .15, 3.6, .25, 2.8, g)
    box(color, 0, 1.25, 0, 3.1, 2.5, 2.2, g)
    const roof = ['#ba5263', '#5d7ca6', '#ad6658', '#7772a5'][index % 4]
    if (index % 4 === 1) {
      box(roof, 0, 2.65, 0, 3.65, .35, 2.8, g)
      box('#f3d9b2', 0, 2.95, -.95, 3.1, .45, .2, g)
      box('#f3d9b2', -1.45, 2.95, 0, .2, .45, 2.1, g)
    } else if (index % 4 === 2) {
      const shed = box(roof, 0, 2.85, 0, 3.75, .3, 2.9, g); shed.rotation.x = .18
    } else shape(cone, roof, 0, 3.05, 0, 2.65, 1.4, 2.2, g).rotation.y = Math.PI / 4
    box('#f9efce', 0, .8, 1.16, .95, 1.65, .15, g)
    box(['#5c687e', '#807385', '#458779', '#ab6754'][index % 4], 0, .74, 1.26, .67, 1.42, .08, g)
    ball('#ffd57e', .22, .76, 1.33, .045, .045, .035, g)
    for (const s of [-1, 1]) {
      box('#fff0d7', s, 1.55, 1.15, .65, .8, .13, g)
      box('#76b9ce', s, 1.55, 1.23, .43, .58, .06, g)
      box('#fff0d7', s, 1.55, 1.29, .04, .58, .025, g)
      box('#d57c6b', s, 1.06, 1.38, .82, .18, .28, g)
      for (let j = 0; j < 3; j++) ball('#f3c752', s - .23 + j * .23, 1.23, 1.4, .11, .14, .09, g)
    }
    box('#ddbb96', .85, 3.35, -.25, .48, 1, .5, g)
    return g
  }
  function gift(index: number, parent: T.Object3D = scene) {
    const g = group(parent), color = shirts[index % shirts.length]
    box(color, 0, .4, 0, .85, .75, .7, g)
    box('#ffedb7', 0, .43, .01, .13, .83, .74, g)
    box('#fff0ba', 0, .8, 0, .94, .13, .78, g)
    for (const s of [-1, 1]) ball('#ffe5a0', s * .14, .94, 0, .2, .11, .1, g)
    bake(g); return g
  }
  function dish(index: number, parent: T.Object3D = scene) {
    const g = group(parent)
    disk('#e4e6ed', 0, .12, 0, .62, .18, g)
    disk('#fff9dc', 0, .22, 0, .53, .08, g)
    const course = index % 4
    if (course === 0) disk(index ? '#e26436' : '#ecb74b', 0, .29, 0, .44, .1, g)
    else if (course === 1) {
      for (let j = 0; j < 6; j++) ball('#bdc780', Math.cos(j) * .25, .37, Math.sin(j) * .25, .18, .13, .17, g)
    } else if (course === 2) {
      for (let j = 0; j < 4; j++) box(index ? '#ce8650' : '#f0d195', (j % 2 - .5) * .37, .36, (Math.floor(j / 2) - .5) * .3, .32, .2, .25, g)
    } else {
      for (let j = 0; j < 3; j++) ball('#a35c35', (j - 1) * .27, .39, 0, .15, .14, .33, g)
      ball('#da6541', .25, .42, .29, .14, .1, .1, g)
    }
    bake(g); return g
  }
  interface Anchor { object: T.Object3D; node: HTMLElement; dy: number }
  const anchors: Anchor[] = []
  function label(object: T.Object3D, text: string, className = '', dy = 0) {
    const node = el('span', text, `world-label ${className}`)
    labels.append(node); anchors.push({ object, node, dy }); return node
  }
  function target(object: T.Object3D, name: string, click: () => void, className = '', dy = 0) {
    const node = button('', click, `world-target ${className}`)
    node.setAttribute('aria-label', name)
    labels.append(node); anchors.push({ object, node, dy }); return node
  }
  function removeObject(object: T.Object3D) {
    const removed = new Set<T.Object3D>(), sharedMaterials = new Set<T.Material>(materials.values())
    object.traverse(node => {
      removed.add(node)
      if (node instanceof Group) actors.delete(node)
      if (node instanceof InstancedMesh) node.dispose()
      if (node instanceof Mesh) {
        for (const value of Array.isArray(node.material) ? node.material : [node.material]) {
          if (!sharedMaterials.has(value)) value.dispose()
        }
      }
    })
    for (let i = anchors.length - 1; i >= 0; i--) if (removed.has(anchors[i].object)) {
      anchors[i].node.remove(); anchors.splice(i, 1)
    }
    object.removeFromParent()
  }
  const callbacks: ((time: number, dt: number) => void)[] = []
  let last = 0
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let reducedMotion = reduced.matches
  const motionChanged = (event: MediaQueryListEvent) => { reducedMotion = event.matches }
  reduced.addEventListener('change', motionChanged)
  const sound = createGameSound(root, theme), effects = createSceneEffects({
    InstancedMesh, MeshStandardMaterial, MeshBasicMaterial, BoxGeometry, SphereGeometry, Group, Color, Vector3,
  }, scene, camera)
  const pointers = new Set<number>()
  const pointerDown = (event: PointerEvent) => { pointers.add(event.pointerId) }
  const pointerUp = (event: PointerEvent) => { pointers.delete(event.pointerId) }
  root.addEventListener('pointerdown', pointerDown, true)
  window.addEventListener('pointerup', pointerUp)
  window.addEventListener('pointercancel', pointerUp)
  let quality: 0 | 1 | 2 = 0, frameCount = 0, fastFrames = 0, averageFrame = 1000 / 60
  let frameHandle = 0, disposed = false
  let width = 0, height = 0
  const phoneQuery = matchMedia('(max-width: 600px) and (pointer: coarse)')
  let viewport = { width: 0, height: 0, phone: false, compact: false, safeTop: 0, safeBottom: 0 }
  const point = new Vector3()
  const direction = new Vector3()
  function place(object: T.Object3D, x: number, y: number) {
    object.getWorldPosition(point)
    const level = point.y
    camera.updateMatrixWorld()
    point.set(x / 50 - 1, 1 - y / 50, 0).unproject(camera)
    camera.getWorldDirection(direction)
    point.addScaledVector(direction, (level - point.y) / direction.y)
    object.parent?.worldToLocal(point)
    object.position.copy(point)
  }
  function render(time: number) {
    if (!canvas.isConnected) { dispose(); return }
    if (document.hidden) return
    const rect = root.getBoundingClientRect()
    const phone = phoneQuery.matches && !root.closest('.is-capture')
    const style = getComputedStyle(root)
    viewport = { width: rect.width, height: rect.height, phone, compact: phone && rect.height < 740,
      safeTop: parseFloat(style.getPropertyValue('--safe-top')) || 0,
      safeBottom: parseFloat(style.getPropertyValue('--safe-bottom')) || 0 }
    if (rect.width !== width || rect.height !== height) {
      width = rect.width; height = rect.height
      renderer.setSize(width, height, false)
      camera.top = Math.max(phone ? 160 / 9 : 0, 10 * height / Math.max(1, width))
      camera.bottom = -camera.top
      camera.right = camera.top * width / Math.max(1, height); camera.left = -camera.right
      camera.updateProjectionMatrix()
    }
    const milliseconds = last ? time - last : 1000 / 60
    const dt = Math.min(.05, milliseconds / 1000); last = time
    if (milliseconds > 0) averageFrame = averageFrame * .9 + Math.min(milliseconds, 250) * .1
    fastFrames = averageFrame < 18 ? fastFrames + 1 : 0
    if (++frameCount % 60 === 0) {
      const next = qualityForFrame(quality, averageFrame, fastFrames)
      if (next !== quality) {
        quality = next; fastFrames = 0
        renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 2 ? .8 : quality === 1 ? 1.1 : 1.5))
        renderer.shadowMap.enabled = quality < 2
        warm.shadow.mapSize.set(quality === 0 ? 1024 : 512, quality === 0 ? 1024 : 512)
        warm.shadow.map?.dispose(); warm.shadow.map = null
      }
    }
    for (const callback of callbacks) callback(reducedMotion ? 0 : time / 1000, dt)
    batchCharacters()
    effects.frame(time / 1000, quality, reducedMotion)
    const namePositions: { x: number; y: number; width: number }[] = []
    for (const anchor of anchors) {
      anchor.object.getWorldPosition(point); point.y += anchor.dy; point.project(camera)
      const x = (point.x + 1) * width / 2
      let y = (1 - point.y) * height / 2
      if (anchor.node.classList.contains('player-name') && !anchor.node.hidden) {
        const labelWidth = Math.max(50, (anchor.node.textContent?.length ?? 0) * width * .014 + 18)
        for (let attempt = 0; attempt < 8; attempt++) {
          if (!namePositions.some(p => Math.abs(p.x - x) < (p.width + labelWidth) / 2 + 3 && Math.abs(p.y - y) < 22)) break
          y -= 24
        }
        namePositions.push({ x, y, width: labelWidth })
      }
      anchor.node.style.left = `${x / Math.max(1, width) * 100}%`
      anchor.node.style.top = `${y / Math.max(1, height) * 100}%`
    }
    renderer.render(scene, camera)
    frameHandle = requestAnimationFrame(render)
  }
  const visibilityChanged = () => {
    if (!canvas.isConnected) { dispose(); return }
    cancelAnimationFrame(frameHandle)
    void sound.visibility(document.hidden).catch(error => console.warn('Seasonal audio visibility failed', error))
    if (!document.hidden && !disposed) { last = performance.now(); frameHandle = requestAnimationFrame(render) }
  }
  document.addEventListener('visibilitychange', visibilityChanged)
  function dispose() {
    if (disposed) return
    disposed = true; cancelAnimationFrame(frameHandle)
    document.removeEventListener('visibilitychange', visibilityChanged)
    reduced.removeEventListener('change', motionChanged)
    root.removeEventListener('pointerdown', pointerDown, true)
    window.removeEventListener('pointerup', pointerUp); window.removeEventListener('pointercancel', pointerUp)
    const geometries = new Set<T.BufferGeometry>([sphere, sphereLow, cube, cylinder, cone, torus])
    const usedMaterials = new Set<T.Material>(materials.values())
    scene.traverse(node => {
      if (node instanceof InstancedMesh) node.dispose()
      if (node instanceof Mesh) {
        geometries.add(node.geometry)
        for (const value of Array.isArray(node.material) ? node.material : [node.material]) usedMaterials.add(value)
      }
    })
    geometries.forEach(value => value.dispose()); usedMaterials.forEach(value => value.dispose())
    sound.dispose(); renderer.dispose()
  }
  frameHandle = requestAnimationFrame(render)
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    worldError(root, new Error('WebGL görüntü bağlamı kayboldu.'))
  })
  return { scene, camera, canvas, renderer, labels, group, ball, box, disk, person, animateCharacter, dressElder, crown, removeObject, tree, house, gift, dish, bake, label, target, place,
    sound: sound.play, soundControl: sound.control, celebrateAt: effects.celebrateAt, wind: effects.wind,
    get interacting() { return pointers.size > 0 || document.activeElement instanceof HTMLElement
      && root.contains(document.activeElement) && document.activeElement.getClientRects().length > 0
      && document.activeElement.matches('.world-target:not(:disabled)') },
    get stats() { return { quality, frameMs: averageFrame, calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures } },
    get viewport() { return viewport },
    frame(callback: (time: number, dt: number) => void) { callbacks.push(callback) },
    get reducedMotion() { return reducedMotion } }
}

export function worldError(root: HTMLElement, error: unknown) {
  console.error('Seasonal scene unavailable', error)
  const notice = el('div', '', 'world-unavailable')
  notice.setAttribute('role', 'alert')
  notice.append(el('h2', '3B görünüm açılamadı'), el('p', 'Tarayıcında WebGL ve donanım hızlandırmayı açıp yeniden dene. Güncel Chrome, Edge veya Safari kullanabilirsin.'),
    button('Yeniden dene', () => location.reload(), 'primary-action'))
  root.append(notice)
  root.dispatchEvent(new CustomEvent('world-error', { bubbles: true }))
}

export function icon(name: 'people' | 'plate' | 'set' | 'clock' | 'gift' | 'heart' | 'flag' | 'share' | 'bag' | 'close' | 'check' | 'tea') {
  const paths = {
    people: '<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 5"/>',
    plate: '<circle cx="13" cy="12" r="8"/><circle cx="13" cy="12" r="4"/><path d="M2 3v6m-2-6v4a2 2 0 0 0 4 0V3M2 9v12"/>',
    set: '<circle cx="6" cy="6" r="4"/><circle cx="18" cy="6" r="4"/><circle cx="6" cy="18" r="4"/><circle cx="18" cy="18" r="4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    gift: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M3 6h18v5H3zM12 6v15"/><path d="M12 6C2 7 6-3 12 6c6-9 10 1 0 0"/>',
    heart: '<path d="M12 21 3 12C-3 4 7-1 12 6c5-7 15-2 9 6z"/>',
    flag: '<path d="M5 22V3m0 0c5-4 9 4 15 0v11c-6 4-10-4-15 0"/>',
    share: '<path d="M12 16V3m-5 5 5-5 5 5M5 13v8h14v-8"/>',
    bag: '<path d="M7 6h10l4 13c-4 3-14 3-18 0L7 6zM9 6 7 2h10l-2 4"/><path d="M10 14h4"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    check: '<path d="m5 12 5 5L20 6"/>',
    tea: '<path d="M5 8h12l-2 12H7L5 8zm12 2c8-1 5 8-1 6M9 2v3m5-3v3"/>',
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
}
