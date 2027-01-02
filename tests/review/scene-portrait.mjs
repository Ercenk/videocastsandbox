import assert from 'node:assert/strict'
import { portraitViewports, assertMobileLayout } from '../mobile-layout.mjs'

const viewports = process.env.ALL_PHONE_SIZES === '1'
  ? portraitViewports.map(({ width, height }) => [width, height])
  : [[320, 568], [390, 844], [430, 932]]
export const sceneViewports = viewports.filter(([w, h]) => !process.env.SCENE_SIZE || `${w}x${h}` === process.env.SCENE_SIZE)
assert.ok(sceneViewports.length, 'SCENE_SIZE must select a supported portrait viewport')

export async function sceneCheckpoint(page, slug, phase, destination) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await assertMobileLayout(page, { slug, phase, travelling: destination !== undefined })
  if (destination !== undefined) {
    const box = await page.locator('.world-target.house').nth(destination).boundingBox()
    const { width, height } = page.viewportSize()
    assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height,
      `the chosen house stays visible while other houses are disabled: ${JSON.stringify(box)}`)
  }
  if (slug === 'bayram-ziyareti' && phase === 'playing') {
    const overlaps = await page.evaluate(destination => {
      const visible = node => node.getClientRects().length && !node.closest('[hidden]')
        && getComputedStyle(node).visibility !== 'hidden' && getComputedStyle(node).display !== 'none'
      const hud = [...document.querySelectorAll('.seasonal-hero, .world-score, .world-cue, .world-audio, .scene-help, .competition-sign')]
        .filter(visible).map(node => ({ name: node.className, box: node.getBoundingClientRect() }))
      return [...document.querySelectorAll('.world-target.house')].filter((target, i) => visible(target) && (!target.disabled || i === destination)).flatMap(target =>
        [target, target.querySelector('.target-badge')].filter(Boolean).flatMap(node => {
          const a = node.getBoundingClientRect()
          return hud.filter(({ box: b }) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
            .map(({ name }) => `${target.getAttribute('aria-label')} overlaps ${name}`)
        }))
    }, destination)
    assert.deepEqual(overlaps, [], 'every selectable house marker and complete tap area clears the HUD')
  }
  const gestures = await page.evaluate(() => {
    const scene = document.querySelector('.seasonal-stage')
    const canvas = document.querySelector('.world-canvas')
    return {
      dpr: devicePixelRatio,
      sceneTouch: getComputedStyle(scene).touchAction,
      canvasTouch: getComputedStyle(canvas).touchAction,
      overscroll: getComputedStyle(document.body).overscrollBehavior,
      viewport: document.querySelector('meta[name=viewport]').content,
    }
  })
  assert.equal(gestures.dpr, 3)
  assert.ok(['none', 'pinch-zoom'].includes(gestures.sceneTouch),
    'the scene blocks panning and double-tap zoom while retaining intentional accessibility pinch zoom')
  assert.equal(gestures.overscroll, 'none', 'play cannot scroll or overscroll the page')
  assert.doesNotMatch(gestures.viewport, /user-scalable=no|maximum-scale=1/, 'page zoom remains accessible')
  return gestures
}

export async function movingSceneFrames(page, worldKey, actorName, frames = 24) {
  return page.evaluate(async ({ worldKey, actorName, frames }) => {
    const world = window[worldKey], actor = world.scene.getObjectByName(actorName)
    const { Box3, Vector3 } = await import('/node_modules/three/build/three.module.js')
    const box = new Box3(), corner = new Vector3()
    const samples = []
    for (let i = 0; i < frames; i++) {
      await new Promise(requestAnimationFrame)
      world.scene.updateMatrixWorld(true)
      const point = actor.getWorldPosition(world.camera.position.clone()).project(world.camera)
      const canvas = world.canvas.getBoundingClientRect()
      const x = canvas.left + (point.x + 1) * canvas.width / 2
      const y = canvas.top + (1 - point.y) * canvas.height / 2
      box.setFromObject(actor)
      const corners = []
      for (const a of [box.min.x, box.max.x]) for (const b of [box.min.y, box.max.y]) for (const c of [box.min.z, box.max.z]) {
        corner.set(a, b, c).project(world.camera)
        corners.push({ x: canvas.left + (corner.x + 1) * canvas.width / 2,
          y: canvas.top + (1 - corner.y) * canvas.height / 2 })
      }
      samples.push({ x, y, visible: actor.visible, zoom: world.camera.zoom, corners })
    }
    return samples
  }, { worldKey, actorName, frames })
}

export function assertMovingActor(samples, width, height, label) {
  assert.ok(samples.length >= 24, `${label}: sample the moving camera, not just its end`)
  for (const sample of samples) {
    assert.ok(sample.visible && sample.x >= 0 && sample.x <= width && sample.y >= 0 && sample.y <= height,
      `${label}: the own actor stays in the portrait frame: ${JSON.stringify(sample)}`)
    assert.ok(sample.corners.every(point => point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height),
      `${label}: the complete own model stays inside the portrait frame: ${JSON.stringify(sample.corners)}`)
  }
}

export async function throttledFrames(page, context, worldKey, update) {
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  try {
    const frames = await page.evaluate(async ({ worldKey, update }) => {
      const samples = []; let previous = performance.now()
      for (let i = 0; i < 150; i++) {
        await new Promise(requestAnimationFrame)
        if (update && i % 6 === 0) {
          const state = window.silaState
          state.now += 100
          state.players[0].lane = i / 6 % 3
          window.silaRender()
        }
        const now = performance.now(); samples.push(now - previous); previous = now
      }
      const world = window[worldKey]
      return { frames: samples.slice(30), stats: world.stats, dpr: devicePixelRatio,
        pixelRatio: world.renderer.getPixelRatio() }
    }, { worldKey, update })
    const meanMs = frames.frames.reduce((a, b) => a + b, 0) / frames.frames.length
    const result = { synthetic: true, cpuThrottle: 4, dpr: frames.dpr, meanMs, fps: 1000 / meanMs,
      pixelRatio: frames.pixelRatio, stats: frames.stats }
    assert.equal(result.dpr, 3)
    assert.ok(result.pixelRatio <= 1.5, 'the renderer caps high-DPR resolution')
    assert.ok(result.fps >= 30, `synthetic 4x CPU / DPR3 mean frame rate: ${result.fps}`)
    return result
  } finally { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }) }
}
