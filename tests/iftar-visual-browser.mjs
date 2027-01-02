import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { once } from 'node:events'
import { createServer as createHttpServer } from 'node:http'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import definition, { rules } from '../games/iftar-sofrasi/server.ts'
import { dishes, guests, meta } from '../games/iftar-sofrasi/shared.ts'
import { sceneCheckpoint } from './review/scene-portrait.mjs'

const repoRoot = fileURLToPath(new URL('../', import.meta.url))
const nativeFixture = process.env.IFTAR_MOBILE_GATE === '1' || process.env.IFTAR_REVIEW_ONLY === '1'
const artifacts = resolve(repoRoot, process.env.ARTIFACT_DIR || join('node_modules', '.cache', 'iftar-visual'))
await mkdir(artifacts, { recursive: true })
const server = await createServer({ configFile: false, root: repoRoot,
  server: { host: '127.0.0.1', port: 5292, strictPort: true } })
await server.listen()
const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
const evidence = []
try {
  if (process.env.IFTAR_NATIVE_SHELL_MATRIX === '1') {
    await nativeShellMatrix()
  } else if (process.env.IFTAR_RECORDER_SMOKE === '1') {
    await recorderSmoke(browser, artifacts)
  } else if (process.env.ACTUAL_ROUND === '1') {
    await recordActualRound(browser, artifacts)
  } else for (const [width, height] of process.env.IFTAR_MOBILE_GATE === '1'
    ? [[320, 568], [360, 560], [375, 553], [390, 844], [430, 932]]
    : [[320, 568], [390, 844], [430, 932]]) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true,
      deviceScaleFactor: nativeFixture ? 3 : 1,
      reducedMotion: 'no-preference' })
    await context.route('**/visual-fixture', route => route.fulfill({ contentType: 'text/html',
      body: nativeFixture
        ? '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><main id="scene"></main>'
        : '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body class="seasonal"><main id="scene"><div class="seasonal-app iftar-sofrasi has-player" data-phase="playing"><div class="seasonal-stage"></div></div></main>' }))
    if (nativeFixture) await context.route('**/availability', route => route.fulfill({ json: { games: [] } }))
    await context.route('**/src/seasonal-world.ts', async route => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text())
        .replace(/return \{\s*scene,/, 'return window.visualWorld = { scene,') })
    })
    const page = await context.newPage(), errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('http://127.0.0.1:5292/visual-fixture')
    await page.evaluate(async nativeShell => {
      await import('/src/seasonal.css')
      const style = document.createElement('style')
      style.textContent = '*{box-sizing:border-box}#scene{width:100vw!important;height:100dvh!important}'
      document.head.append(style)
      const { default: client } = await import('/games/iftar-sofrasi/client.ts')
      const { seasonalPlayer } = await import('/src/seasonal.ts')
      window.audioStarts = 0; window.sent = []
      const oscillator = AudioContext.prototype.createOscillator
      AudioContext.prototype.createOscillator = function (...args) {
        window.audioStarts++; return oscillator.apply(this, args)
      }
      const player = seasonalPlayer('Sen')
      window.visualState = { type: 'state', kind: 'iftar', now: 38000, count: 1, feed: [], phase: 'playing',
        starts: 0, ends: 180000, next: 0, resultsAt: 0, round: 1,
        players: [player, seasonalPlayer('Komşu')], queue: [], totals: {}, street: 0 }
      if (nativeShell) {
        window.visualState.round = 0
        const { mountSceneShell } = await import('/tests/review/scene-shell.mjs')
        await mountSceneShell('iftar-sofrasi', client, window.visualState,
          render => { window.visualRender = () => render(window.visualState) })
        return
      }
      const render = client.mount(document.querySelector('.seasonal-stage'),
        { capture: false, self: () => window.visualSelf || 'Sen', send: action => window.sent.push(action) })
      window.visualRender = () => {
        document.querySelector('.seasonal-app').dataset.phase = window.visualState.phase
        render(window.visualState)
      }
      window.visualRender()
    }, nativeFixture)
    await page.locator('.world-canvas').waitFor()
    if (nativeFixture) await page.locator('.seasonal-app.has-player[data-phase=playing]').waitFor()
    await page.waitForTimeout(180)
    if (process.env.IFTAR_REVIEW_ONLY === '1') {
      evidence.push(await checkReviewLabels(page, width, height))
      await writeFile(join(artifacts, 'review-label-evidence.json'), JSON.stringify(evidence, null, 2))
      assert.deepEqual(errors, [], 'real-shell reviewed labels produce no browser errors')
      await context.close(); continue
    }
    if (process.env.IFTAR_MOBILE_GATE === '1') {
      evidence.push(await checkMobilePortrait(page, context, width, height))
      await writeFile(join(artifacts, 'mobile-portrait-evidence.json'), JSON.stringify(evidence, null, 2))
      await context.close(); continue
    }
    if (process.env.IFTAR_RANKING_ONLY === '1') {
      await checkExpandedRankings(page, artifacts)
      await context.close(); continue
    }
    const samples = [], recordingStart = performance.now()
    let recording = width === 390 && process.env.IFTAR_RESIZE_ONLY !== '1' && process.env.IFTAR_PERFORMANCE_ONLY !== '1'
    const recorder = (async () => {
      while (recording) {
        try { samples.push({ at: performance.now() - recordingStart, image: await page.screenshot({ type: 'jpeg', quality: 85 }) }) }
        catch { break }
        await new Promise(resolve => setTimeout(resolve, 100))
      }
    })()
    assert.equal(await page.getByRole('button', { name: 'Sesi aç', exact: true }).count(), 1,
      'İftar explicitly opts into generated sounds, initially off')
    assert.equal(await page.evaluate(() => window.audioStarts), 0)
    await page.evaluate(() => {
      window.visualState.now = 100; window.visualRender()
      window.visualWorld.camera.zoom = 1; window.visualWorld.camera.updateProjectionMatrix()
    })
    for (const viewport of [{ width: 390, height: 844 }, { width: 390, height: 664 },
      { width: 390, height: 844 }, { width: 320, height: 568 }, { width: 360, height: 560 },
      { width: 360, height: 640 }, { width: 375, height: 553 }, { width: 375, height: 667 },
      { width: 430, height: 932 }]) {
      await page.locator('.seasonal-app').evaluate((root, safe) => {
        root.style.setProperty('--safe-top', safe ? '24px' : '0px')
        root.style.setProperty('--safe-bottom', safe ? '20px' : '0px')
      }, viewport.width !== 390)
      await page.setViewportSize(viewport)
      await page.waitForTimeout(180)
      const overlaps = await page.evaluate(() => {
        const cells = [...document.querySelectorAll('.course-cell')].map(cell => cell.getBoundingClientRect())
        return [...document.querySelectorAll('.dish-target:not([hidden]) .dish-name')].flatMap(name => {
          const range = document.createRange(); range.selectNodeContents(name)
          return [...range.getClientRects()].filter(ink => cells.some(cell =>
            Math.min(ink.right, cell.right) > Math.max(ink.left, cell.left)
            && Math.min(ink.bottom, cell.bottom) > Math.max(ink.top, cell.top)))
            .map(ink => ({ text: name.textContent, top: ink.top, bottom: ink.bottom, courseTop: cells[0].top }))
        })
      })
      assert.deepEqual(overlaps, [], `resized ${viewport.width}×${viewport.height}: dish ink never overlaps the course strip`)
      const targetConflicts = await page.evaluate(() => {
        const controls = [...document.querySelectorAll('.stove:not([hidden]), .dish-target:not([hidden])')]
        const conflicts = []
        for (let i = 0; i < controls.length; i++) for (let j = i + 1; j < controls.length; j++) {
          const a = controls[i].getBoundingClientRect(), b = controls[j].getBoundingClientRect()
          const dx = Math.max(0, a.left - b.right, b.left - a.right)
          const dy = Math.max(0, a.top - b.bottom, b.top - a.bottom)
          if (Math.hypot(dx, dy) < 3.9) conflicts.push([controls[i].className, controls[j].className])
        }
        return conflicts
      })
      assert.deepEqual(targetConflicts, [], 'label clearance preserves separated cooking and dish input targets')
      await checkDishText(page, `resized ${viewport.width}×${viewport.height}`)
      await page.evaluate(() => { window.visualState.now = 140000; window.visualRender() })
      await page.waitForTimeout(180)
      await checkDishText(page, `late playing ${viewport.width}×${viewport.height}`)
      await page.evaluate(() => {
        window.visualState.now = 100; window.visualRender()
        window.visualWorld.camera.zoom = 1; window.visualWorld.camera.updateProjectionMatrix()
      })
      if (process.env.IFTAR_RESIZE_ONLY === '1') await page.screenshot({
        path: join(artifacts, `resize-${viewport.width}x${viewport.height}.png`),
      })
    }
    await checkSafePractice(page, artifacts)
    if (process.env.IFTAR_RESIZE_ONLY === '1') {
      recording = false; await recorder; await context.close(); continue
    }
    await page.setViewportSize({ width, height })
    await page.locator('.seasonal-app').evaluate(root => {
      root.style.removeProperty('--safe-top'); root.style.removeProperty('--safe-bottom')
    })
    await page.evaluate(() => { window.visualState.now = 38000; window.visualRender() })
    if (process.env.IFTAR_PERFORMANCE_ONLY === '1') {
      evidence.push(await measurePopulatedResults(page, context, width, height))
      await writeFile(join(artifacts, 'performance-evidence.json'), JSON.stringify(evidence, null, 2))
      await context.close(); continue
    }
    const joints = await page.evaluate(async () => {
      const world = window.visualWorld, poses = []
      for (let i = 0; i < 12; i++) {
        window.visualState.now += 80; window.visualRender()
        await new Promise(requestAnimationFrame)
        const actor = world.scene.getObjectByName('iftar-walker-0')
        poses.push(actor?.getObjectByName('character-left-knee')?.rotation.x
          ?? actor?.getObjectByName('elder-left-knee')?.rotation.x)
      }
      return poses
    })
    assert.ok(joints.every(Number.isFinite) && Math.max(...joints) - Math.min(...joints) > .01,
      `walking uses changing grounded joints, not root bob: ${JSON.stringify(joints)}`)
    const cameraStart = await page.evaluate(() => window.visualWorld.camera.zoom)
    await page.evaluate(() => { window.visualState.now = 120000; window.visualRender() })
    await page.waitForTimeout(600)
    assert.ok(await page.evaluate(() => window.visualWorld.camera.zoom) < cameraStart - .02,
      'unfocused street camera visibly pulls back along the table')
    await page.evaluate(() => { window.visualState.now = 39000; window.visualRender() })
    await page.waitForTimeout(150)
    const pointerFrozen = await page.evaluate(async () => {
      const target = document.querySelector('[data-dish="0"]'), world = window.visualWorld
      target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7 }))
      const before = [world.camera.zoom, world.camera.position.z, target.getBoundingClientRect().x, target.getBoundingClientRect().y]
      for (let i = 0; i < 15; i++) {
        window.visualState.now += 100; window.visualRender(); await new Promise(requestAnimationFrame)
      }
      const after = [world.camera.zoom, world.camera.position.z, target.getBoundingClientRect().x, target.getBoundingClientRect().y]
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }))
      return { before, after }
    })
    assert.deepEqual(pointerFrozen.before, pointerFrozen.after, 'camera and target freeze during a held pointer gesture')
    const dish = page.locator('[data-dish="0"]')
    const dishInk = await dish.locator('.dish-name').evaluate(name => getComputedStyle(name).textShadow)
    assert.equal(dishInk, 'none', 'dish names use crisp dark ink, not a thick dark blur')
    await dish.focus()
    const selectedInk = await dish.evaluate(async button => {
      const { Box3, Vector3 } = await import('/node_modules/three/build/three.module.js')
      const name = button.querySelector('.dish-name'), tip = button.querySelector('.dish-tip')
      const box = name.getBoundingClientRect(), target = button.getBoundingClientRect()
      const world = window.visualWorld, foods = [], point = new Vector3()
      world.scene.traverse(node => {
        if (node.isGroup && Math.abs(node.scale.x - 1.15) < .001) {
          node.getWorldPosition(point); point.y += .3; point.project(world.camera)
          const x = (point.x + 1) * innerWidth / 2, y = (1 - point.y) * innerHeight / 2 + 10
          foods.push({ node, distance: Math.hypot(x - target.x - target.width / 2, y - target.y - target.height / 2) })
        }
      })
      foods.sort((a, b) => a.distance - b.distance)
      const bounds = new Box3().setFromObject(foods[0].node)
      let foodBottom = -Infinity
      for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y])
        for (const z of [bounds.min.z, bounds.max.z]) {
          point.set(x, y, z).project(world.camera); foodBottom = Math.max(foodBottom, (1 - point.y) * innerHeight / 2)
        }
      return { name: getComputedStyle(name).visibility, text: name.textContent,
        tip: getComputedStyle(tip).display, belowDish: box.top >= foodBottom, foodBottom, nameTop: box.top }
    })
    assert.equal(selectedInk.name, 'visible', 'selection never hides the permanent dish name')
    assert.ok(selectedInk.text.includes('10') && selectedInk.belowDish && selectedInk.tip === 'none',
      `selected dish keeps name and time below the food: ${JSON.stringify(selectedInk)}`)
    const frozen = await page.evaluate(async () => {
      const world = window.visualWorld, target = document.querySelector('[data-dish="0"]')
      const before = [world.camera.zoom, target.getBoundingClientRect().x, target.getBoundingClientRect().y]
      for (let i = 0; i < 12; i++) { window.visualState.now += 1000; window.visualRender(); await new Promise(requestAnimationFrame) }
      const after = [world.camera.zoom, target.getBoundingClientRect().x, target.getBoundingClientRect().y]
      return { before, after, interacting: world.interacting }
    })
    assert.equal(frozen.interacting, true)
    assert.deepEqual(frozen.before, frozen.after, 'camera and cooking target freeze under keyboard focus')
    await dish.click()
    assert.equal(await page.evaluate(() => window.visualWorld.scene.getObjectByName('iftar-set-light-0').visible), false,
      'local cook intent cannot illuminate an authoritative completed set')
    await page.evaluate(() => { window.visualState.players[0].courses = [1, 1, 1, 0]; window.visualRender() })
    assert.equal(await page.evaluate(() => window.visualWorld.scene.getObjectByName('iftar-set-light-0').visible), false)
    await page.getByRole('button', { name: 'Sesi aç', exact: true }).click()
    await page.getByRole('button', { name: 'Sesi kapat', exact: true }).waitFor()
    await page.evaluate(() => {
      const player = window.visualState.players[0]
      player.courses = [1, 1, 1, 1]; player.dishes = [0, 2, 4, 6]; player.guests = [0]; player.score = 50
      player.stoves[0] = { dish: 0, ready: window.visualState.now + 10000 }
      window.visualRender(); document.activeElement.blur()
    })
    await page.waitForTimeout(180)
    assert.equal(await page.evaluate(() => window.visualWorld.scene.getObjectByName('iftar-set-light-0').visible), true)
    assert.ok(await page.evaluate(() => window.audioStarts >= 4), 'authoritative pickup and cooking start generate opted-in cues')
    assert.ok(await page.evaluate(() => Math.abs(window.visualWorld.scene.getObjectByName('iftar-server')
      .getObjectByName('character-left-elbow').rotation.x) > 1), 'serving host holds a platter with jointed carry')
    assert.equal(await page.evaluate(() => window.visualWorld.scene.getObjectByName('iftar-served-reward').visible), true,
      'only the authoritative serve sends food toward the newly lit table')
    await page.screenshot({ path: join(artifacts, `serve-${width}x${height}.png`) })
    assert.ok(await page.evaluate(() => window.visualWorld.scene.getObjectByName('iftar-served-reward').scale.x >= 1.4),
      'the served plate is large enough to notice from the stoves')
    assert.equal(await page.locator('.iftar-set-toast:visible').count(), 1, 'a completed set visibly announces two earned places')
    await page.waitForTimeout(1500)
    assert.equal(await page.evaluate(() => window.visualWorld.scene.getObjectByName('iftar-served-reward').visible), false,
      'reward settles without leaving permanent decorative food')
    const authoritative = await page.evaluate(async () => {
      const before = JSON.stringify(window.visualState)
      for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
      return before === JSON.stringify(window.visualState)
    })
    assert.equal(authoritative, true, 'visual animation cannot mutate server rules, clocks, scores or courses')
    const lanterns = []
    for (const now of [70000, 90000, 120000]) {
      await page.evaluate(now => { window.visualState.now = now; window.visualRender() }, now)
      await page.waitForTimeout(60)
      lanterns.push(await page.evaluate(() => {
        let count = 0; window.visualWorld.scene.traverse(node => { if (node.name.startsWith('iftar-street-lantern-') && node.visible) count++ })
        return count
      }))
    }
    assert.ok(lanterns[0] > 0 && lanterns[0] < lanterns[1] && lanterns[1] < lanterns[2],
      `street lanterns progressively light, not all at once: ${lanterns}`)
    await page.screenshot({ path: join(artifacts, `table-${width}x${height}.png`) })
    await page.evaluate(() => {
      window.visualState.phase = 'results'; window.visualState.resultsAt = window.visualState.now
      window.visualRender()
    })
    await page.waitForTimeout(500)
    assert.equal(await page.evaluate(() => window.visualWorld.scene.getObjectByName('celebration-confetti').visible
      || window.visualWorld.scene.getObjectByName('iftar-confetti')?.visible || false), false,
    'lanterns lead the ending in a calm scene before winner confetti')
    assert.equal(await page.evaluate(() => window.visualWorld.scene.getObjectByName('iftar-seat-1').visible), false,
      'players enter only after the lantern procession')
    const zoomStart = await page.evaluate(() => window.visualWorld.camera.zoom)
    await page.waitForTimeout(3900)
    assert.ok(await page.evaluate(() => window.audioStarts >= 8), 'winner sound uses the opted-in generated cue')
    assert.ok(await page.evaluate(() => window.visualWorld.scene.getObjectByName('iftar-confetti')?.visible),
      'a smaller warm celebration follows the fully lit table')
    assert.ok(await page.evaluate(() => window.visualWorld.camera.zoom) > zoomStart, 'short winner push-in')
    assert.ok(await page.evaluate(() => {
      const seat = window.visualWorld.scene.getObjectByName('iftar-seat-1')
      return Math.abs(seat.getObjectByName('character-left-knee').rotation.x) > .3
    }), 'other players sit with articulated knees')
    assert.equal(await page.evaluate(() => {
      let count = 0
      window.visualWorld.scene.traverse(node => { if (node.name.startsWith('iftar-earned-guest-') && node.visible) count++ })
      return count
    }), 1, 'the banquet seats exactly the guests earned by every player, without invented progress')
    assert.ok(await page.evaluate(() => Math.abs(window.visualWorld.scene.getObjectByName('iftar-seat-0')
      .getObjectByName('character-left-arm').rotation.x) > 1), 'winner visibly claps at chest level')
    const crowd = await page.evaluate(async () => {
      const world = window.visualWorld, actor = world.scene.getObjectByName('iftar-crowd-1')
      const jumps = []
      for (let i = 0; i < 12; i++) {
        jumps.push(actor.position.y)
        await new Promise(resolve => setTimeout(resolve, 100))
      }
      const positions = Array.from({ length: 5 }, (_, i) => world.scene.getObjectByName(`iftar-crowd-${i}`).position)
      return { visible: actor.visible, raised: Math.abs(actor.getObjectByName('character-right-arm').rotation.z),
        jumping: Math.max(...jumps) - Math.min(...jumps) > .01, rows: new Set(positions.map(point => point.z.toFixed(2))).size }
    })
    assert.ok(crowd.visible && crowd.raised > 2 && crowd.jumping && crowd.rows >= 4,
      `decorative neighbours cheer in loose, staggered clusters: ${JSON.stringify(crowd)}`)
    const crownClear = await page.evaluate(() => {
      const world = window.visualWorld, actor = world.scene.getObjectByName('iftar-seat-0')
      const point = actor.localToWorld(actor.position.clone().set(0, 2.78, .33)).project(world.camera)
      const x = (point.x + 1) * innerWidth / 2, y = (1 - point.y) * innerHeight / 2
      const label = document.querySelector('.street-place').getBoundingClientRect()
      return x > 0 && x < innerWidth && y > 0 && y < innerHeight
        && !(x >= label.left && x <= label.right && y >= label.top && y <= label.bottom)
    })
    assert.equal(crownClear, true, 'own crowned player stays in frame and its label does not cover the crown')
    await page.screenshot({ path: join(artifacts, `winner-${width}x${height}.png`) })
    const continuity = await page.evaluate(async () => {
      const canvas = window.visualWorld.canvas
      const before = window.visualWorld.renderer.info.render.frame
      for (let i = 0; i < 15; i++) { window.visualRender(); await new Promise(requestAnimationFrame) }
      return window.visualWorld.canvas === canvas && window.visualWorld.renderer.info.render.frame > before
        && window.visualWorld.renderer.info.render.triangles > 10000
    })
    assert.equal(continuity, true, 'repeated same-round server snapshots never remount or erase the world')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForTimeout(100)
    assert.equal(await page.evaluate(() => window.visualWorld.scene.getObjectByName('celebration-confetti').visible), false)
    const calm = await page.evaluate(async () => {
      const world = window.visualWorld
      const before = world.scene.getObjectByName('iftar-seat-0').getObjectByName('character-left-arm').rotation.z
      const zoom = world.camera.zoom
      await new Promise(resolve => setTimeout(resolve, 150))
      return before === world.scene.getObjectByName('iftar-seat-0').getObjectByName('character-left-arm').rotation.z
        && zoom === world.camera.zoom
    })
    assert.equal(calm, true, 'reduced motion retains a calm crowned winner without cycling arms')
    assert.ok(await page.evaluate(() => window.visualWorld.scene.getObjectByName('iftar-awning-0')
      .children.some(node => node.isInstancedMesh && node.material.customProgramCacheKey() === 'seasonal-wind-v1')),
    'wind remains on independently batched awnings, not the baked buildings')
    await page.getByRole('button', { name: 'Sesi kapat', exact: true }).click()
    await page.getByRole('button', { name: 'Sesi aç', exact: true }).waitFor()
    const silentStarts = await page.evaluate(() => window.audioStarts)
    await page.evaluate(() => {
      window.visualState.phase = 'playing'; window.visualRender()
      window.visualState.phase = 'results'; window.visualRender()
    })
    assert.equal(await page.evaluate(() => window.audioStarts), silentStarts, 'turning sound off suppresses later winner cues')
    await page.screenshot({ path: join(artifacts, `calm-${width}x${height}.png`) })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.evaluate(async () => {
      window.visualWorld.canvas.remove()
      await new Promise(resolve => setTimeout(resolve, 100))
      document.querySelector('.seasonal-app').classList.add('is-capture')
      const { default: client } = await import('/games/iftar-sofrasi/client.ts')
      const root = document.querySelector('.seasonal-stage'); root.replaceChildren()
      client.mount(root, { capture: true, self: () => 'Sen', send: () => {} })(window.visualState)
    })
    await page.waitForTimeout(2500)
    const lateTagBounds = await page.evaluate(async () => {
      const clipped = []
      for (let i = 0; i < 60; i++) {
        await new Promise(requestAnimationFrame)
        for (const name of document.querySelectorAll('.street-place:not([hidden])')) {
          const box = name.getBoundingClientRect()
          if (box.width && box.right > 0 && box.left < innerWidth && (box.left < 0 || box.right > innerWidth)) {
            clipped.push({ name: name.textContent, left: box.left, right: box.right, width: innerWidth })
          }
        }
      }
      return clipped
    })
    await page.screenshot({ path: join(artifacts, `late-label-${width}x${height}.png`) })
    assert.deepEqual(lateTagBounds, [], 'late celebration never cuts a visible non-input name tag in half')
    await page.waitForTimeout(1500)
    assert.equal(await page.locator('.world-sound:visible').count(), 0)
    assert.equal(await page.locator('.world-target:visible').count(), 0)
    assert.equal(await page.evaluate(() => window.audioStarts), silentStarts,
      'capture never starts generated game sounds')
    await page.screenshot({ path: join(artifacts, `capture-${width}x${height}.png`) })
    recording = false
    await recorder
    if (samples.length) {
      await encodeRecording(samples, recordingStart, join(artifacts, 'iftar-390x844.webm'))
    }
    assert.deepEqual(errors, [])
    evidence.push({ width, height, joints, frozen, pointerFrozen, lanterns, authoritative, lateTagBounds, stats: await page.evaluate(() => window.visualWorld.stats),
      synthetic: 'Direct server-state fixture and accelerated game-clock transitions; presentation animation and video run at real speed. No video audio track. Desktop Edge, not a real phone or performance certification.' })
    await context.close()
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify(evidence, null, 2))
  }
  console.log(process.env.IFTAR_RECORDER_SMOKE === '1' ? 'İftar portable recorder smoke checks passed.'
    : process.env.IFTAR_REVIEW_ONLY === '1' ? 'İftar real-shell rival ink and capped course-progress review checks passed at three portrait sizes.'
    : process.env.IFTAR_NATIVE_SHELL_MATRIX === '1' ? 'İftar native-shell multiplayer and practice all-nine matrices passed with current source CSS.'
    : process.env.IFTAR_MOBILE_GATE === '1' ? 'İftar DPR3 / 4× CPU portrait, touch and camera gates passed at five sizes.'
    : process.env.IFTAR_RANKING_ONLY === '1' ? 'İftar maximum-capacity expanded-ranking cosmetic-label checks passed.'
    : process.env.IFTAR_PERFORMANCE_ONLY === '1' ? 'İftar populated-table 4× CDP and five-transition checks passed at all three portrait sizes.'
    : process.env.IFTAR_RESIZE_ONLY === '1' ? 'İftar focused resize text checks passed at all three portrait sizes.'
    : process.env.ACTUAL_ROUND === '1' ? 'Actual İftar server round and recording checks passed.'
    : 'İftar visual six-item focused checks passed at all three portrait sizes.')
} finally {
  await browser.close()
  await server.close()
}

async function checkReviewLabels(page, width, height) {
  const room = mobileRoom()
  await page.evaluate(() => {
    const root = document.querySelector('.seasonal-app')
    root.style.setProperty('--safe-top', '24px'); root.style.setProperty('--safe-bottom', '20px')
  })
  const push = state => page.evaluate(state => {
    state.players.forEach(player => { if (player.name === 'Misafir') player.name = 'Sen' })
    window.visualState = state; window.visualRender()
  }, state)
  const inspect = async checkpoint => {
    const result = await page.evaluate(() => {
      const errors = [], rivals = [], courses = []
      for (const label of document.querySelectorAll('.rival-table-label')) {
        if (!label.getClientRects().length || getComputedStyle(label).visibility === 'hidden') continue
        const row = label.children[1], bounds = row.getBoundingClientRect()
        const values = [row.firstElementChild, row.lastElementChild]
        for (const node of values) {
          const range = document.createRange(); range.selectNodeContents(node)
          for (const ink of range.getClientRects()) {
            if (ink.left < bounds.left - .1 || ink.right > bounds.right + .1) {
              errors.push(`${label.dataset.player}: numeric ink clipped: ${node.textContent}`)
            }
          }
        }
        if (values[0].textContent !== `${label.dataset.score} puan`
          || values[1].textContent !== label.dataset.guests) errors.push('rival numeric value missing')
        rivals.push({ name: label.dataset.player, score: values[0].textContent, guests: values[1].textContent,
          row: bounds.toJSON(), scrollWidth: row.scrollWidth, clientWidth: row.clientWidth })
      }
      for (const cell of document.querySelectorAll('.course-cell')) {
        const served = Number(cell.dataset.served)
        const target = Number(cell.getAttribute('aria-label').match(/bu takım için (\d+) gerekli/)[1])
        const text = cell.querySelector('strong').textContent
        if (text !== `${Math.min(served, target)}/${target}`) errors.push(`course ${cell.dataset.course}: misleading progress ${text}`)
        courses.push({ served, target, text, filled: cell.classList.contains('is-filled'),
          aria: cell.getAttribute('aria-label') })
      }
      const player = window.visualState.players.find(player => player.name === 'Sen')
      return { errors, rivals, courses, authoritativeCourses: player.courses, score: player.score }
    })
    await writeFile(join(artifacts, `review-${checkpoint}-${width}x${height}.json`), JSON.stringify(result, null, 2))
    assert.equal(result.rivals.length, 3, 'all three rival stalls remain visible for the numeric ink check')
    if (result.errors.length) await page.screenshot({ path: join(artifacts, `review-red-${width}x${height}.png`) })
    assert.deepEqual(result.errors, [], `${checkpoint} ${width}×${height}: full rival numbers and truthful goal progress`)
    return result
  }
  const before = room.advance(110_000)
  await push(before); await page.waitForTimeout(2800)
  const ready = Math.min(...before.players.find(player => player.name === 'Misafir').stoves.filter(Boolean).map(pot => pot.ready))
  const served = room.advance(ready)
  await push(served); await page.waitForTimeout(350)
  const serving = await inspect('serve')
  assert.ok(serving.courses.some(course => course.served > course.target), 'native serving genuinely exceeds one current course goal')
  assert.ok(serving.score > before.players.find(player => player.name === 'Misafir').score, 'extra portion retains authoritative score credit')
  assert.deepEqual(serving.authoritativeCourses, served.players.find(player => player.name === 'Misafir').courses,
    'goal presentation never mutates authoritative portions')
  await mobileComposition(page, 'playing')
  await sceneCheckpoint(page, 'iftar-sofrasi', 'playing')
  await page.screenshot({ path: join(artifacts, `mobile-serve-${width}x${height}.png`) })
  await push(room.advance(149_000)); await page.waitForTimeout(2600)
  const next = await inspect('next-goal')
  assert.ok(next.courses[0].target > serving.courses[0].target && next.courses[0].filled,
    'previously extra soup remains credited toward the later goal')
  const end = room.advance(180_000)
  await push(end); await page.waitForTimeout(700)
  await page.screenshot({ path: join(artifacts, `mobile-lanterns-${width}x${height}.png`) })
  await page.waitForTimeout(2200)
  await mobileComposition(page, 'results')
  await page.screenshot({ path: join(artifacts, `mobile-banquet-${width}x${height}.png`) })
  return { width, height, serving, next,
    source: 'Real seasonalShell with public Sen snapshots; native six-player room and accepted serving actions. Clock advanced in 250ms steps; presentation real-time. No CPU throttling or benchmark.',
    rules: 'Extra portions remain authoritative and score normally. Only visible per-goal progress is capped; data-served, ARIA totals and future-goal credit retain actual portions.' }
}

async function nativeShellMatrix() {
  const checks = { multiplayer: 'pending', practice: 'pending' }
  const cssSha256 = createHash('sha256').update(await readFile(join(repoRoot, 'games', 'iftar-sofrasi', 'scene.css'))).digest('hex')
  const record = () => writeFile(join(artifacts, 'native-shell-matrix-evidence.json'), JSON.stringify({
    games: ['iftar-sofrasi'], portraitMatrix: true, ...checks, cssSha256,
    source: 'Existing built JavaScript and real shell/transport; current owned source CSS appended in memory to preview stylesheets. No build or application modification.',
  }, null, 2))
  await record()
  const preload = `import { chromium } from ${JSON.stringify(import.meta.resolve('playwright-core'))};
    import { readFileSync } from 'node:fs';
    const css = readFileSync(${JSON.stringify(join(repoRoot, 'games', 'iftar-sofrasi', 'scene.css'))}, 'utf8');
    const launch = chromium.launch.bind(chromium);
    chromium.launch = async (...args) => {
      const browser = await launch(...args), create = browser.newContext.bind(browser);
      browser.newContext = async (...args) => {
        const context = await create(...args);
        await context.route('**/*.css', async route => {
          const response = await route.fetch();
          await route.fulfill({ response, body: await response.text() + '\\n' + css });
        });
        return context;
      };
      return browser;
    };`
  const run = async (file, extra) => {
    const child = spawn(process.execPath, ['--import', `data:text/javascript;base64,${Buffer.from(preload).toString('base64')}`,
      join(repoRoot, 'tests', file)], { cwd: repoRoot, stdio: 'inherit',
      env: { ...process.env, GAMES: 'iftar-sofrasi', PORTRAIT_MATRIX: '1', ...extra } })
    const [code] = await once(child, 'exit')
    checks[file === 'seasonal-browser.mjs' ? 'multiplayer' : 'practice'] = code === 0 ? 'passed' : 'failed'
    await record()
    assert.equal(code, 0, `${file}: final native-shell matrix`)
  }
  await run('seasonal-browser.mjs', { SEASONAL_TEST_PORT: '5296',
    ARTIFACT_DIR: join(artifacts, 'native-multiplayer') })
  const { preview } = await import('vite'), { attachParty } = await import('../server/transport.ts')
  const app = await preview({ preview: { host: '127.0.0.1', port: 5297, strictPort: true } })
  attachParty(app.httpServer)
  try {
    await run('first-play-browser.mjs', { PREVIEW_URL: 'http://127.0.0.1:5297', PRACTICE_ONLY: '1',
      ARTIFACT_DIR: join(artifacts, 'native-practice') })
  } finally { await new Promise(resolve => app.httpServer.close(resolve)) }
  await record()
}

function mobileRoom(boosted = false) {
  const room = definition.createRoom('portrait-review')
  let now = 1_000_000
  room.join('Misafir', now)
  if (boosted) assert.equal(room.act('Misafir', { kind: 'boost', item: 'stove' }, now), true)
  now += 10_000; room.expire(now)
  const starts = room.snapshot(now).starts
  assert.equal(room.snapshot(now).players.length, 6)
  assert.equal(room.snapshot(now).players.filter(player => player.bot).length, 5)
  return {
    advance(elapsed) {
      while (now < starts + elapsed && room.snapshot(now).phase === 'playing') {
        now = Math.min(starts + elapsed, now + 250); room.expire(now)
        if (room.snapshot(now).phase !== 'playing') break
        let player = room.snapshot(now).players.find(player => player.name === 'Misafir')
        const age = now - starts
        const act = action => assert.equal(room.act('Misafir', action, now), true, 'native scripted action accepted')
        for (let stove = 0; stove < (boosted ? 3 : 2); stove++) {
          const close = stove === 2 ? 75_000 : 150_000
          if (player.stoves[stove] && age >= player.stoves[stove].ready) act({ kind: 'serve', stove })
          player = room.snapshot(now).players.find(player => player.name === 'Misafir')
          if (!player.stoves[stove] && age < close) {
            const counts = player.courses.map((count, course) =>
              count + player.stoves.filter(pot => pot && dishes[pot.dish].course === course).length)
            const dish = counts.indexOf(Math.min(...counts)) * 2
            if (age + dishes[dish].seconds * 1000 <= close) act({ kind: 'cook', dish, stove })
          }
          player = room.snapshot(now).players.find(player => player.name === 'Misafir')
        }
        for (const [guest, visitor] of guests.entries()) {
          if (age >= visitor.at && age < visitor.until && !player.guests.includes(guest)
            && player.guests.length < Math.min(8, Math.min(...player.courses) * 2)) {
            act({ kind: 'seat', guest })
            player = room.snapshot(now).players.find(player => player.name === 'Misafir')
          }
        }
      }
      return room.snapshot(now)
    },
  }
}

async function mobileComposition(page, phase) {
  const result = await page.evaluate(phase => {
    const world = window.visualWorld, root = document.querySelector('.seasonal-app')
    const stage = world.canvas.getBoundingClientRect(), safeTop = 24, safeBottom = 20
    const visible = node => {
      if (node.hidden || !node.getClientRects().length) return false
      const style = getComputedStyle(node)
      return style.visibility !== 'hidden' && Number(style.opacity) !== 0
    }
    const rect = box => ({ left: box.left, right: box.right, top: box.top, bottom: box.bottom,
      width: box.width, height: box.height })
    const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > .5
      && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .5
    const projected = (actor, minY, maxY, halfWidth, halfDepth) => {
      actor.updateWorldMatrix(true, false)
      const points = []
      for (const x of [-halfWidth, halfWidth]) for (const y of [minY, maxY]) for (const z of [-halfDepth, halfDepth]) {
        const point = world.camera.position.clone().set(x, y, z).applyMatrix4(actor.matrixWorld).project(world.camera)
        points.push({ x: stage.left + (point.x + 1) * stage.width / 2,
          y: stage.top + (1 - point.y) * stage.height / 2 })
      }
      return { left: Math.min(...points.map(point => point.x)), right: Math.max(...points.map(point => point.x)),
        top: Math.min(...points.map(point => point.y)), bottom: Math.max(...points.map(point => point.y)) }
    }
    const actor = world.scene.getObjectByName(phase === 'playing' ? 'iftar-server' : 'iftar-seat-0')
    const figure = projected(actor, 0, phase === 'playing' ? 2.15 : 2.52, .65, .5)
    const face = projected(actor, 1.21, 2.15, .47, .41)
    const faces = []
    world.scene.traverse(node => {
      if (!node.children.some(child => child.name === 'character-left-leg')) return
      for (let parent = node; parent; parent = parent.parent) if (!parent.visible) return
      faces.push({ actor: node.name, rect: projected(node, 1.21, 2.15, .47, .41) })
    })
    const controls = [...root.querySelectorAll('.world-target, .world-sound')].filter(visible)
      .map(node => ({ name: node.getAttribute('aria-label') || node.textContent, disabled: node.disabled,
        rect: rect(node.getBoundingClientRect()), touchAction: getComputedStyle(node).touchAction }))
    const overlays = [...root.querySelectorAll('.world-sound, .competition-sign, .rival-table-label, .object-feedback, .countdown, .player-counter, .bot-level, .game-home, .scene-help, .banquet-welcome h2, .banquet-welcome p, .iftar-set-toast, .dish-name')]
      .filter(visible).map(node => ({ name: node.className || node.textContent,
        rect: rect(node.getBoundingClientRect()), isSound: node.matches('.world-sound'), isDish: node.matches('.dish-name') }))
    const conflicts = []
    for (const overlay of overlays) {
      if (overlaps(overlay.rect, face)) conflicts.push(`${overlay.name}: own face`)
      for (const other of faces) if (other.actor !== actor.name && overlaps(overlay.rect, other.rect)) {
        conflicts.push(`${overlay.name}: ${other.actor} face`)
      }
      if (!overlay.isDish) for (const control of controls) {
        if (overlay.isSound && control.name === 'Sesi aç') continue
        if (overlaps(overlay.rect, control.rect)) conflicts.push(`${overlay.name}: ${control.name}`)
      }
    }
    for (let i = 0; i < overlays.length; i++) for (let j = i + 1; j < overlays.length; j++) {
      if (overlaps(overlays[i].rect, overlays[j].rect)) conflicts.push(`${overlays[i].name}: ${overlays[j].name}`)
    }
    return { phase, figure, face, faces, actorVisible: actor.visible, controls, overlays, conflicts,
      toastVisible: visible(root.querySelector('.iftar-set-toast')),
      rivalVisible: visible(root.querySelector('.competition-sign')),
      feedbackVisible: !!root.querySelector('.object-feedback') && visible(root.querySelector('.object-feedback')),
      safe: { top: safeTop, bottom: innerHeight - safeBottom, right: innerWidth },
      camera: { zoom: world.camera.zoom, z: world.camera.position.z },
      touch: { body: getComputedStyle(document.body).touchAction, root: getComputedStyle(root).touchAction,
        stage: getComputedStyle(document.querySelector('.seasonal-stage')).touchAction,
        select: getComputedStyle(root).userSelect, overscroll: getComputedStyle(document.body).overscrollBehavior,
        scrollY, scrollTop: document.scrollingElement.scrollTop } }
  }, phase)
  if (result.conflicts.length) {
    const { width, height } = page.viewportSize(), name = `mobile-overlap-${phase}-${width}x${height}`
    await page.screenshot({ path: join(artifacts, `${name}.png`) })
    await writeFile(join(artifacts, `${name}.json`), JSON.stringify(result, null, 2))
  }
  assert.ok(result.actorVisible, `${phase}: own jointed figure is visible`)
  assert.ok(result.figure.left >= 0 && result.figure.right <= result.safe.right
    && result.figure.top >= result.safe.top && result.figure.bottom <= result.safe.bottom,
  `${phase}: entire projected own-figure envelope stays within safe viewport: ${JSON.stringify(result)}`)
  assert.ok(result.controls.every(control => control.rect.width >= 44 && control.rect.height >= 44),
    `${phase}: visible one-finger controls retain 44px targets`)
  assert.ok(result.controls.every(control => control.rect.left >= 0 && control.rect.right <= result.safe.right
    && control.rect.top >= result.safe.top && control.rect.bottom <= result.safe.bottom),
  `${phase}: entire touch targets stay within the simulated safe viewport`)
  assert.ok(result.controls.every(control => control.touchAction === 'manipulation'),
    `${phase}: buttons retain native manipulation touch protection`)
  if (phase === 'playing') assert.ok(result.controls.some(control => !control.disabled && control.name !== 'Sesi aç'),
    'playing: an enabled next input target remains visible')
  assert.deepEqual(result.conflicts, [], `${phase}: sound/rival/welcome/reward/dish overlays do not cover each other, targets or own face`)
  assert.equal(result.touch.body, 'manipulation')
  assert.equal(result.touch.stage, 'pinch-zoom')
  assert.equal(result.touch.select, 'none')
  assert.equal(result.touch.overscroll, 'none')
  assert.equal(result.touch.scrollY + result.touch.scrollTop, 0)
  return result
}

async function checkMobilePortrait(page, context, width, height) {
  const cdp = await context.newCDPSession(page), samples = [], screenshots = []
  const push = state => page.evaluate(state => {
    state.players.forEach(player => { if (player.name === 'Misafir') player.name = 'Sen' })
    window.visualState = state; window.visualRender()
  }, state)
  const photo = async name => {
    if (![320, 390, 430].includes(width)) return
    const file = `mobile-${name}-${width}x${height}.png`
    await page.screenshot({ path: join(artifacts, file) }); screenshots.push(file)
  }
  await page.evaluate(() => {
    document.body.classList.add('is-phone')
    const root = document.querySelector('.seasonal-app'); root.classList.add('is-phone')
    root.style.setProperty('--safe-top', '24px'); root.style.setProperty('--safe-bottom', '20px')
    window.mobileQuality = []
    window.visualWorld.frame(() => {
      const world = window.visualWorld, quality = world.stats.quality, pixelRatio = world.renderer.getPixelRatio()
      if (window.mobileQuality.at(-1)?.quality !== quality) window.mobileQuality.push({ quality, pixelRatio, at: performance.now() })
    })
    window.mobileClock = setInterval(() => { window.visualState.now += 100; window.visualRender() }, 100)
  })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const performanceCase = async name => {
    await page.waitForTimeout(2200)
    const profile = await page.evaluate(async () => {
      const frames = []; let previous = performance.now()
      for (let i = 0; i < 150; i++) {
        await new Promise(requestAnimationFrame)
        const now = performance.now(); frames.push(now - previous); previous = now
      }
      const retained = frames.slice(30), meanFrameMs = retained.reduce((sum, value) => sum + value, 0) / retained.length
      return { meanFrameMs, meanFps: 1000 / meanFrameMs, frameSamples: retained.length,
        devicePixelRatio, pixelRatio: window.visualWorld.renderer.getPixelRatio(),
        quality: window.visualWorld.stats.quality, stats: window.visualWorld.stats,
        visibleDishes: [...document.querySelectorAll('.dish-target')].filter(node => !node.hidden).length,
        visibleStoves: [...document.querySelectorAll('.stove')].filter(node => !node.hidden).length,
        qualitySteps: window.mobileQuality }
    })
    samples.push({ name, ...profile })
    await writeFile(join(artifacts, `mobile-performance-${width}x${height}.json`), JSON.stringify(samples, null, 2))
    assert.equal(profile.devicePixelRatio, 3)
    assert.ok(profile.meanFps >= 30, `${width}×${height} ${name}, DPR3 / CDP4×: ${profile.meanFps.toFixed(2)}fps`)
    return profile
  }
  try {
    const normal = mobileRoom(), boosted = mobileRoom(true), visibility = []
    let state = normal.advance(110_000)
    await push(state)
    const two = await performanceCase('playing-two-stoves')
    assert.equal(two.visibleDishes, 8); assert.equal(two.visibleStoves, 2)
    visibility.push(await mobileComposition(page, 'playing'))
    await checkDishText(page, `DPR3 ${width}×${height}`)
    await photo('playing')
    const ready = Math.min(...state.players.find(player => player.name === 'Misafir').stoves.filter(Boolean).map(pot => pot.ready))
    await push(normal.advance(ready)); await page.waitForTimeout(300)
    await photo('serve')
    await page.evaluate(() => document.activeElement.blur())
    await push(normal.advance(149_000)); await page.waitForTimeout(700)
    visibility.push(await mobileComposition(page, 'playing'))
    assert.ok(visibility.at(-1).toastVisible || visibility.at(-1).feedbackVisible,
      'authoritative additional set shows its milestone or native feedback, with one HUD message at a time')
    assert.equal(visibility.at(-1).rivalVisible, false, 'milestone toast temporarily takes priority over rival HUD')
    assert.ok(visibility.at(-1).camera.z > visibility[0].camera.z + .05, 'street-table pullback progresses with stable own figure')
    const target = await page.locator('.stove[data-stove="0"]').boundingBox()
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart',
      touchPoints: [{ x: target.x + target.width / 2, y: target.y + target.height / 2 }] })
    const held = await page.evaluate(async () => {
      const positions = () => [...document.querySelectorAll('.stove:not([hidden]), .dish-target:not([hidden])')]
        .map(node => { const box = node.getBoundingClientRect(); return [box.x, box.y, box.width, box.height] })
      const before = positions(), camera = [window.visualWorld.camera.zoom, window.visualWorld.camera.position.z]
      for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame)
      return { before, after: positions(), camera, afterCamera: [window.visualWorld.camera.zoom, window.visualWorld.camera.position.z],
        interacting: window.visualWorld.interacting }
    })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    assert.equal(held.interacting, true, 'real CDP touch holds the game interaction guard')
    assert.deepEqual(held.after, held.before, 'native held touch cannot shift cooking targets')
    assert.deepEqual(held.afterCamera, held.camera, 'native held touch freezes camera')
    await page.evaluate(() => document.activeElement.blur())
    if (width <= 375) {
      await page.setViewportSize({ width, height: height - 80 }); await page.waitForTimeout(250)
      visibility.push(await mobileComposition(page, 'playing'))
      await checkDishText(page, `DPR3 simulated browser bars ${width}×${height - 80}`)
      await page.setViewportSize({ width, height }); await page.waitForTimeout(250)
    }
    state = normal.advance(180_000)
    assert.equal(state.phase, 'results')
    assert.equal(state.players.reduce((sum, player) => sum + 1 + player.guests.length, 0), 30,
      'unchanged native default field earns thirty diners')
    assert.equal([...state.players].sort((a, b) => b.score - a.score)[0].name, 'Misafir')
    await push(state); await page.waitForTimeout(700)
    await photo('lanterns')
    const lanternCamera = await page.evaluate(() => ({ zoom: window.visualWorld.camera.zoom, z: window.visualWorld.camera.position.z }))
    await page.waitForTimeout(2200)
    visibility.push(await mobileComposition(page, 'results')); await photo('banquet')
    await page.waitForTimeout(1800)
    visibility.push(await mobileComposition(page, 'results')); await photo('winner')
    assert.ok(visibility.at(-1).camera.zoom > lanternCamera.zoom + .03, 'winner push-in progresses with own winner figure visible')
    if (width <= 375) {
      await page.setViewportSize({ width, height: height - 80 }); await page.waitForTimeout(250)
      visibility.push(await mobileComposition(page, 'results'))
      await page.setViewportSize({ width, height }); await page.waitForTimeout(250)
    }
    await performanceCase('earned-thirty-diner-ending')
    const diners = await page.evaluate(() => {
      let count = 0
      window.visualWorld.scene.traverse(node => { if (/^iftar-seat-\d+$|^iftar-earned-guest-/.test(node.name) && node.visible) count++ })
      return count
    })
    assert.equal(diners, 30)
    await push({ ...boosted.advance(60_000), round: 2 })
    const three = await performanceCase('playing-three-stoves')
    assert.equal(three.visibleDishes, 8); assert.equal(three.visibleStoves, 3)
    visibility.push(await mobileComposition(page, 'playing'))
    assert.equal(visibility.at(-1).rivalVisible, true, 'rival HUD returns after milestone toast ends')
    await sceneCheckpoint(page, 'iftar-sofrasi', 'playing')
    await page.evaluate(() => document.querySelector('.seasonal-stage').dispatchEvent(new CustomEvent('game-feedback', {
      bubbles: true, detail: { message: 'Tebrikler!', target: document.querySelector('.competition-sign') },
    })))
    await page.getByText('Tebrikler!', { exact: true }).waitFor()
    visibility.push(await mobileComposition(page, 'playing'))
    await sceneCheckpoint(page, 'iftar-sofrasi', 'playing')
    await photo('feedback')
    const result = { width, height, cpuThrottle: 4, samples, visibility, held, screenshots, diners,
      source: 'Native seasonalShell receives public self=Sen snapshots through a browser-only fake party socket. Unchanged native six-player rooms; one scripted human and five normal server bots; legal pre-round third-stove choice. Authoritative clock advances in 250ms steps without wall-time waits; presentation and performance samples run at real speed with monotonic 100ms snapshot updates. Separate boosted round follows the completed normal round. A synthetic Tebrikler! game-feedback event explicitly exercises the real shell toast; İftar does not emit that heading automatically. DPR3 and real CDP4× desktop Edge. Native game input held using CDP touch. 24px/20px CSS safe areas and 80px viewport-height reduction simulate insets/browser bars.',
      limitations: 'Projected rig envelopes plus inspected PNGs are not pixel-level depth/occlusion proof. Party transport is synthetic in this fixture; separate native-shell matrices cover it. Real-phone GPU, OS gestures, moving native browser chrome and thumb reach are unproven. No video or full-unit-suite run.' }
    console.log(`${width}×${height}: ${samples.map(sample => `${sample.name} ${sample.meanFps.toFixed(2)}fps / ${sample.meanFrameMs.toFixed(2)}ms / q${sample.quality} / ratio${sample.pixelRatio}`).join('; ')}`)
    return result
  } finally {
    await page.evaluate(() => clearInterval(window.mobileClock)).catch(() => {})
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await cdp.detach()
  }
}

async function checkSafePractice(page, artifacts) {
  await page.evaluate(async () => {
    const { seasonalPlayer } = await import('/src/seasonal.ts')
    window.savedVisualState = window.visualState
    window.visualState = structuredClone(window.visualState)
    window.visualSelf = 'Ayşe'
    window.visualState.players = Array.from({ length: 6 }, (_, i) => seasonalPlayer(i ? `Bilgisayar ${i}` : 'Ayşe', i > 0))
    window.visualState.players[0].boosts = ['stove']
    window.visualState.now = 4000; window.visualState.round = 1
    window.visualRender()
  })
  await page.setViewportSize({ width: 320, height: 568 })
  await page.locator('.seasonal-app').evaluate(root => {
    root.style.setProperty('--safe-top', '24px'); root.style.setProperty('--safe-bottom', '20px')
  })
  await page.waitForTimeout(300)
  const labels = await page.evaluate(() => {
    const expiry = [...document.querySelectorAll('.stove-expiry')].find(label => !label.hidden)
    const identity = [...document.querySelectorAll('.guest-name')].find(label => label.textContent === 'Ayşe' && !label.hidden)
    const a = expiry.getBoundingClientRect(), b = identity.getBoundingClientRect()
    return { expiry: a.toJSON(), identity: b.toJSON(), text: expiry.textContent,
      overlaps: a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top }
  })
  assert.equal(labels.overlaps, false, 'safe-area boosted stove expiry and visible Ayşe identity never overlap')
  assert.match(labels.text, /Komşu ocağı · 71 sn/)
  assert.ok(labels.identity.width >= 30 && labels.identity.height >= 20, 'Ayşe identity remains a readable visible label')
  if (process.env.IFTAR_RESIZE_ONLY === '1') await page.screenshot({ path: join(artifacts, 'safe-area-ayse.png') })
  await checkBoostedLastThirty(page, artifacts)
  await page.evaluate(async () => {
    const { createPractice, nextGuidance } = await import('/src/practice.ts')
    const practice = createPractice('iftar', 0); let at = 0, instruction
    for (let step = 0; step < 100; step++) {
      instruction = nextGuidance(practice.state, 'Sen')
      if (instruction.selector.includes('guest-target')) break
      if (instruction.wait) { at += 1000; practice.tick(at); continue }
      const index = Number(instruction.selector.match(/"(\d+)"/)[1])
      const action = instruction.selector.includes('dish-target')
        ? { kind: 'cook', dish: index, stove: practice.state.players[0].stoves.findIndex(pot => !pot) }
        : { kind: 'serve', stove: index }
      at += 1000
      if (!practice.act(action, at)) throw Error('Native guided-practice action was rejected')
    }
    if (instruction.selector !== '.guest-target[data-guest="1"]') throw Error(`Unexpected native guidance: ${instruction.selector}`)
    window.visualState = practice.state; window.visualSelf = 'Sen'; window.visualRender()
    document.querySelector('.seasonal-app').classList.add('is-practicing', 'has-coach')
    document.querySelector('.seasonal-app').style.setProperty('--safe-top', '0px')
    document.querySelector('.seasonal-app').style.setProperty('--safe-bottom', '0px')
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(1000)
  const practiceShapes = []
  for (const viewport of [{ width: 320, height: 568 }, { width: 360, height: 560 },
    { width: 360, height: 640 }, { width: 375, height: 553 }, { width: 375, height: 667 }]) {
    await page.setViewportSize(viewport)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await checkDishText(page, `native guided practice ${viewport.width}×${viewport.height}`)
    if (viewport.height !== 560 && viewport.height !== 553) continue
    await page.locator('.stove[data-stove="0"]').focus()
    // Replay the verified pre-fix frozen pose, without modifying hitbox dimensions.
    await page.evaluate(({ width, height }) => {
      const world = window.visualWorld, actor = world.scene.getObjectByName('iftar-walker-1')
      const recorded = width === 360 ? { left: 100.1, top: 221.3 } : { left: 108.3, top: 218.3 }
      const point = world.scene.position.clone()
      actor.getWorldPosition(point)
      const base = point.clone().project(world.camera); point.y += 1
      const raised = point.project(world.camera)
      const dy = (raised.y - base.y) * height / 2
      world.place(actor, (recorded.left + 26) / width * 100, (recorded.top + 22 + dy) / height * 100)
    }, viewport)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const shape = await page.evaluate(() => {
      const stove = document.querySelector('.stove[data-stove="0"]').getBoundingClientRect()
      const target = document.querySelector('.guest-target[data-guest="1"]'), guest = target.getBoundingClientRect()
      const dx = Math.max(0, stove.left - guest.right, guest.left - stove.right)
      const dy = Math.max(0, stove.top - guest.bottom, guest.top - stove.bottom)
      return { stove: stove.toJSON(), guest: guest.toJSON(), gap: Math.hypot(dx, dy),
        available: target.classList.contains('can-seat') && !target.hidden && !target.disabled }
    })
    assert.ok(shape.available && shape.guest.width >= 44 && shape.guest.height >= 44, 'native guided-practice guest remains a usable target')
    assert.ok(shape.gap >= 3.9, `native guided practice ${viewport.width}×${viewport.height}: stove and Hasan target need 4px separation: ${JSON.stringify(shape)}`)
    practiceShapes.push({ ...viewport, ...shape })
    if (process.env.IFTAR_RESIZE_ONLY === '1') await page.screenshot({
      path: join(artifacts, `practice-guest-${viewport.width}x${viewport.height}.png`),
    })
  }
  await writeFile(join(artifacts, 'safe-practice-evidence.json'), JSON.stringify({ labels, practiceShapes,
    source: 'Synthetic default-size boosted state for Ayşe; native createPractice/nextGuidance and accepted cooking/serving actions for Hasan. Frozen actor positions replay the verified guided-practice rectangles under stove focus. No game-rule or instructional-clock modifications.' }, null, 2))
  await page.evaluate(() => {
    window.visualState = window.savedVisualState; delete window.visualSelf; window.visualRender()
    document.activeElement.blur()
    const root = document.querySelector('.seasonal-app'); root.classList.remove('is-practicing', 'has-coach')
    root.style.removeProperty('--safe-top'); root.style.removeProperty('--safe-bottom')
  })
}

async function checkBoostedLastThirty(page, artifacts) {
  const evidence = []
  for (const safe of [0, 20]) for (const initialZoom of [1, 1.08, .9]) {
    await page.setViewportSize({ width: 321, height: 568 })
    await page.evaluate(({ safe, initialZoom }) => {
      const root = document.querySelector('.seasonal-app'), world = window.visualWorld
      root.style.setProperty('--safe-top', safe ? '24px' : '0px')
      root.style.setProperty('--safe-bottom', `${safe}px`)
      window.visualState.now = 4000; window.visualState.round++
      world.camera.zoom = initialZoom; world.camera.position.z = initialZoom === 1.08 ? 31.2 : 30
      world.camera.lookAt(0, 0, world.camera.position.z - 30); world.camera.updateProjectionMatrix()
      window.visualRender()
    }, { safe, initialZoom })
    await page.setViewportSize({ width: 320, height: 568 })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    for (const elapsed of [149000, 150000, 179000]) {
      await page.evaluate(elapsed => {
        const world = window.visualWorld
        window.visualState.now = elapsed; window.visualRender()
        world.camera.zoom = .9; world.camera.position.z = 32
        world.camera.lookAt(0, 0, 2); world.camera.updateProjectionMatrix()
      }, elapsed)
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const geometry = await page.evaluate(() => {
        const stoves = [...document.querySelectorAll('.stove:not([hidden])')]
        const dishes = [...document.querySelectorAll('.dish-target:not([hidden])')].slice(0, 4)
        const gaps = []
        for (const stove of stoves) for (const dish of dishes) {
          const a = stove.getBoundingClientRect(), b = dish.getBoundingClientRect()
          if (Math.min(a.right, b.right) > Math.max(a.left, b.left)) {
            gaps.push({ stove: stove.dataset.stove, dish: dish.dataset.dish, gap: b.top - a.bottom,
              stoveRect: a.toJSON(), dishRect: b.toJSON() })
          }
        }
        return { count: stoves.length, gaps, minimumSize: Math.min(...[...stoves, ...dishes]
          .flatMap(target => { const box = target.getBoundingClientRect(); return [box.width, box.height] })) }
      })
      assert.equal(geometry.count, 3, 'boosted last-thirty fixture retains all three authoritative stove targets')
      assert.ok(geometry.minimumSize >= 44, 'last-thirty cooking targets remain at least forty-four pixels')
      assert.ok(geometry.gaps.length >= 6 && geometry.gaps.every(pair => pair.gap >= 6),
        `320×568 boosted last-thirty round/projection: safe=${safe}, initialZoom=${initialZoom}, elapsed=${elapsed}: ${JSON.stringify(geometry)}`)
      await checkDishText(page, `boosted last-thirty 320×568, ${elapsed}`)
      if (safe === 0 && initialZoom === 1 && elapsed === 149000) {
        const held = await page.evaluate(async () => {
          const target = document.querySelector('.stove[data-stove="0"]'), world = window.visualWorld
          const positions = () => [...document.querySelectorAll('.stove:not([hidden]), .dish-target:not([hidden])')]
            .map(target => { const box = target.getBoundingClientRect(); return [box.x, box.y, box.width, box.height] })
          target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 23 }))
          const before = positions(), interacting = world.interacting
          window.visualState.now = 150500; window.visualRender()
          for (let frame = 0; frame < 8; frame++) await new Promise(requestAnimationFrame)
          const after = positions()
          window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 23 }))
          return { before, after, interacting }
        })
        assert.equal(held.interacting, true, 'held boosted-stove touch remains an interaction at the closing boundary')
        assert.deepEqual(held.after, held.before, 'stove and dish targets never shift during the held closing-boundary touch')
      }
      evidence.push({ safe, initialZoom, elapsed, ...geometry })
    }
  }
  await writeFile(join(artifacts, 'boosted-last-thirty-evidence.json'), JSON.stringify({
    synthetic: 'Six-player boosted-stove state; last-thirty and pre-close states; initial/previous-winner/late camera projections; zero and nonzero safe areas.',
    evidence,
  }, null, 2))
}

async function checkExpandedRankings(page, artifacts) {
  await page.evaluate(async count => {
    const { seasonalPlayer } = await import('/src/seasonal.ts')
    window.visualState.players = Array.from({ length: count }, (_, i) => {
      const player = seasonalPlayer(i ? `Bilgisayar ${i}` : 'Sen', i > 0)
      player.guests = [0, 1, 2, 3]; player.courses = [1, 1, 1, 1]
      return player
    })
    window.visualState.phase = 'results'; window.visualState.now = 180000
    window.visualState.resultsAt = 180000
    window.visualRender()
  }, meta.capacity)
  await page.waitForFunction(() => !document.querySelector('.seasonal-app').classList.contains('iftar-results-intro'),
    null, { timeout: 12000 })
  await page.evaluate(() => {
    const root = document.querySelector('.seasonal-app')
    root.classList.add('has-round-ending', 'has-large-results')
    const panel = document.createElement('section'); panel.className = 'seasonal-results'
    panel.style.cssText = 'position:absolute;inset:0;height:100%;margin:0;display:block;background:none'
    const ranking = document.createElement('ol'); ranking.className = 'results-ranking'
    for (const player of window.visualState.players) {
      const row = document.createElement('li'); row.textContent = `${player.name} · ${player.score} puan`
      ranking.append(row)
    }
    const hint = document.createElement('p'); hint.className = 'results-scroll-hint'
    hint.textContent = 'Diğer oyuncular için kaydır'
    hint.style.cssText = 'position:absolute;top:296px;left:8px;right:8px;height:22px;margin:0'
    panel.append(ranking, hint); panel.hidden = true; root.append(panel)
  })
  const evidence = []
  for (const [width, height] of [[360, 560], [375, 553], [320, 568], [390, 844], [430, 932]]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(200)
    await page.waitForFunction(() => [...document.querySelectorAll('.iftar-table-chat')]
      .some(label => !label.hidden && getComputedStyle(label).display !== 'none'))
    const baseline = await page.evaluate(() => {
      const poses = []
      window.visualWorld.scene.traverse(node => {
        if (node.isGroup && node.name.startsWith('character-')) poses.push([node.id, ...node.rotation.toArray().slice(0, 3)])
      })
      return poses
    })
    await page.locator('.seasonal-app').evaluate(root => {
      root.classList.add('results-table-open')
      root.querySelector('.seasonal-results').hidden = false
    })
    await page.waitForTimeout(200)
    assert.equal(await page.locator('.iftar-table-chat:visible').count(), 0,
      `maximum-capacity expanded rankings ${width}×${height}: all cosmetic speech stays hidden`)
    const activity = await page.evaluate(before => {
      let diners = 0, changingJoints = 0
      const previous = new Map(before.map(pose => [pose[0], pose.slice(1)]))
      window.visualWorld.scene.traverse(node => {
        if (/^iftar-seat-\d+$|^iftar-earned-guest-/.test(node.name) && node.visible) diners++
        const pose = previous.get(node.id)
        if (pose && node.rotation.toArray().slice(0, 3).some((angle, i) => Math.abs(angle - pose[i]) > .001)) changingJoints++
      })
      return { diners, changingJoints }
    }, baseline)
    assert.equal(activity.diners, meta.capacity * 5, 'opening rankings preserves every participant and earned diner')
    assert.ok(activity.changingJoints > 0, 'talking and serving joint animation continues beneath rankings')
    await page.screenshot({ path: join(artifacts, `expanded-ranking-${width}x${height}.png`) })
    await page.locator('.seasonal-app').evaluate(root => {
      root.classList.remove('results-table-open')
      root.querySelector('.seasonal-results').hidden = true
    })
    await page.waitForFunction(() => [...document.querySelectorAll('.iftar-table-chat')]
      .some(label => !label.hidden && getComputedStyle(label).display !== 'none'))
    evidence.push({ width, height, ...activity, cosmeticBubblesHidden: true, restoredOnClose: true })
  }
  await writeFile(join(artifacts, 'expanded-ranking-evidence.json'), JSON.stringify({
    synthetic: 'Maximum-capacity participant/earned-diner fixture with real expanded-ranking class and scroll-hint markup.',
    evidence,
  }, null, 2))
}

async function measurePopulatedResults(page, context, width, height) {
  await page.evaluate(async () => {
    const { seasonalPlayer } = await import('/src/seasonal.ts')
    window.visualState.players = Array.from({ length: 6 }, (_, i) => {
      const player = seasonalPlayer(i ? `Bilgisayar ${i}` : 'Sen', i > 0)
      player.guests = [0, 1, 2, 3]; player.courses = [1, 1, 1, 1]
      return player
    })
    window.visualState.phase = 'results'; window.visualState.now = 180000
    window.visualState.resultsAt = window.visualState.now - 4500
    window.visualRender()
  })
  await page.waitForTimeout(4300)
  const diners = await page.evaluate(() => {
    let count = 0
    window.visualWorld.scene.traverse(node => {
      if (/^iftar-seat-\d+$|^iftar-earned-guest-/.test(node.name) && node.visible) count++
    })
    return count
  })
  assert.equal(diners, 30, 'the throttled synthetic results fixture includes six participants and 24 earned guests')
  const actions = await page.evaluate(() => {
    const chat = [...document.querySelectorAll('.iftar-table-chat')].find(label => !label.hidden)
    const box = chat.getBoundingClientRect(), root = document.querySelector('.seasonal-app')
    const bounds = root.getBoundingClientRect(), controls = document.createElement('div')
    controls.className = 'results-view-actions'
    controls.style.cssText = `position:absolute;left:${box.left - bounds.left}px;top:${box.top - bounds.top}px;bottom:auto;right:auto;display:flex;gap:8px;z-index:5`
    for (const text of ['Rekorlar', 'Diğer']) {
      const button = document.createElement('button'); button.textContent = text
      button.style.cssText = 'position:static;transform:none;width:109px;height:44px;min-width:109px;min-height:44px'
      controls.append(button)
    }
    root.append(controls); return controls.className
  })
  await page.waitForTimeout(180)
  const obstructed = await page.evaluate(() => {
    const controls = [...document.querySelectorAll('.results-view-actions button')].map(button => button.getBoundingClientRect())
    return [...document.querySelectorAll('.iftar-table-chat:not([hidden])')].filter(label => {
      const box = label.getBoundingClientRect()
      return controls.some(control => Math.min(box.right, control.right) > Math.max(box.left, control.left)
        && Math.min(box.bottom, control.bottom) > Math.max(box.top, control.top))
    }).map(label => label.textContent)
  })
  assert.deepEqual(obstructed, [], 'only conversational bubbles intersecting real results controls are hidden')
  assert.equal(await page.locator('.street-place.street-name:visible').count(), 6, 'results controls never hide participant names')
  await page.locator(`.${actions}`).evaluate(controls => controls.remove())
  const cdp = await context.newCDPSession(page)
  try {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    const frames = await page.evaluate(async () => {
      const samples = []; let previous = performance.now()
      for (let i = 0; i < 150; i++) {
        await new Promise(requestAnimationFrame)
        const now = performance.now(); samples.push(now - previous); previous = now
      }
      return samples.slice(30)
    })
    const mean = frames.reduce((sum, value) => sum + value, 0) / frames.length
    const fps = 1000 / mean, stats = await page.evaluate(() => window.visualWorld.stats)
    assert.ok(fps >= 30, `populated table under real 4× CDP CPU throttling: ${fps.toFixed(2)} mean fps`)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await cdp.send('HeapProfiler.collectGarbage')
    const heapBefore = (await cdp.send('Runtime.getHeapUsage')).usedSize
    const gpuBefore = await page.evaluate(() => ({ ...window.visualWorld.renderer.info.memory }))
    const rounds = []
    for (let round = 0; round < 5; round++) {
      await page.evaluate(round => {
        window.visualState.phase = 'playing'; window.visualState.round = round + 2
        window.visualRender()
      }, round)
      await page.waitForTimeout(180)
      await page.evaluate(() => {
        window.visualState.phase = 'results'
        window.visualState.resultsAt = window.visualState.now - 4500
        window.visualRender()
      })
      await page.waitForTimeout(2300)
      rounds.push(await page.evaluate(() => {
        let diners = 0
        window.visualWorld.scene.traverse(node => {
          if (/^iftar-seat-\d+$|^iftar-earned-guest-/.test(node.name) && node.visible) diners++
        })
        return { ...window.visualWorld.renderer.info.memory, diners }
      }))
    }
    await page.waitForTimeout(1200)
    await cdp.send('HeapProfiler.collectGarbage')
    const heapAfter = (await cdp.send('Runtime.getHeapUsage')).usedSize
    const gpuAfter = await page.evaluate(() => ({ ...window.visualWorld.renderer.info.memory }))
    assert.ok(Math.max(...rounds.map(round => round.geometries)) - Math.min(...rounds.map(round => round.geometries)) <= 1,
      'five synthetic transitions reuse GPU geometry, allowing one lower-detail sphere')
    assert.ok(rounds.every(round => round.textures === gpuBefore.textures) && gpuAfter.textures === gpuBefore.textures,
      'five synthetic transitions retain no additional GPU textures')
    assert.ok(rounds.every(round => round.diners === 30), 'each synthetic result transition repopulates all 30 diners')
    assert.ok(gpuAfter.geometries - gpuBefore.geometries <= 1 && heapAfter - heapBefore < 3 * 1024 * 1024,
      'five synthetic transitions retain no unbounded GPU or heap allocations')
    return { width, height, diners, cpuThrottle: 4, meanFps: fps, samples: frames.length, stats,
      gpuBefore, gpuAfter, rounds, heapBefore, heapAfter,
      synthetic: 'Six-participant, 24-earned-guest results fixture; real CDP 4× CPU throttling; five synthetic phase/round transitions. Desktop Edge, not phone or production-round evidence.' }
  } finally {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await cdp.detach()
  }
}

async function checkDishText(page, checkpoint) {
  const problems = await page.evaluate(() => {
    const labels = [...document.querySelectorAll('.dish-target:not([hidden]) .dish-name')]
    const problems = [], ink = []
    for (const label of labels) {
      const title = label.querySelector('.dish-title'), time = label.querySelector('.dish-time')
      if (!title || !time) { problems.push({ text: label.textContent, reason: 'missing separate name/time lines' }); continue }
      for (const leaf of [title, time]) {
        const font = Number.parseFloat(getComputedStyle(leaf).fontSize)
        if (font < 12) problems.push({ text: leaf.textContent, reason: 'actual dish text leaf must be at least twelve pixels', font })
      }
      const titleRange = document.createRange(), timeRange = document.createRange()
      titleRange.selectNodeContents(title); timeRange.selectNodeContents(time)
      const names = [...titleRange.getClientRects()].filter(rect => rect.width > 0)
      const times = [...timeRange.getClientRects()].filter(rect => rect.width > 0)
      const box = label.getBoundingClientRect()
      if (names.length !== 1 || times.length !== 1 || !/^\d+ sn$/.test(time.textContent)
        || names[0]?.top >= times[0]?.top) {
        problems.push({ text: label.textContent, reason: 'name and seconds must each occupy exactly one ordered line' })
      }
      for (const rect of [...names, ...times]) {
        if (rect.left < box.left - .1 || rect.right > box.right + .1) {
          problems.push({ text: label.textContent, reason: 'projected ink escapes its cream label',
            ink: [rect.left, rect.right, rect.width], label: [box.left, box.right, box.width],
            font: getComputedStyle(label).fontSize })
        }
        ink.push({ label, rect, text: label.textContent })
      }
    }
    for (let i = 0; i < ink.length; i++) for (let j = i + 1; j < ink.length; j++) {
      const a = ink[i], b = ink[j]
      if (a.label === b.label) continue
      const verticalOverlap = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top)
      const horizontalGap = Math.max(a.rect.left - b.rect.right, b.rect.left - a.rect.right)
      if (verticalOverlap > 0 && horizontalGap < 4) {
        problems.push({ text: [a.text, b.text], reason: 'neighbouring projected text needs a real four-pixel gap', horizontalGap })
      }
    }
    return problems
  })
  assert.deepEqual(problems, [], `${checkpoint}: crisp, separate dish-name/time lines and projected neighbour clearance`)
}

function resolveFfmpeg() {
  const require = createRequire(import.meta.url)
  const root = dirname(require.resolve('playwright-core/package.json'))
  let registry
  try { ({ registry } = require(join(root, 'lib', 'server', 'registry', 'index.js'))) }
  catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error
    registry = require(join(root, 'lib', 'coreBundle.js')).registry.registry
  }
  return registry.findExecutable('ffmpeg').executablePath()
}

async function encodeRecording(samples, start, path, recordedDuration) {
  const duration = recordedDuration ?? performance.now() - start
  const executable = await resolveFfmpeg()
  const ffmpeg = spawn(executable, ['-loglevel', 'error', '-f', 'image2pipe', '-framerate', '10',
    '-vcodec', 'mjpeg', '-i', 'pipe:0', '-c:v', 'libvpx-vp9', '-b:v', '1M', '-y', path],
  { stdio: ['pipe', 'ignore', 'inherit'] })
  const result = once(ffmpeg, 'close')
  let index = 0
  for (let at = 0; at < duration; at += 100) {
    while (index + 1 < samples.length && samples[index + 1].at <= at) index++
    if (!ffmpeg.stdin.write(samples[index].image)) await once(ffmpeg.stdin, 'drain')
  }
  ffmpeg.stdin.end()
  assert.equal((await result)[0], 0, 'local real-speed screenshot video encoded successfully')
}

async function capturedAudioSignal(page, audioPath) {
  const bytes = await readFile(audioPath)
  return page.evaluate(async values => {
    const decoded = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(Uint8Array.from(values).buffer)
    let peak = 0, sum = 0, samples = 0
    for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
      for (const value of decoded.getChannelData(channel)) {
        peak = Math.max(peak, Math.abs(value)); sum += value * value; samples++
      }
    }
    return { bytes: values.length, peak, rms: Math.sqrt(sum / samples), decodedSamplesDuration: decoded.duration }
  }, [...bytes])
}

async function verifyRecordedMux(rawVideo, finalVideo, artifacts, prefix = 'actual-last-frame') {
  const executable = await resolveFfmpeg()
  function duration(path) {
    const result = spawnSync(executable, ['-hide_banner', '-i', path], { encoding: 'utf8' })
    if (result.error) throw result.error
    const match = result.stderr.match(/Video:[\s\S]*?DURATION\s*:\s*([\d:.]+)/)
    assert.ok(match, 'FFmpeg reports the captured video stream duration')
    return match[1]
  }
  const rawVideoDuration = duration(rawVideo), muxedVideoDuration = duration(finalVideo)
  assert.equal(muxedVideoDuration, rawVideoDuration, 'audio mux retains the complete raw video stream')
  const [hours, minutes, seconds] = rawVideoDuration.split(':').map(Number)
  const atSeconds = Math.max(0, hours * 3600 + minutes * 60 + seconds - .15)
  const raw = join(artifacts, `${prefix}-raw.png`), muxed = join(artifacts, `${prefix}-mux.png`)
  for (const [video, image] of [[rawVideo, raw], [finalVideo, muxed]]) {
    const result = spawnSync(executable, ['-loglevel', 'error', '-i', video, '-ss', String(atSeconds),
      '-frames:v', '1', '-f', 'image2', '-y', image], { encoding: 'utf8' })
    if (result.error) throw result.error
    assert.equal(result.status, 0, result.stderr)
  }
  const hash = async path => createHash('sha256').update(await readFile(path)).digest('hex')
  const sha256 = await hash(raw)
  assert.equal(await hash(muxed), sha256, 'audio mux preserves the identical complete ending frame')
  return { rawVideoDuration, muxedVideoDuration, fullVideoEndingPreserved: true,
    lastFrame: { atSeconds, raw: basename(raw), muxed: basename(muxed), identical: true, sha256 } }
}

async function recorderSmoke(browser, artifacts) {
  const { installAudioCapture, finishAudioCapture } = await import('./review/capture-audio.mjs')
  const context = await browser.newContext({ viewport: { width: 160, height: 120 } })
  const videoStarted = Date.now(), page = await context.newPage()
  await installAudioCapture(page)
  try {
    await page.route('**/recorder-smoke', route => route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><button>Sesi aç</button><canvas width="160" height="60"></canvas>' }))
    await page.goto('http://127.0.0.1:5292/recorder-smoke')
    await page.evaluate(() => {
      document.querySelector('button').onclick = () => {
        const audio = new AudioContext(), oscillator = audio.createOscillator(), gain = audio.createGain()
        gain.gain.value = .08; oscillator.connect(gain); gain.connect(audio.destination)
        oscillator.start(); oscillator.stop(audio.currentTime + .2)
      }
      const canvas = document.querySelector('canvas'), context = canvas.getContext('2d')
      function draw(time) {
        context.fillStyle = '#ecd5a2'; context.fillRect(0, 0, 160, 60)
        context.fillStyle = '#63384f'; context.fillRect(time / 20 % 140, 20, 20, 20)
        requestAnimationFrame(draw)
      }
      requestAnimationFrame(draw)
    })
    const start = performance.now() - (Date.now() - videoStarted), samples = []
    samples.push({ at: performance.now() - start, image: await page.screenshot({ type: 'jpeg' }) })
    await page.getByRole('button', { name: 'Sesi aç', exact: true }).click()
    for (let i = 0; i < 12; i++) {
      samples.push({ at: performance.now() - start, image: await page.screenshot({ type: 'jpeg' }) })
      await page.waitForTimeout(100)
    }
    const duration = performance.now() - start
    const raw = join(artifacts, 'recorder-smoke-raw.webm'), final = join(artifacts, 'recorder-smoke.webm')
    const audio = join(artifacts, 'recorder-smoke-audio.webm')
    const mux = await finishAudioCapture(page, videoStarted, raw, final, audio)
    const signal = await capturedAudioSignal(page, audio)
    assert.ok(signal.peak > .01 && signal.rms > .0001, 'synthetic player-enabled tone is recorded')
    await context.close()
    await encodeRecording(samples, start, raw, duration)
    await mux()
    const ending = await verifyRecordedMux(raw, final, artifacts, 'recorder-smoke-last-frame')
    await writeFile(join(artifacts, 'recorder-smoke-evidence.json'), JSON.stringify({
      synthetic: 'Short synthetic tone and moving canvas; no game round or approved clip regenerated.',
      audioRecorded: true, signal, ...ending,
    }, null, 2))
    console.log('Portable synthetic recorder smoke passed: audible track, complete duration and identical ending.')
  } finally {
    await context.close()
  }
}

async function recordActualRound(browser, artifacts) {
  const { installAudioCapture, finishAudioCapture } = await import('./review/capture-audio.mjs')
  const room = definition.createRoom('studio')
  const humans = ['Misafir']
  let now = 1_000_000, running = false, timer
  humans.forEach(name => room.join(name, now))
  now += 10_000; room.expire(now)
  const initial = room.snapshot(now)
  assert.equal(initial.players.length, rules.bots)
  assert.equal(initial.players.filter(player => player.bot).length, rules.bots - humans.length)
  const actions = [], errors = []
  function advance(until) {
    while (now < until && room.snapshot(now).phase === 'playing') {
      now = Math.min(until, now + 250)
      room.expire(now)
      if (room.snapshot(now).phase !== 'playing') break
      for (const [style, name] of humans.entries()) {
        let player = room.snapshot(now).players.find(player => player.name === name)
        const elapsed = now - initial.starts
        function act(action) { room.act(name, action, now); actions.push({ name, elapsed, ...action }) }
        for (let stove = 0; stove < 2; stove++) {
          const pot = player.stoves[stove]
          if (pot && elapsed >= pot.ready) act({ kind: 'serve', stove })
          player = room.snapshot(now).players.find(player => player.name === name)
          if (!player.stoves[stove] && elapsed < 150_000) {
            const counts = player.courses.map((count, course) => count + player.stoves.filter(pot => pot && dishes[pot.dish].course === course).length)
            const course = counts.indexOf(Math.min(...counts)), dish = course * 2 + style % 2
            if (elapsed + dishes[dish].seconds * 1000 <= 150_000) act({ kind: 'cook', dish, stove })
          }
          player = room.snapshot(now).players.find(player => player.name === name)
        }
        for (const [guest, visitor] of guests.entries()) {
          if (elapsed >= visitor.at && elapsed < visitor.until && !player.guests.includes(guest)
            && player.guests.length < Math.min(8, Math.min(...player.courses) * 2)) {
            act({ kind: 'seat', guest })
            player = room.snapshot(now).players.find(player => player.name === name)
          }
        }
      }
    }
    if (room.snapshot(now).phase === 'results') running = false
  }
  const api = createHttpServer(async (request, response) => {
    response.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:5292')
    response.setHeader('Access-Control-Allow-Headers', 'content-type')
    response.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
    if (request.method === 'OPTIONS') { response.writeHead(204).end(); return }
    try {
      if (request.url === '/run') running = true
      if (request.url === '/action') {
        const chunks = []; for await (const chunk of request) chunks.push(chunk)
        room.act('Misafir', JSON.parse(Buffer.concat(chunks).toString()), now)
      }
      response.setHeader('Content-Type', 'application/json')
      response.end(JSON.stringify(room.snapshot(now)))
    } catch (error) { response.writeHead(400).end(JSON.stringify({ error: error.message })) }
  })
  api.listen(5293, '127.0.0.1'); await once(api, 'listening')
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const videoStarted = Date.now()
  const page = await context.newPage()
  await installAudioCapture(page)
  await page.addInitScript(() => {
    let world
    Object.defineProperty(window, 'visualWorld', { configurable: true, get: () => world,
      set: value => { world = value; window.worldMounts = (window.worldMounts || 0) + 1 } })
  })
  page.on('pageerror', error => errors.push(error.message))
  let recording = false, recorder, finishCapture
  try {
    await context.route('**/actual-round', route => route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body class="seasonal"><main id="scene"><div class="seasonal-app iftar-sofrasi has-player" data-phase="playing"><div class="seasonal-stage"></div></div></main>' }))
    await context.route('**/src/seasonal-world.ts', async route => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace(/return \{\s*scene,/, 'return window.visualWorld = { scene,') })
    })
    await context.route('**/__iftar/*', async route => {
      const request = route.request(), path = new URL(request.url()).pathname.replace('/__iftar', '')
      const response = await fetch(`http://127.0.0.1:5293${path}`, { method: request.method(), body: request.postData() })
      await route.fulfill({ status: response.status, contentType: 'application/json', body: await response.text() })
    })
    await page.goto('http://127.0.0.1:5292/actual-round')
    await page.evaluate(async () => {
      await import('/src/seasonal.css')
      const style = document.createElement('style'); style.textContent = '*{box-sizing:border-box}#scene{width:100vw!important;height:100dvh!important}'
      document.head.append(style)
      const { default: client } = await import('/games/iftar-sofrasi/client.ts')
      const render = client.mount(document.querySelector('.seasonal-stage'), {
        capture: false, self: () => 'Misafir', send: action => fetch('/__iftar/action', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(action),
        }),
      })
      window.actualPoll = async () => {
        window.actualState = await (await fetch('/__iftar/snapshot')).json()
        window.actualPhases ??= []
        if (window.actualPhases.at(-1) !== window.actualState.phase) window.actualPhases.push(window.actualState.phase)
        document.querySelector('.seasonal-app').dataset.phase = window.actualState.phase
        render(window.actualState)
      }
      await window.actualPoll()
      window.actualTimer = setInterval(window.actualPoll, 100)
    })
    await page.locator('.world-canvas').waitFor()
    await page.waitForTimeout(200)
    await page.evaluate(() => {
      window.worldGaps = 0
      window.visualWorld.frame(() => { if (window.visualWorld.renderer.info.render.triangles < 10000) window.worldGaps++ })
    })
    const canvas = await page.locator('.world-canvas').elementHandle()
    for (const [width, height] of [[320, 568], [430, 932], [390, 844]]) {
      await page.setViewportSize({ width, height }); await page.waitForTimeout(150)
      await checkDishText(page, `actual round ${width}×${height}`)
      assert.equal(await page.evaluate(canvas => window.visualWorld.canvas === canvas
        && window.visualWorld.renderer.info.render.triangles > 10000, canvas), true,
      'actual snapshots and resizes preserve the same populated renderer')
    }
    const start = performance.now() - (Date.now() - videoStarted), samples = []
    recording = true
    recorder = (async () => {
      while (recording) {
        samples.push({ at: performance.now() - start, image: await page.screenshot({ type: 'jpeg', quality: 85 }) })
        await new Promise(resolve => setTimeout(resolve, 100))
      }
    })()
    await page.getByRole('button', { name: 'Sesi aç', exact: true }).click()
    const realStart = performance.now()
    timer = setInterval(() => { if (running) advance(Math.min(initial.ends, initial.starts + (performance.now() - realStart) * 10)) }, 40)
    await fetch('http://127.0.0.1:5293/run')
    await page.waitForFunction(() => Math.min(...window.actualState.players.find(player => player.name === 'Misafir').courses) >= 1)
    await page.waitForTimeout(150)
    await page.screenshot({ path: join(artifacts, 'actual-serving-390.png') })
    await page.waitForFunction(() => window.actualState.now - window.actualState.starts >= 100000)
    await checkDishText(page, 'actual late round 390×844')
    await page.screenshot({ path: join(artifacts, 'actual-playing-390.png') })
    await page.waitForFunction(() => window.actualState.phase === 'results', null, { timeout: 25000 })
    await page.waitForTimeout(500)
    const first = await page.evaluate(() => ({
      confetti: window.visualWorld.scene.getObjectByName('iftar-confetti').visible,
      people: window.visualWorld.scene.getObjectByName('iftar-seat-0').visible,
      lanterns: (() => { let count = 0; window.visualWorld.scene.traverse(node => { if (node.name === 'iftar-banquet-lantern' && node.visible) count++ }); return count })(),
    }))
    assert.equal(first.confetti, false); assert.equal(first.people, false); assert.ok(first.lanterns > 0 && first.lanterns < 18)
    await page.waitForTimeout(1200)
    await page.screenshot({ path: join(artifacts, 'actual-lanterns-390.png') })
    await page.waitForTimeout(2900)
    const state = room.snapshot(now), expected = state.players.length + state.players.reduce((sum, player) => sum + player.guests.length, 0)
    const ending = await page.evaluate(() => {
      let diners = 0; window.visualWorld.scene.traverse(node => {
        if (/^iftar-seat-\d+$|^iftar-earned-guest-/.test(node.name) && node.visible) diners++
      })
      return { diners, confetti: window.visualWorld.scene.getObjectByName('iftar-confetti').visible,
        stats: window.visualWorld.stats, rounds: window.actualState.round,
        worldMounts: window.worldMounts, worldGaps: window.worldGaps, phases: window.actualPhases,
        clipped: [...document.querySelectorAll('.street-place:not([hidden])')].filter(name => {
          const box = name.getBoundingClientRect(); return box.width && (box.left < 0 || box.right > innerWidth)
        }).map(name => name.textContent) }
    })
    assert.equal(ending.diners, expected)
    assert.equal(ending.confetti, true)
    assert.deepEqual(ending.clipped, [])
    assert.equal(ending.rounds, 1)
    assert.equal(ending.worldMounts, 1)
    assert.equal(ending.worldGaps, 0)
    assert.deepEqual(ending.phases, ['playing', 'results'])
    assert.equal(await page.evaluate(canvas => canvas === window.visualWorld.canvas, canvas), true,
      'the actual ending never removes or remounts its world')
    await page.screenshot({ path: join(artifacts, 'actual-winner-390.png') })
    await page.waitForTimeout(1600)
    await page.screenshot({ path: join(artifacts, 'actual-table-390.png') })
    recording = false; await recorder
    const durationSeconds = (performance.now() - start) / 1000
    const silentVideo = join(artifacts, 'iftar-actual-round-390-silent.webm')
    const finalVideo = join(artifacts, 'iftar-actual-round-390.webm')
    const audioPath = join(artifacts, 'iftar-actual-round-390-audio.webm')
    const muxAudio = await finishAudioCapture(page, videoStarted, silentVideo, finalVideo, audioPath)
    const audioSignal = await capturedAudioSignal(page, audioPath)
    assert.ok(audioSignal.peak > .01 && audioSignal.rms > .0001, 'player-enabled generated game audio is recorded')
    finishCapture = async () => {
      await encodeRecording(samples, start, silentVideo, durationSeconds * 1000)
      await muxAudio()
      const ending = await verifyRecordedMux(silentVideo, finalVideo, artifacts)
      const evidencePath = join(artifacts, 'actual-round-evidence.json')
      const evidence = JSON.parse(await readFile(evidencePath, 'utf8'))
      evidence.audioRecorded = true
      evidence.audioCapture = { ...audioSignal, ...ending, playerEnabled: true, harnessOnly: true,
        finalVideo: basename(finalVideo), silentVideo: basename(silentVideo), audioPath: basename(audioPath),
        timeline: 'Video starts at newPage wall time; prelude and AudioContext timestamp aligned; stream-copy mux after context close.' }
      await writeFile(evidencePath, JSON.stringify(evidence, null, 2))
    }
    await page.evaluate(() => {
      let frames = 90
      window.visualWorld.frame(() => {
        if (frames-- > 0) {
          const until = performance.now() + 40
          while (performance.now() < until) {}
        }
      })
    })
    await page.waitForFunction(() => window.visualWorld.stats.quality === 2, null, { timeout: 10000 })
    const safeguards = await page.evaluate(() => ({
      quality: window.visualWorld.stats.quality, shadows: window.visualWorld.renderer.shadowMap.enabled,
      pixelRatio: window.visualWorld.renderer.getPixelRatio(), now: window.actualState.now,
    }))
    assert.ok(safeguards.pixelRatio <= .8 && !safeguards.shadows, 'measured synthetic overload reduces detail without changing rules')
    assert.equal(safeguards.now, state.now, 'the accelerated server clock stays frozen at results throughout the ending')
    assert.deepEqual(errors, [])
    await writeFile(join(artifacts, 'actual-round-evidence.json'), JSON.stringify({
      source: 'Actual default İftar createRoom(studio); unmodified actions, scoring and normal bot ticks. Isolated HTTP fixture, not production transport.',
      field: { humans: humans.length, bots: initial.players.filter(player => player.bot).length, defaultAutofillMinimum: rules.bots },
      acceleration: '10× authoritative server clock; 1× presentation; player-enabled generated game audio. Video frame rate is not asserted.',
      priorBlankFrame: 'Previous synthetic recording explicitly removed the canvas and remounted capture, and toggled results→playing→results. None occurs in this actual round.',
      first, ending, safeguards: { ...safeguards, syntheticOverloadAfterRecording: true },
      expectedDiners: expected, finalState: state, actions, durationSeconds,
    }, null, 2))
    console.log(`Actual default İftar round: ${humans.length} scripted human + ${rules.bots - humans.length} normal server bots; ${expected} authoritative diners; clock frozen at results.`)
  } finally {
    recording = false; clearInterval(timer)
    await recorder?.catch(() => {})
    await context.close()
    api.close(); await once(api, 'close')
    await finishCapture?.()
  }
}
