import type * as T from 'three'
import { button, el } from './seasonal-client.ts'

export type SoundCue = 'doorbell' | 'sizzle' | 'horn' | 'pickup' | 'win'

export function createGameSound(root: HTMLElement, theme: string) {
  let audio: AudioContext | undefined
  let enabled = false
  const control = button('Sesi aç', () => {
    void toggle().catch(error => {
      enabled = false; update()
      console.warn('Seasonal audio unavailable', error)
      root.dispatchEvent(new CustomEvent('game-feedback', { bubbles: true,
        detail: { target: control, message: 'Ses açılamadı. Oyuna sessiz devam edebilirsin.' } }))
    })
  }, 'world-sound')
  control.setAttribute('aria-pressed', 'false')
  control.setAttribute('aria-description', 'Oyun sesleri başlangıçta kapalıdır.')
  const app = root.closest('.seasonal-app') ?? root
  const dock = el('nav', '', 'world-audio')
  dock.setAttribute('aria-label', 'Oyun sesleri')
  app.append(dock)
  dock.append(control)
  if (!globalThis.AudioContext) {
    control.disabled = true; control.setAttribute('aria-description', 'Bu tarayıcı oyun seslerini desteklemiyor.')
  }
  function update() { control.textContent = enabled ? 'Sesi kapat' : 'Sesi aç'; control.setAttribute('aria-pressed', String(enabled)) }
  async function toggle() {
    if (enabled) { enabled = false; await audio?.suspend(); update(); return }
    audio ??= new AudioContext()
    await audio.resume(); enabled = true; update()
  }
  const notes: Record<SoundCue, readonly [number, number, number][]> = {
    doorbell: [[784, 0, .18], [523, .16, .25]],
    sizzle: [[1300, 0, .08], [1700, .07, .08]],
    horn: [[220, 0, .2], [330, 0, .2]],
    pickup: [[1175, 0, .09], [1568, .08, .13]],
    win: [[523, 0, .18], [659, .16, .18], [784, .32, .18], [1047, .48, .32]],
  }
  function play(cue: SoundCue) {
    if (!enabled || !audio || audio.state !== 'running' || document.hidden) return
    for (const [frequency, delay, duration] of notes[cue]) {
      const oscillator = audio.createOscillator(), gain = audio.createGain()
      const start = audio.currentTime + delay
      oscillator.type = cue === 'horn' ? 'triangle' : cue === 'sizzle' ? 'sawtooth' : 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(cue === 'sizzle' ? .012 : .035, start + .01)
      gain.gain.exponentialRampToValueAtTime(.0001, start + duration)
      oscillator.connect(gain); gain.connect(audio.destination)
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
      oscillator.start(start); oscillator.stop(start + duration + .02)
    }
  }
  async function visibility(hidden: boolean) { if (audio && enabled) await (hidden ? audio.suspend() : audio.resume()) }
  function dispose() {
    dock.remove()
    void audio?.close().catch(error => console.warn('Seasonal audio cleanup failed', error))
  }
  return { control, play, visibility, dispose }
}

export function createSceneEffects(three: Pick<typeof T, 'InstancedMesh' | 'MeshStandardMaterial' | 'MeshBasicMaterial'
  | 'BoxGeometry' | 'SphereGeometry' | 'Group' | 'Color' | 'Vector3'>, scene: T.Scene, camera: T.OrthographicCamera) {
  const { InstancedMesh, MeshStandardMaterial, MeshBasicMaterial, BoxGeometry, SphereGeometry, Group, Color, Vector3 } = three
  const confetti = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }), 192)
  const fireworks = new InstancedMesh(new SphereGeometry(1, 6, 4), new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }), 128)
  confetti.renderOrder = 2; fireworks.renderOrder = 1
  confetti.name = 'celebration-confetti'; fireworks.name = 'celebration-fireworks'
  confetti.frustumCulled = fireworks.frustumCulled = false
  confetti.visible = fireworks.visible = false
  const palette = ['#ffd34d', '#ef6296', '#69cce0', '#a0df9a', '#bca3fa']
  for (const batch of [confetti, fireworks]) {
    for (let i = 0; i < batch.count; i++) batch.setColorAt(i, new Color(palette[i % palette.length]))
  }
  scene.add(confetti, fireworks)
  const particle = new Group(), origin = new Vector3()
  let anchor: T.Object3D | null = null, started = 0
  const windUniforms = new Set<{ time: { value: number }; strength: { value: number } }>()
  function celebrateAt(object: T.Object3D | null) { anchor = object; started = performance.now() / 1000 }
  function wind(object: T.Object3D) {
    object.traverse(node => {
      if (!(node instanceof InstancedMesh) || !(node.material instanceof MeshStandardMaterial)) return
      const uniforms = { time: { value: 0 }, strength: { value: .055 } }
      windUniforms.add(uniforms)
      node.material.onBeforeCompile = shader => {
        shader.uniforms.uWindTime = uniforms.time; shader.uniforms.uWindStrength = uniforms.strength
        shader.vertexShader = 'uniform float uWindTime; uniform float uWindStrength;\n' + shader.vertexShader
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\ntransformed.x += sin(uWindTime * 2.0 + instanceMatrix[3].x * .8) * uWindStrength * (position.y + 1.0);')
      }
      node.material.customProgramCacheKey = () => 'seasonal-wind-v1'
    })
  }
  function frame(time: number, quality: 0 | 1 | 2, reduced: boolean) {
    windUniforms.forEach(uniform => { uniform.time.value = time; uniform.strength.value = reduced ? 0 : .055 })
    const age = time - started
    confetti.visible = fireworks.visible = !!anchor && age >= 0 && age < 8 && !reduced
    if (!confetti.visible || !anchor) return
    anchor.getWorldPosition(origin); origin.project(camera)
    const width = (camera.right - camera.left) / camera.zoom
    const aspect = (camera.right - camera.left) / (camera.top - camera.bottom)
    confetti.count = quality === 2 ? 48 : quality === 1 ? 96 : 192
    fireworks.count = quality === 2 ? 32 : quality === 1 ? 64 : 128
    confetti.material.opacity = Math.max(0, Math.min(1, (8 - age) / 2))
    fireworks.material.opacity = Math.max(0, Math.min(1, (8 - age) / 2))
    for (let i = 0; i < confetti.count; i++) {
      particle.position.set(Math.sin(i * 2.4) * .92 + Math.sin(time + i) * .04,
        .95 - ((age * .3 + i * .137) % 1.85), origin.z - .005).unproject(camera)
      particle.rotation.set(time * (i % 3 + 1), i, time * (i % 2 ? 2 : -2)); particle.scale.set(width * .012, width * .004, width * .012)
      particle.updateMatrix(); confetti.setMatrixAt(i, particle.matrix)
    }
    for (let i = 0; i < fireworks.count; i++) {
      const cluster = i % 4, cycle = age - cluster * .45
      const burst = Math.min(1, Math.max(0, cycle % 2.8) / 1.2)
      const angle = Math.floor(i / 4) / (fireworks.count / 4) * Math.PI * 2
      particle.position.set([-.52, .45, -.12, .12][cluster] + Math.cos(angle) * burst * .3,
        [.68, .76, .8, .65][cluster] + Math.sin(angle) * burst * .3 * aspect, origin.z).unproject(camera)
      particle.quaternion.copy(camera.quaternion); particle.rotateZ(angle)
      particle.scale.set(cycle < 0 ? 0 : width * .025 * (1 - burst * .3), width * .004, width * .004)
      particle.updateMatrix(); fireworks.setMatrixAt(i, particle.matrix)
    }
    confetti.instanceMatrix.needsUpdate = fireworks.instanceMatrix.needsUpdate = true
  }
  return { celebrateAt, wind, frame }
}
