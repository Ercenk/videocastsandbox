import type * as T from 'three'
import { button, el } from './seasonal-client.ts'

export type World = Awaited<ReturnType<typeof createWorld>>
export type Theme = 'bayram' | 'sila' | 'iftar'

export async function createWorld(root: HTMLElement, theme: Theme) {
  const { WebGLRenderer, SRGBColorSpace, PCFSoftShadowMap, Scene, OrthographicCamera, DirectionalLight, AmbientLight,
    SphereGeometry, BoxGeometry, CylinderGeometry, ConeGeometry, TorusGeometry, MeshStandardMaterial, Mesh, Group, InstancedMesh, Vector3 } = await import('three')
  const canvas = el('canvas', '', 'world-canvas')
  canvas.setAttribute('aria-label', theme === 'bayram' ? 'Renkli evlerle bayram mahallesi' : theme === 'sila' ? 'Memlekete uzanan üç şeritli yol' : 'Komşularla akşam sofrası')
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
  renderer.outputColorSpace = SRGBColorSpace
  renderer.setClearColor(0x000000, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  root.append(canvas)
  const labels = el('div', '', 'world-labels')
  root.append(labels)
  const scene = new Scene()
  const camera = new OrthographicCamera(-10, 10, 19, -19, .1, 200)
  camera.position.set(0, 25, 30)
  camera.lookAt(0, 0, 0)
  const warm = new DirectionalLight(theme === 'iftar' ? '#ffc06f' : '#fff1cb', 3.1)
  warm.position.set(-12, 24, 16)
  warm.castShadow = true
  warm.shadow.mapSize.set(1024, 1024)
  Object.assign(warm.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 1, far: 100 })
  warm.shadow.normalBias = .05
  const rim = new DirectionalLight(theme === 'sila' ? '#7edcff' : '#f5a8e8', 2)
  rim.position.set(12, 10, -12)
  scene.add(new AmbientLight('#e3e3ff', .85), warm, rim)
  const sphere = new SphereGeometry(1, 16, 12)
  const cube = new BoxGeometry(1, 1, 1)
  const cylinder = new CylinderGeometry(1, 1, 1, 20)
  const cone = new ConeGeometry(1, 1, 4)
  const torus = new TorusGeometry(1, .12, 8, 24)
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
  function person(index = 0, elder = false, parent: T.Object3D = scene, offerRightHand = false) {
    const g = group(parent), skin = ['#f6bd92', '#b96f50', '#e3a276', '#81503f'][index % 4], shirt = shirts[index % shirts.length]
    if (elder) {
      for (const s of [-1, 1]) {
        ball('#564653', s * .18, .57, 0, .14, .48, .17, g)
        ball('#743c44', s * .18, .14, .1, .19, .12, .29, g)
        if (!offerRightHand) {
          ball('#a85168', s * .43, 1.65, 0, .14, .48, .16, g).rotation.z = s * .18
          ball(skin, s * .5, 1.21, .09, .12, .15, .12, g)
        }
      }
      ball('#a85168', 0, 1.6, 0, .4, .62, .28, g)
      box('#f3d9b3', 0, 1.7, .27, .18, .8, .03, g)
      for (let i = 0; i < 3; i++) ball('#f2c56f', .17, 1.4 + i * .2, .28, .025, .025, .02, g)
      ball('#e5dfd1', 0, 2.61, -.13, .43, .43, .37, g)
      ball(skin, 0, 2.52, .06, .37, .4, .34, g)
      ball('#e5dfd1', -.18, 2.82, -.02, .25, .12, .28, g)
      ball('#e5dfd1', .25, 2.9, -.24, .18, .19, .18, g)
      for (const s of [-1, 1]) {
        ball('#5c3c39', s * .13, 2.57, .38, .026, .035, .02, g)
        ball('#8e665c', s * .13, 2.66, .35, .065, .018, .025, g).rotation.z = s * -.1
        ball('#eaa18a', s * .25, 2.45, .32, .065, .035, .02, g)
        shape(torus, '#99664c', s * .14, 2.57, .39, .1, .1, .1, g)
      }
      ball('#a05d55', 0, 2.35, .36, .09, .035, .02, g)
      ball('#fff1d2', 0, 2.37, .38, .075, .018, .015, g)
      bake(g)
      if (offerRightHand) {
        // Facing +Z: anatomical right is -X. Sleeve segments meet at the elbow.
        const sleeve = (arm: T.Group, from: number[], to: number[], width: number) => {
          const start = new Vector3(...from), end = new Vector3(...to)
          const center = start.clone().add(end).multiplyScalar(.5)
          const mesh = ball('#a85168', center.x, center.y, center.z, width, start.distanceTo(end) / 2 + .06, width, arm)
          mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), end.sub(start).normalize())
        }
        const right = group(g); right.name = 'elder-right-arm'; right.position.set(-.38, 2.02, .02)
        sleeve(right, [0, 0, 0], [-.24, -.42, .2], .14)
        sleeve(right, [-.24, -.42, .2], [-.26, -.36, .73], .12)
        ball('#f3d9b3', -.26, -.36, .73, .125, .1, .065, right)
        bake(right)
        const hand = group(right); hand.name = 'elder-offered-hand'; hand.position.set(-.26, -.36, .86)
        ball(skin, 0, 0, 0, .15, .07, .2, hand).name = 'offered-palm'
        for (let i = 0; i < 4; i++) {
          const finger = ball(skin, -.105 + i * .07, -.035, .24 + (i === 1 || i === 2 ? .025 : 0), .039, .045, .14, hand)
          finger.rotation.x = .12
        }
        ball(skin, .155, -.035, .065, .065, .05, .11, hand).rotation.y = -.4
        const left = group(g); left.name = 'elder-left-arm'; left.position.set(.38, 2.02, .02)
        sleeve(left, [0, 0, 0], [.12, -.78, .07], .14)
        ball(skin, .12, -.84, .09, .11, .14, .1, left)
        bake(left)
      }
      return g
    }
    ball('#423452', 0, .05, 0, .58, .04, .35, g)
    for (const s of [-1, 1]) {
      ball('#33415e', s * .18, .4, 0, .14, .35, .16, g)
      ball('#fff1dc', s * .18, .13, .12, .17, .12, .26, g)
      const arm = ball(shirt, s * .43, 1.01, .02, .14, .36, .15, g); arm.rotation.z = s * .24
      ball(skin, s * .5, .76, .07, .14, .14, .15, g)
    }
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
    return g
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
  const callbacks: ((time: number, dt: number) => void)[] = []
  let last = 0
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let reducedMotion = reduced.matches
  reduced.addEventListener('change', event => { reducedMotion = event.matches })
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
    requestAnimationFrame(render)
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
    const dt = Math.min(.05, (time - last) / 1000); last = time
    for (const callback of callbacks) callback(reducedMotion ? 0 : time / 1000, dt)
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
  }
  requestAnimationFrame(render)
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    worldError(root, new Error('WebGL görüntü bağlamı kayboldu.'))
  })
  return { scene, camera, canvas, renderer, labels, group, ball, box, disk, person, tree, house, gift, dish, bake, label, target, place,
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
