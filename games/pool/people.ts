import {
  AmbientLight, Color, DirectionalLight, InstancedMesh, MeshStandardMaterial,
  Object3D, OrthographicCamera, Scene, SphereGeometry, TorusGeometry, WebGLRenderer,
} from 'three'
import { meta } from './shared.ts'

const { capacity } = meta

const skins = ['#ffb887', '#ad5d40', '#f39763', '#733e38', '#e78a58', '#ffceb0']
const shirts = ['#ff387e', '#ffb323', '#884bfb', '#00cda0', '#ff6840', '#26c7ff']
const hair = ['#381b32', '#462b35', '#241c38', '#fc9540', '#5a2931', '#291a39']

export interface Pose {
  x: number
  y: number
  scale: number
  index: number
  swimming: boolean
  vip: boolean
  dj: boolean
  splash: boolean
  walking: boolean
}

export function createPeople() {
  const canvas = document.querySelector<HTMLCanvasElement>('#people')!
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  const scene = new Scene()
  const camera = new OrthographicCamera(0, 1080, 1920, 0, 1, 8000)
  camera.position.z = 5000
  const sunlight = new DirectionalLight('#fff3cc', 2.3)
  sunlight.position.set(-4, 7, 4)
  const rim = new DirectionalLight('#ff76dc', 3.7)
  rim.position.set(6, 4, -5)
  const fill = new DirectionalLight('#77daff', 1.4)
  fill.position.set(0, -3, 2)
  scene.add(new AmbientLight('#ffe5ff', 1.28), sunlight, rim, fill)

  // Share geometry across every articulated body to keep a full crowd to two draws.
  const material = new MeshStandardMaterial({ roughness: .57 })
  const balls = new InstancedMesh(new SphereGeometry(1, 14, 10), material, (capacity + 1) * 40)
  const rings = new InstancedMesh(new TorusGeometry(1, .26, 10, 36), material, capacity + 1)
  balls.frustumCulled = rings.frustumCulled = false
  scene.add(balls, rings)
  const root = new Object3D()
  const part = new Object3D()
  const color = new Color()
  function shape(tint: string, x: number, y: number, z: number, w: number, h: number, d: number,
    tilt = 0, batch: InstancedMesh = balls) {
    part.position.set(x, y, z)
    part.scale.set(w, h, d)
    part.rotation.set(batch === rings ? Math.PI / 2 : 0, 0, tilt)
    part.updateMatrix()
    part.matrix.premultiply(root.matrix)
    batch.setMatrixAt(batch.count, part.matrix)
    batch.setColorAt(batch.count++, color.set(tint))
  }

  return (poses: Pose[], time: number) => {
    balls.count = rings.count = 0
    for (const p of poses) {
      const i = p.index
      const skin = skins[i % skins.length], shirt = shirts[i % shirts.length], cut = hair[i % hair.length]
      const beat = Math.sin(time * 6.28 + i * 4)
      const lift = p.swimming ? -50 + beat * 4 : Math.abs(beat) * 7
      root.position.set(p.x, 1920 - p.y + lift * p.scale, p.y)
      root.scale.setScalar(p.scale)
      root.rotation.set(.27, Math.sin(time * 1.7 + i * 2) * .36, beat * .055)
      root.updateMatrix()
      if (p.swimming) {
        shape(p.vip ? '#ffc21a' : ['#fa4486', '#846bff', '#fff7da'][i % 3], 0, 48, 0, 57, 57, 64, 0, rings)
      } else {
        shape('#332151', 0, -lift, 0, 51, 2, 35)
      }
      for (const s of [-1, 1]) {
        if (!p.swimming) {
          const step = p.walking ? s * Math.sin(time * 13) * 14 : 0
          shape(skin, s * 14, 28, step, 10, 22, 10)
          shape('#f7f1ff', s * 16, 9, step + 6, 14, 10, 19)
          shape('#362956', s * 13, 45, 0, 15, 17, 15)
        }
        const raised = p.splash || p.dj || i % 3 === 1 && s === 1
        const angle = raised ? 2.2 + beat * .52 : .57 + beat * .39
        const dx = s * Math.sin(angle), dy = -Math.cos(angle)
        shape(skin, s * 24 + dx * 17, 78 + dy * 17, 9, 10, 24, 10, s * angle)
        shape(skin, s * 24 + dx * 37, 78 + dy * 37, 12, 11, 12, 11)
      }
      shape(shirt, 0, 69, 0, 31, 32, 22)
      shape('#ffefd9', 0, 77, 20, 9, 9, 3)
      shape(skin, 0, 121, 0, 42, 40, 37)
      shape(cut, 0, 139, -10, 45, 36, 39)
      shape(cut, -14, 147, 19, 30, 15, 19, .23)
      if (i % 3 === 0) shape(cut, 12, 168, -18, 25, 22, 24)
      if (i % 3 === 1) {
        shape(shirt, 0, 146, 0, 46, 28, 43)
        shape(shirt, 9, 141, 38, 45, 6, 27, -.09)
      }
      const shades = p.dj || i % 2 === 0
      if (shades) shape('#231b43', 0, 124, 35, 18, 4, 4)
      for (const s of [-1, 1]) {
        shape(p.dj ? '#d365fa' : skin, 41 * s, 120, 0, p.dj ? 13 : 7, p.dj ? 23 : 10, 12)
        shape('#201932', s * 17, 121, 34, shades ? 18 : 5, shades ? 14 : 8, 5)
        shape('#c9faff', s * 17 - 3, 125, 39, 2, shades ? 6 : 2, 1, -.6)
        shape('#f17173', s * 23, 107, 28, 6, 3, 3)
      }
      shape('#55283b', 0, 105, 34, 8, 5, 2)
      shape('#fff1e5', 0, 107, 36, 7, 2, 1)
    }
    for (const batch of [balls, rings]) {
      batch.instanceMatrix.needsUpdate = true
      if (batch.instanceColor) batch.instanceColor.needsUpdate = true
    }
    renderer.render(scene, camera)
  }
}
