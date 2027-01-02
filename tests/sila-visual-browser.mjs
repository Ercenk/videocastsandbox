import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { rules } from '../games/sila-yolu/server.ts'
import { seasonalPlayer } from '../src/seasonal.ts'
import { sceneViewports, sceneCheckpoint as nativeSceneCheckpoint, movingSceneFrames, assertMovingActor, throttledFrames } from './review/scene-portrait.mjs'

const artifacts = process.env.ARTIFACT_DIR || 'sila-visual-artifacts'
const portraitOnly = process.env.SILA_PORTRAIT_ONLY === '1'
const selfName = 'İpek Yolcu'
async function sceneCheckpoint(page, slug, phase) {
  try { return await nativeSceneCheckpoint(page, slug, phase) }
  catch (error) {
    const { width, height } = page.viewportSize()
    await writeFile(join(artifacts, `layout-failure-${width}x${height}.json`), JSON.stringify(await page.evaluate(async () => {
      const { roadEvents } = await import('/games/sila-yolu/shared.ts')
      return { synthetic: true, clock: window.silaClock, suppliedNow: window.silaState.now,
        deliveredNow: window.reviewSocket.previous.now, player: window.silaState.players[0],
        targets: [...document.querySelectorAll('.sila-present-target:not([hidden]),.sila-lane-target:not([hidden])')]
          .map(node => ({ name: node.getAttribute('aria-label'), event: roadEvents[Number(node.dataset.event)],
            bounds: node.getBoundingClientRect().toJSON() })) }
    }), null, 2))
    await page.screenshot({ path: join(artifacts, `layout-failure-${width}x${height}.png`) })
    throw error
  }
}
async function assertRoadHud(page, label) {
  const boxes = await page.evaluate(() => {
    const rect = node => {
      const { x, y, right, bottom, width, height } = node.getBoundingClientRect()
      return { x, y, right, bottom, width, height }
    }
    const sign = document.querySelector('.sila-sign')
    return { sign: rect(sign), cargo: rect(document.querySelector('.sila-cargo')),
      progress: rect(document.querySelector('.sila-progress')),
      chips: [...sign.querySelectorAll('.sila-ahead,.sila-behind')].filter(n => n.getBoundingClientRect().height).map(rect) }
  })
  const { width, height } = page.viewportSize()
  for (const [name, box] of Object.entries(boxes).filter(([name]) => name !== 'chips')) {
    assert.ok(box.width > 0 && box.height > 0 && box.x >= 0 && box.y >= 0
      && box.right <= width && box.bottom <= height, `${label}: ${name} stays in bounds: ${JSON.stringify(box)}`)
  }
  assert.ok(boxes.sign.bottom + 4 <= boxes.cargo.y + .5,
    `${label}: cargo clears the complete competition board: ${JSON.stringify(boxes)}`)
  assert.ok(boxes.cargo.bottom + 4 <= boxes.progress.y + .5,
    `${label}: route progress clears cargo: ${JSON.stringify(boxes)}`)
  for (const chip of boxes.chips) assert.ok(chip.x >= boxes.sign.x && chip.right <= boxes.sign.right
    && chip.y >= boxes.sign.y && chip.bottom <= boxes.sign.bottom,
  `${label}: rival chips fit inside the green board: ${JSON.stringify(boxes)}`)
  return boxes
}
await mkdir(artifacts, { recursive: true })
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 5293, strictPort: true, watch: null } })
await server.listen()
const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
try {
  for (const [width, height] of sceneViewports) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 })
    await context.route('**/sila-visual', route => route.fulfill({ contentType: 'text/html', body:
      '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main id="scene"></main>' }))
    await context.route('**/availability', route => route.fulfill({ json: { games: [] } }))
    await context.route('**/tests/review/scene-shell.mjs', async route => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace("self: 'Sen'", 'self: window.reviewSelf') })
    })
    await context.route('**/src/seasonal-world.ts', async route => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace(/return \{\s*scene,/, 'return window.silaWorld = { scene,') })
    })
    await context.route('**/games/sila-yolu/client.ts', async route => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text())
        .replace('const car = makeCar(', 'const car = window.silaCar = makeCar(')
        .replace('const sun = world.ball(', 'const sun = window.silaSun = world.ball(')
        .replace('const ambient =', 'if (window.silaFixtureVisualElapsed !== undefined) visualElapsed = window.silaFixtureVisualElapsed; const ambient =')
        .replace('const visualNow =', 'window.silaClock = { lastServerElapsed, visualElapsed, authoritative: elapsed }; const visualNow =') })
    })
    const page = await context.newPage(), errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('http://127.0.0.1:5293/sila-visual')
    await page.evaluate(async selfName => {
      window.reviewSelf = selfName
      await import('/src/seasonal.css')
      const style = document.createElement('style'); style.textContent = '#scene{width:100vw!important;height:100dvh!important}'; document.head.append(style)
      const { default: client } = await import('/games/sila-yolu/client.ts')
      const { seasonalPlayer } = await import('/src/seasonal.ts')
      const players = [selfName, 'Misafir', ...Array.from({ length: 6 }, (_, i) => `Bilgisayar ${i + 1}`)]
        .map((name, i) => seasonalPlayer(name, i > 1))
      window.silaState = { type: 'state', kind: 'sila', phase: 'playing', now: 5000, starts: 0, ends: 180000,
        next: 0, resultsAt: 0, round: 1, players, queue: [], totals: {}, street: 0, feed: [], count: 1 }
      window.audioStarts = 0
      const original = AudioContext.prototype.createOscillator
      AudioContext.prototype.createOscillator = function (...args) { window.audioStarts++; return original.apply(this, args) }
      const { mountSceneShell } = await import('/tests/review/scene-shell.mjs')
      await mountSceneShell('sila-yolu', client, window.silaState,
        render => { window.silaRender = () => render(window.silaState) })
    }, selfName)
    await page.locator('.world-canvas').waitFor()
    await page.locator('.seasonal-app.has-player[data-phase=playing]').waitFor()
    assert.equal(await page.locator('.sila-sign').evaluate(n => n.classList.contains('is-neutral')), true)
    const hud = { neutral: await assertRoadHud(page, 'equal-score start') }
    await page.evaluate(() => { window.silaState.players[1].trunk = [4]; window.silaRender() })
    assert.equal(await page.locator('.sila-sign').evaluate(n => n.classList.contains('is-neutral')), false)
    hud.ranked = await assertRoadHud(page, 'ranked competition')
    await page.evaluate(() => {
      window.silaState.players[0].trunk = [3, 3, 3, 3]; window.silaState.players[0].penalties = 6000
      window.silaRender()
    })
    hud.fullCargo = await assertRoadHud(page, 'ranked competition with full cargo and road penalty')
    await page.evaluate(() => document.querySelector('.seasonal-app').style.setProperty('--safe-top', '24px'))
    hud.safeTop = await assertRoadHud(page, 'ranked competition with safe inset')
    await page.evaluate(() => document.querySelector('.seasonal-app').style.removeProperty('--safe-top'))
    await writeFile(join(artifacts, `hud-${width}x${height}.json`), JSON.stringify(hud, null, 2))
    if (process.env.SILA_HUD_ONLY === '1') { assert.deepEqual(errors, []); await context.close(); continue }
    await page.evaluate(() => {
      window.silaState.round++; window.silaState.players[1].trunk = []
      window.silaState.players[0].trunk = []; window.silaState.players[0].penalties = 0; window.silaRender()
    })
    await page.locator('.object-feedback').waitFor({ state: 'hidden' })
    const approach = await page.evaluate(async () => {
      window.silaState.round++; window.silaState.now = 1000; window.silaRender()
      window.silaState.now = 8750; window.silaState.players[0].lane = 1
      window.silaFixtureVisualElapsed = 8750; window.silaRender()
      await new Promise(requestAnimationFrame)
      const target = document.querySelector('.sila-present-target[data-event="0"]')
      const before = { visible: !target.hidden, bounds: target.getBoundingClientRect().toJSON() }
      window.silaFixtureVisualElapsed = 9150
      await new Promise(requestAnimationFrame)
      return { syntheticDelayedSnapshot: true, snapshotElapsed: 8750, presentationElapsed: 9150,
        contactElapsed: 9000, before, after: { hidden: target.hidden, disabled: target.disabled,
          bounds: target.getBoundingClientRect().toJSON() },
        lane: document.querySelector('.sila-lane-target[data-lane="1"]').getBoundingClientRect().toJSON() }
    })
    await writeFile(join(artifacts, `gift-approach-${width}x${height}.json`), JSON.stringify(approach, null, 2))
    assert.equal(approach.before.visible, true, 'the approaching gift still offers its steering shortcut')
    assert.equal(approach.after.hidden && approach.after.disabled, true,
      `a delayed snapshot cannot keep the passed gift shortcut over steering: ${JSON.stringify(approach)}`)
    const pickup = seasonalPlayer(selfName)
    rules.tick(pickup, 9000, 8750, { players: [pickup] })
    assert.deepEqual(pickup.trunk, [0], 'the actual rules pick up the gift automatically at contact')
    await page.evaluate(pickup => {
      delete window.silaFixtureVisualElapsed; window.silaState.now = 10000
      window.silaState.players[0] = pickup; window.silaRender()
    }, pickup)
    assert.equal(await page.locator('.sila-cargo strong').textContent(), '1/12',
      'hiding the passed shortcut does not lose the authoritative automatic pickup')
    await sceneCheckpoint(page, 'sila-yolu', 'playing')
    await page.screenshot({ path: join(artifacts, `gift-approach-${width}x${height}.png`) })
    await page.evaluate(() => {
      window.silaState.round++; window.silaState.now = 1000; window.silaState.players[0].lane = 1
      window.silaState.players[0].trunk = []; window.silaState.players[0].seen = []; window.silaRender()
    })
    assert.equal(await page.getByRole('button', { name: 'Sesi aç', exact: true }).count(), 1, 'Sıla sound is available and off by default')
    assert.equal(await page.evaluate(() => window.audioStarts), 0)
    await page.getByRole('button', { name: 'Sesi aç', exact: true }).click()
    const before = await page.evaluate(() => window.silaWorld.camera.position.x)
    await page.evaluate(() => { window.silaState.players[0].lane = 2; window.silaRender() })
    await page.waitForTimeout(180)
    assert.ok(Math.abs(await page.evaluate(() => window.silaWorld.camera.position.x) - before) > .05, 'the camera visibly follows a lane change')
    assert.ok(await page.evaluate(() => Math.abs(window.silaWorld.camera.up.x) > .055), 'a lane change has a clearly visible camera lean')
    assert.ok(await page.evaluate(() => Math.abs(window.silaCar.group.rotation.z) > .08), 'the car body visibly rolls into a lane change')
    assertMovingActor(await movingSceneFrames(page, 'silaWorld', 'sila-own-car'), width, height, 'lane change')
    await sceneCheckpoint(page, 'sila-yolu', 'playing')
    for (const lane of [0, 1, 2]) {
      await page.evaluate(lane => { window.silaState.players[0].lane = lane; window.silaRender() }, lane)
      assertMovingActor(await movingSceneFrames(page, 'silaWorld', 'sila-own-car'), width, height, `lane ${lane + 1}`)
      await sceneCheckpoint(page, 'sila-yolu', 'playing')
    }
    const rolling = await page.evaluate(async () => {
      const spokes = window.silaWorld.scene.getObjectByName('sila-wheel-spokes'), before = spokes?.rotation.x
      for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame)
      return spokes && Math.abs(spokes.rotation.x - before) > .3
    })
    assert.ok(rolling, 'wheel spokes rotate while driving')
    assert.ok(await page.evaluate(() => window.silaWorld.scene.getObjectByName('sila-road-dust')?.count > 0), 'driving has restrained pooled dust')
    const stable = await page.locator('.sila-lane-target').first().evaluate(async target => {
      target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7 }))
      const world = window.silaWorld, camera = world.camera.position.clone(), rect = target.getBoundingClientRect()
      for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
      const next = target.getBoundingClientRect()
      target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 7 }))
      return camera.distanceTo(world.camera.position) < .001 && Math.abs(rect.x - next.x) < 1 && Math.abs(rect.y - next.y) < 1
    })
    assert.equal(stable, true, 'lane camera and targets freeze during input')
    await page.evaluate(() => { window.silaState.players[0].trunk = [0]; window.silaRender() })
    await page.waitForTimeout(150)
    assert.ok(await page.evaluate(() => window.silaWorld.scene.getObjectByName('sila-roof-present')?.position.y > 1.3), 'a newly earned present visibly bounces onto the roof')
    assert.ok(await page.evaluate(() => {
      const gift = window.silaWorld.scene.getObjectByName('sila-roof-present')
      return gift.position.z < 0 && gift.scale.x > .6
    }), 'a large earned present flies from the road toward the roof, not just upward from the roof')
    assert.ok(await page.evaluate(() => window.audioStarts > 0), 'pickup/horn cues play only after activation')
    await page.screenshot({ path: join(artifacts, `road-${width}x${height}.png`) })
    const buffers = await page.evaluate(async () => {
      const gl = window.silaWorld.renderer.getContext(), live = new Set()
      const create = gl.createBuffer.bind(gl), remove = gl.deleteBuffer.bind(gl)
      gl.createBuffer = () => { const buffer = create(); live.add(buffer); return buffer }
      gl.deleteBuffer = buffer => { live.delete(buffer); return remove(buffer) }
      for (let i = 0; i < 12; i++) {
        window.silaState.players[0].trunk = [i % 2]; window.silaRender()
        for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame)
      }
      gl.createBuffer = create; gl.deleteBuffer = remove
      return live.size
    })
    assert.ok(buffers <= 12, `replacing roof cargo frees old private GPU buffers: ${buffers}`)
    await page.evaluate(() => { window.silaState.players[0].penalties += 3000; window.silaRender() })
    await page.waitForTimeout(100)
    assert.ok(await page.evaluate(() => window.silaCar.group.position.y > .12), 'an authoritative roadworks hit visibly jolts the car')
    await page.evaluate(() => {
      window.silaState.players[0].trunk = []; window.silaState.players[1].trunk = [0, 1, 2]
      window.silaRender()
    })
    await page.waitForTimeout(900)
    await page.evaluate(() => { window.silaState.players[0].trunk = [0, 1, 2, 3, 4]; window.silaRender() })
    await page.waitForTimeout(120)
    assert.equal(await page.locator('.sila-scene').evaluate(n => n.classList.contains('is-overtaking')), true, 'an actual place gain receives a visible passing burst')
    await page.waitForTimeout(800)
    await page.evaluate(() => {
      window.silaState.players[0].trunk = []; window.silaState.players[1].trunk = [0, 1, 2, 3, 4]
      window.silaRender()
    })
    await page.waitForTimeout(120)
    assert.equal(await page.locator('.sila-scene').evaluate(n => n.classList.contains('is-being-passed')), true, 'being passed gets a milder reverse burst')
    const playingPerformance = portraitOnly ? undefined : await throttledFrames(page, context, 'silaWorld', true)
    await sceneCheckpoint(page, 'sila-yolu', 'playing')
    await page.screenshot({ path: join(artifacts, `driving-${width}x${height}.png`) })
    await page.evaluate(() => { window.silaState.now = 210000; window.silaRender() })
    await page.waitForTimeout(100)
    assert.ok(await page.evaluate(() => window.silaSun.position.y < 2), 'sunset builds before arrival during the last part of the drive')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForTimeout(120)
    assert.ok(await page.evaluate(() => window.silaWorld.scene.getObjectByName('sila-road-dust').count === 0
      && Math.abs(window.silaCar.group.rotation.z) < .001), 'reduced motion removes dust and body jolts')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.evaluate(async () => {
      const { homecomingAt } = await import('/games/sila-yolu/shared.ts')
      window.silaState.players.forEach(player => { player.arrivedAt = 100000 })
      window.silaState.now = homecomingAt(window.silaState.players) + 4100
      window.silaRender()
    })
    await page.waitForTimeout(100)
    assert.ok(await page.evaluate(() => window.silaWorld.scene.getObjectByName('sila-traveller-body').parent.position.x < -3),
      'a late authoritative snapshot still presents the homecoming walk rather than teleporting into the hug')
    const knee = await page.evaluate(async () => {
      const actor = window.silaWorld.scene.getObjectByName('sila-traveller-body')
      const knee = actor.getObjectByName('character-left-knee'), before = knee.rotation.x
      for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame)
      return Math.abs(knee.rotation.x - before)
    })
    assert.ok(knee > .01, 'the traveller arrives with jointed steps, not a sliding body')
    assert.ok(await page.evaluate(() => window.silaWorld.scene.getObjectByName('sila-arrival-sun')?.visible), 'the welcome has its sunset standout')
    await page.waitForTimeout(3000)
    assert.equal(await page.locator('.sila-welcome h2').textContent(), `Hoş geldin, ${selfName}!`,
      'the native shell welcomes the actual signed-in player, not a generic self label')
    await page.screenshot({ path: join(artifacts, `welcome-${width}x${height}.png`) })
    await page.evaluate(() => {
      window.silaState.phase = 'results'; window.silaState.now += 4000; window.silaState.resultsAt = window.silaState.now
      window.silaState.players[0].score = 100; window.silaState.players[1].score = 120; window.silaRender()
    })
    await page.waitForTimeout(800)
    assert.equal(await page.locator('.sila-welcome h2').textContent(), 'Tebrikler, Misafir!', 'the crowned presentation follows the actual winner, not the viewer')
    assert.ok(await page.evaluate(() => window.silaWorld.scene.getObjectByName('sila-winner-crown')?.visible), 'the actual winner wears a clear crown')
    assert.ok(await page.evaluate(() => window.silaWorld.scene.getObjectByName('celebration-confetti')?.visible), 'authoritative results receive confetti')
    await page.locator('.sila-welcome').waitFor({ state: 'visible' })
    const titlePositions = await page.locator('.sila-welcome').evaluate(async node => {
      const points = []
      for (let i = 0; i < 15; i++) {
        await new Promise(requestAnimationFrame)
        const box = node.getBoundingClientRect()
        points.push({ y: box.y, height: box.height })
      }
      return points
    })
    assert.ok(titlePositions.every(point => point.height > 0 && Math.abs(point.y - titlePositions[0].y) < 1),
      'the visible winner caption stays fixed throughout the introduction')
    const captionClearance = await page.evaluate(() => {
      const world = window.silaWorld, actor = world.scene.getObjectByName('sila-traveller-body')
      world.scene.updateMatrixWorld(true)
      const feet = actor.getWorldPosition(world.camera.position.clone()).project(world.camera)
      const footY = (1 - feet.y) * innerHeight / 2
      return { footY, captionTop: document.querySelector('.sila-welcome').getBoundingClientRect().top }
    })
    assert.ok(captionClearance.captionTop > captionClearance.footY + 12,
      `the fixed winner caption stays below the figures, clear of faces and crown: ${JSON.stringify(captionClearance)}`)
    await page.screenshot({ path: join(artifacts, `winner-intro-${width}x${height}.png`) })
    if (portraitOnly) { assert.deepEqual(errors, []); await context.close(); continue }
    await page.evaluate(() => { window.silaState.now += 3500; window.silaRender() })
    await page.locator('.sila-welcome').waitFor({ state: 'hidden' })
    await page.locator('.seasonal-results h2').waitFor({ state: 'visible' })
    await sceneCheckpoint(page, 'sila-yolu', 'results')
    await page.evaluate(() => { window.silaState.players[1].score = 0; window.silaRender() })
    assert.deepEqual(errors, [])
    await page.screenshot({ path: join(artifacts, `winner-${width}x${height}.png`) })
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    const frames = await page.evaluate(async () => {
      const samples = []; let previous = performance.now()
      for (let frame = 0; frame < 150; frame++) {
        await new Promise(requestAnimationFrame)
        const now = performance.now(); samples.push(now - previous); previous = now
      }
      return samples.slice(30)
    })
    const fps = 1000 / (frames.reduce((a, b) => a + b, 0) / frames.length)
    assert.ok(fps >= 30, `Sıla's 4x CPU render floor: ${fps}fps`)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await cdp.send('HeapProfiler.collectGarbage')
    const heapBefore = await page.evaluate(() => performance.memory.usedJSHeapSize), rounds = []
    for (let round = 0; round < 5; round++) {
      await page.evaluate(round => {
        window.silaState.round += 1; window.silaState.phase = 'playing'
        window.silaState.now = window.silaState.starts + 10000
        window.silaState.players.forEach(player => { player.arrivedAt = 0; player.trunk = [0, 1, 2] })
        window.silaRender()
      }, round)
      await page.waitForTimeout(180)
      await page.evaluate(() => {
        window.silaState.phase = 'results'; window.silaState.now = window.silaState.starts + 244000
        window.silaState.players.forEach(player => { player.arrivedAt = 100000 })
        window.silaRender()
      })
      await page.waitForTimeout(180)
      rounds.push(await page.evaluate(() => window.silaWorld.stats))
    }
    await cdp.send('HeapProfiler.collectGarbage')
    const heapAfter = await page.evaluate(() => performance.memory.usedJSHeapSize)
    assert.ok(Math.max(...rounds.map(round => round.geometries)) - Math.min(...rounds.map(round => round.geometries)) <= 1,
      'five synthetic rounds reuse GPU geometry')
    assert.ok(heapAfter - heapBefore < 3 * 1024 * 1024, 'five synthetic rounds do not retain unbounded heap allocations')
    const hiddenPause = await page.evaluate(async () => {
      const frame = window.silaWorld.renderer.info.render.frame
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.dispatchEvent(new Event('visibilitychange'))
      await new Promise(resolve => setTimeout(resolve, 150))
      const stopped = window.silaWorld.renderer.info.render.frame === frame
      delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))
      await new Promise(resolve => setTimeout(resolve, 150))
      return stopped && window.silaWorld.renderer.info.render.frame > frame
    })
    assert.equal(hiddenPause, true, 'hidden pages pause and resume the renderer')
    await writeFile(join(artifacts, `performance-${width}x${height}.json`), JSON.stringify({
      synthetic: true, dpr: 3, cpuThrottle: 4, fps, playingPerformance, rounds, heapBefore, heapAfter, hiddenPause,
    }, null, 2))
    await writeFile(join(artifacts, `stats-${width}x${height}.json`), JSON.stringify(await page.evaluate(() => window.silaWorld.stats), null, 2))
    await context.close()
  }
  console.log(`Sıla synthetic native-shell ${process.env.SILA_HUD_ONLY === '1' ? 'HUD checks' : 'visuals'} pass at ${sceneViewports.length} portrait sizes${portraitOnly ? ', without performance benchmarks' : ', DPR3 and 4x CPU'}.`)
} finally { await browser.close(); await server.close() }
