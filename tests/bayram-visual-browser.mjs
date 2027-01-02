import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { sceneViewports, sceneCheckpoint, movingSceneFrames, assertMovingActor } from './review/scene-portrait.mjs'

const artifacts = process.env.ARTIFACT_DIR || 'bayram-visual-artifacts'
await mkdir(artifacts, { recursive: true })
const server = await createServer({ configFile: false,
  server: { host: '127.0.0.1', port: 5290, strictPort: true } })
await server.listen()
const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
const measurements = []
function luminance(color) {
  return color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value =>
    value / 255 <= .04045 ? value / 255 / 12.92 : ((value / 255 + .055) / 1.055) ** 2.4)
    .reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0)
}
try {
  for (const [width, height] of sceneViewports) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true,
      deviceScaleFactor: 3, reducedMotion: 'no-preference' })
    await context.route('**/visual-fixture', route => route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main id="scene"></main>' }))
    await context.route('**/availability', route => route.fulfill({ json: { games: [] } }))
    await context.route('**/src/seasonal-world.ts', async route => {
      const response = await route.fetch()
      const body = (await response.text()).replace(/return \{\s*scene,/, 'return window.visualWorld = { scene,')
      await route.fulfill({ response, body })
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('http://127.0.0.1:5290/visual-fixture')
    await page.evaluate(async () => {
      await import('/src/seasonal.css')
      const style = document.createElement('style'); style.textContent = '#scene{width:100vw!important;height:100dvh!important}'
      document.head.append(style)
      const { default: client } = await import('/games/bayram-ziyareti/client.ts')
      const { seasonalPlayer } = await import('/src/seasonal.ts')
      const player = seasonalPlayer('Sen')
      const bots = Array.from({ length: 4 }, (_, i) => seasonalPlayer(`Bilgisayar ${i + 1}`, true))
      window.visualState = { type: 'state', kind: 'bayram', now: 0, count: 1, feed: [], phase: 'playing',
        starts: 0, ends: 180000, next: 0, resultsAt: 0, round: 0, players: [player, ...bots], queue: [], totals: {}, street: 0 }
      window.audioStarts = 0
      const original = AudioContext.prototype.createOscillator
      AudioContext.prototype.createOscillator = function (...args) {
        window.audioStarts++; return original.apply(this, args)
      }
      const { mountSceneShell } = await import('/tests/review/scene-shell.mjs')
      await mountSceneShell('bayram-ziyareti', client, window.visualState, render => { window.visualRender = render })
    })
    await page.locator('.world-canvas').waitFor()
    await page.locator('.seasonal-app.has-player[data-phase=playing]').waitFor()
    assert.equal(await page.getByRole('button', { name: 'Sesi aç', exact: true }).count(), 1,
      'game sounds are explicitly off until the player enables them')
    assert.equal(await page.evaluate(() => window.audioStarts), 0)
    await sceneCheckpoint(page, 'bayram-ziyareti', 'playing')
    for (const now of [100, 1500, 4500]) {
      await page.evaluate(now => {
        const state = window.visualState, player = state.players[0]
        player.home = 0; player.walkingUntil = 10000; player.greetingUntil = 18000
        state.now = now; window.visualRender(state)
      }, now)
      const samples = await movingSceneFrames(page, 'visualWorld', 'character-0')
      assertMovingActor(samples, width, height, `Bayram whole walk ${now}ms`)
      await sceneCheckpoint(page, 'bayram-ziyareti', 'playing', 0)
    }
    await page.evaluate(() => {
      const state = window.visualState, player = state.players[0]
      player.home = 0; player.walkingUntil = 10000; player.greetingUntil = 18000
      state.now = 8000; window.visualRender(state)
    })
    await page.waitForTimeout(400)
    const travelFrames = await page.evaluate(async () => {
      const world = window.visualWorld
      const actor = world.scene.getObjectByName('character-carried-bag').parent
      const positions = [], zooms = []
      for (let frame = 0; frame < 24; frame++) {
        await new Promise(requestAnimationFrame)
        const point = actor.getWorldPosition(world.camera.position.clone()).project(world.camera)
        positions.push([point.x, point.y])
        zooms.push(world.camera.zoom)
      }
      return { foregroundDepth: world.scene.children.filter(node => node.renderOrder === 10 && node.count > 0)
        .every(node => node.material.depthTest && node.material.depthWrite),
        moving: positions.slice(1).filter((point, i) =>
        Math.hypot(point[0] - positions[i][0], point[1] - positions[i][1]) > 1e-6).length, positions, peakZoom: Math.max(...zooms) }
    })
    assert.equal(travelFrames.foregroundDepth, true, 'foreground body, bag and halo keep correct mutual depth')
    assert.ok(travelFrames.moving >= 12,
      `presentation-only travel advances between 250ms state updates: ${travelFrames.moving} moving frames`)
    assert.ok(travelFrames.positions.every(([x, y]) => Math.abs(x) <= 1 && Math.abs(y) <= 1),
      `the own walker remains in frame throughout the camera move: ${JSON.stringify(travelFrames.positions)}`)
    await sceneCheckpoint(page, 'bayram-ziyareti', 'playing', 0)
    await page.screenshot({ path: join(artifacts, `travel-${width}x${height}.png`) })
    const camera = await page.evaluate(() => ({ zoom: window.visualWorld.camera.zoom, interacting: window.visualWorld.interacting,
      hidden: document.hidden, player: window.visualState.players[0], stats: window.visualWorld.stats }))
    assert.ok(travelFrames.peakZoom > 1.25, `camera visibly follows closer before easing into the door: ${JSON.stringify({ camera, travelFrames, errors })}`)
    await page.evaluate(() => { window.visualState.now = 10001; window.visualRender(window.visualState) })
    await page.locator('.hand-target:not([hidden])').waitFor()
    await page.waitForTimeout(200)
    const stable = await page.locator('.hand-target').evaluate(async button => {
      const points = []
      for (let i = 0; i < 15; i++) {
        await new Promise(requestAnimationFrame)
        const box = button.getBoundingClientRect(); points.push([box.x, box.y])
      }
      return points.every(point => point[0] === points[0][0] && point[1] === points[0][1])
    })
    assert.equal(stable, true, 'camera and offered hand freeze throughout greeting input')
    await sceneCheckpoint(page, 'bayram-ziyareti', 'playing')
    await page.screenshot({ path: join(artifacts, `door-${width}x${height}.png`) })
    if (width === 390 && height === 844) {
      for (let variant = 0; variant < 8; variant++) {
        await page.evaluate(variant => {
          const state = window.visualState, player = state.players[0]
          state.now += 500; player.home = variant
          player.walkingUntil = state.now - 1; player.greetingUntil = state.now + 7000
          window.visualRender(state)
        }, variant)
        await page.waitForTimeout(200)
        const figure = await page.evaluate(async () => {
          const { elders, homes } = await import('/games/bayram-ziyareti/shared.ts')
          const home = homes[window.visualState.players[0].home]
          const actor = window.visualWorld.scene.getObjectByName('bayram-elder')
          return { actual: actor.getObjectByName('elder-look').userData.variant, expected: home.elder,
            name: document.querySelector('.doorway-ui strong').textContent, expectedName: elders[home.elder].name }
        })
        assert.equal(figure.actual, figure.expected, 'door figure uses the selected house elder variant')
        assert.equal(figure.name, figure.expectedName, 'door name matches the selected elder')
        await page.screenshot({ path: join(artifacts, `elder-${variant}.png`) })
      }
      await page.evaluate(() => { window.visualState.players[0].home = 0; window.visualRender(window.visualState) })
    }
    await page.getByRole('button', { name: 'Sesi aç', exact: true }).click()
    await page.getByRole('button', { name: 'Sesi kapat', exact: true }).waitFor()
    const colors = await page.locator('.world-sound').evaluate(button => {
      const style = getComputedStyle(button)
      return { text: style.color, background: style.backgroundColor }
    })
    assert.ok((luminance(colors.text) + .05) / (luminance(colors.background) + .05) >= 4.5,
      `sound control remains readable while hovered: ${JSON.stringify(colors)}`)
    await page.evaluate(() => {
      document.querySelector('.hand-target').focus()
      const state = window.visualState, player = state.players[0]
      player.visits = [0]; player.sweets = 9; player.home = -1
      window.visualRender(state)
    })
    await page.waitForTimeout(150)
    assert.equal(await page.evaluate(() => window.visualWorld.interacting), false,
      'a hidden greeting target does not lock the return camera')
    assert.ok(await page.evaluate(() => window.audioStarts > 0), 'earned pickup sounds play only after activation')
    assert.ok(await page.evaluate(() => window.visualWorld.scene.getObjectByName('bayram-sweets')?.children.some(sweet => sweet.visible)),
      'sweets remain visible on their arc after leaving the door')
    await sceneCheckpoint(page, 'bayram-ziyareti', 'playing')
    await page.screenshot({ path: join(artifacts, `sweets-${width}x${height}.png`) })
    await page.evaluate(() => {
      window.visualState.phase = 'results'; window.visualState.resultsAt = window.visualState.now
      window.visualRender(window.visualState)
    })
    await page.waitForTimeout(250)
    assert.equal(await page.locator('.world-pop').count(), 0, 'old pickup messages do not cover the winner reveal')
    assert.ok(await page.evaluate(() => window.visualWorld.scene.getObjectByName('celebration-confetti')?.visible),
      'winner confetti appears in the square')
    assert.ok(await page.evaluate(() => window.visualWorld.scene.getObjectByName('celebration-fireworks')?.visible),
      'decorative daytime fireworks accompany the square celebration')
    const celebration = await page.evaluate(() => {
      const world = window.visualWorld, firework = world.scene.getObjectByName('celebration-fireworks')
      const matrix = world.scene.matrix.clone(); firework.getMatrixAt(0, matrix)
      const point = world.camera.position.clone().setFromMatrixPosition(matrix).project(world.camera)
      return { count: world.scene.getObjectByName('celebration-confetti').count, quality: world.stats.quality, fireworkY: point.y,
        houses: [...world.scene.getObjectByName('bayram-town').children].filter(node => node.name.startsWith('bayram-house-') && node.visible).length }
    })
    assert.ok(celebration.count >= (celebration.quality === 0 ? 128 : 48),
      `the winner retains visible confetti at the active phone quality: ${JSON.stringify(celebration)}`)
    assert.ok(celebration.fireworkY > .33, 'large fireworks occupy the upper screen third')
    assert.equal(celebration.houses, 16, 'the festive neighbourhood remains behind the podium')
    assert.ok(await page.evaluate(() => window.visualWorld.scene.getObjectByName('bayram-bunting')?.children.length > 0),
      'bunting remains independently animated rather than flattened into the static town')
    await page.screenshot({ path: join(artifacts, `winner-${width}x${height}.png`) })
    if (process.env.VISUAL_REVIEW_ONLY === '1') { await context.close(); continue }
    await page.evaluate(async () => {
      const { seasonalPlayer } = await import('/src/seasonal.ts')
      const { homes, square, walkingTime } = await import('/games/bayram-ziyareti/shared.ts')
      const state = window.visualState
      state.phase = 'playing'
      state.players = [state.players[0], ...Array.from({ length: 11 }, (_, i) => {
        const player = seasonalPlayer(i < 7 ? `Komşu ${i + 1}` : `Bilgisayar ${i - 6}`, i >= 7)
        player.home = i; player.walkingUntil = state.now + walkingTime(square, homes[i])
        player.greetingUntil = player.walkingUntil + 7000
        return player
      })]
      window.visualRender(state)
    })
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    const frames = await page.evaluate(async () => {
      const samples = []; let previous = performance.now()
      for (let i = 0; i < 150; i++) {
        await new Promise(requestAnimationFrame)
        if (i % 4 === 0) { window.visualState.now += 64; window.visualRender(window.visualState) }
        const now = performance.now(); samples.push(now - previous); previous = now
      }
      return samples.slice(30)
    })
    const stats = await page.evaluate(() => window.visualWorld.stats)
    const mean = frames.reduce((a, b) => a + b, 0) / frames.length
    measurements.push({ width, height, synthetic: true, dpr: 3, cpuThrottle: 4, fps: 1000 / mean, stats,
      pixelRatio: await page.evaluate(() => window.visualWorld.renderer.getPixelRatio()) })
    if (measurements.length) await writeFile(join(artifacts, 'measurements.json'), JSON.stringify(measurements, null, 2))
    assert.ok(1000 / mean >= 30, `4x throttled render floor: ${1000 / mean}fps`)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    const rounds = []
    await cdp.send('HeapProfiler.collectGarbage')
    const heapBefore = await page.evaluate(() => performance.memory.usedJSHeapSize)
    for (let round = 0; round < 5; round++) {
      await page.evaluate(round => {
        window.visualState.phase = 'results'; window.visualState.round = round
        window.visualRender(window.visualState)
      }, round)
      await page.waitForTimeout(180)
      rounds.push(await page.evaluate(() => window.visualWorld.stats))
      await page.evaluate(() => { window.visualState.phase = 'playing'; window.visualRender(window.visualState) })
      await page.waitForTimeout(180)
    }
    await page.waitForTimeout(1200)
    await cdp.send('HeapProfiler.collectGarbage')
    const heapAfter = await page.evaluate(() => performance.memory.usedJSHeapSize)
    assert.ok(Math.max(...rounds.map(round => round.geometries)) - Math.min(...rounds.map(round => round.geometries)) <= 1,
      'repeated rounds reuse geometry and allow one lower-detail sphere')
    assert.ok(heapAfter - heapBefore < 3 * 1024 * 1024, 'five accelerated rounds do not retain unbounded JS allocations')
    const paused = await page.evaluate(async () => {
      const before = window.visualWorld.renderer.info.render.frame
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.dispatchEvent(new Event('visibilitychange'))
      await new Promise(resolve => setTimeout(resolve, 150))
      const stopped = window.visualWorld.renderer.info.render.frame === before
      delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))
      await new Promise(resolve => setTimeout(resolve, 150))
      return stopped && window.visualWorld.renderer.info.render.frame > before
    })
    assert.equal(paused, true, 'hidden-page notification pauses rendering and resumes without catching up')
    Object.assign(measurements.at(-1), { rounds, heapBefore, heapAfter, syntheticVisibilityPause: paused })
    await writeFile(join(artifacts, 'measurements.json'), JSON.stringify(measurements, null, 2))
    await page.evaluate(() => {
      window.overloadFrames = 120
      window.visualWorld.frame(() => {
        if (window.overloadFrames-- > 0) {
          const end = performance.now() + 35
          while (performance.now() < end) {}
        }
      })
    })
    await page.waitForFunction(() => window.visualWorld.stats.quality === 2, null, { timeout: 10000 })
    const scaled = await page.evaluate(() => ({ quality: window.visualWorld.stats.quality,
      pixelRatio: window.visualWorld.renderer.getPixelRatio(), shadows: window.visualWorld.renderer.shadowMap.enabled }))
    assert.ok(scaled.pixelRatio <= .8 && !scaled.shadows, 'measured overload actually reduces pixel ratio and shadows')
    Object.assign(measurements.at(-1), { syntheticOverload: scaled })
    await writeFile(join(artifacts, 'measurements.json'), JSON.stringify(measurements, null, 2))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.evaluate(() => window.visualWorld.celebrateAt(window.visualWorld.scene.getObjectByName('bayram-bunting')))
    await page.waitForTimeout(100)
    assert.equal(await page.evaluate(() => window.visualWorld.scene.getObjectByName('celebration-confetti')?.visible), false,
      'reduced motion uses the calm lit square rather than moving confetti')
    await page.evaluate(() => window.visualWorld.canvas.remove())
    await page.waitForTimeout(120)
    const disposed = await page.evaluate(() => ({ memory: window.visualWorld.renderer.info.memory,
      sounds: document.querySelectorAll('.world-audio').length }))
    assert.equal(disposed.sounds, 0, 'removing a scene disposes its audio control')
    assert.equal(disposed.memory.geometries, 0, 'removing a scene frees its geometries')
    assert.equal(disposed.memory.textures, 0, 'removing a scene frees its shadow render targets')
    const fullQualityDisposal = await page.evaluate(async () => {
      const { createWorld } = await import('/src/seasonal-world.ts')
      const root = document.createElement('div'); root.style.cssText = 'position:fixed;inset:0'
      document.body.append(root)
      const world = await createWorld(root, 'bayram')
      const gl = world.renderer.getContext(), buffers = new Set()
      const createBuffer = gl.createBuffer.bind(gl), deleteBuffer = gl.deleteBuffer.bind(gl)
      gl.createBuffer = () => { const buffer = createBuffer(); if (buffer) buffers.add(buffer); return buffer }
      gl.deleteBuffer = buffer => { buffers.delete(buffer); deleteBuffer(buffer) }
      world.person(0)
      world.celebrateAt(world.scene)
      world.ball('#fff4cf', 0, 1, 0, 1)
      await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame)
      const before = { ...world.renderer.info.memory }
      const createdBuffers = buffers.size
      world.canvas.remove()
      await new Promise(resolve => setTimeout(resolve, 150))
      const after = { ...world.renderer.info.memory }
      root.remove()
      return { before, after, createdBuffers, remainingBuffers: buffers.size }
    })
    assert.equal(fullQualityDisposal.after.textures, 0,
      `full-quality shadow targets are released too: ${JSON.stringify(fullQualityDisposal)}`)
    assert.ok(fullQualityDisposal.createdBuffers > 0, 'the disposal fixture actually allocated GPU buffers')
    assert.equal(fullQualityDisposal.remainingBuffers, 0,
      `all character and particle instance buffers are explicitly freed: ${JSON.stringify(fullQualityDisposal)}`)
    assert.deepEqual(errors, [])
    await context.close()
  }
  await writeFile(join(artifacts, 'measurements.json'), JSON.stringify(measurements, null, 2))
  console.log(`Bayram synthetic native-shell visuals pass at ${sceneViewports.length} portrait sizes, DPR3${process.env.VISUAL_REVIEW_ONLY === '1' ? '' : ' and 4x CPU'}.`)
} finally {
  await browser.close()
  await server.close()
}
