import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { elders } from '../games/bayram-ziyareti/shared.ts'

// Source-only fixture: no dist rebuild, application server, room or host contact.
const port = Number(process.env.BAYRAM_HAND_PORT || 5278)
const artifacts = process.env.ARTIFACT_DIR || 'bayram-hand-artifacts'
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port, strictPort: true } })
await server.listen()
await mkdir(artifacts, { recursive: true })
const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
const results = []
const sizes = process.env.BAYRAM_HAND_MATRIX === '1'
  ? [[320, 568], [360, 560], [360, 640], [375, 553], [375, 667], [390, 664], [390, 844], [412, 732], [430, 932], [1080, 1920]]
  : [[320, 568], [390, 844], [430, 932]]
try {
  for (const [width, height] of sizes) {
    const capture = width === 1080
    const context = await browser.newContext({ viewport: { width, height }, isMobile: !capture, hasTouch: !capture,
      reducedMotion: 'no-preference', deviceScaleFactor: 1 })
    await context.route('**/hand-fixture', route => route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="seasonal"><main id="scene"><div class="seasonal-app bayram-ziyareti has-player"><div class="seasonal-stage"></div></div></main></body></html>' }))
    await context.route('**/src/seasonal-world.ts', async route => {
      const response = await route.fetch()
      const body = (await response.text()).replace(/return \{\s*scene,/, 'window.handWorld = { scene, camera, renderer }; return { scene,')
      await route.fulfill({ response, body })
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(`http://127.0.0.1:${port}/hand-fixture`)
    await page.evaluate(async capture => {
      await import('/src/seasonal.css')
      const style = document.createElement('style')
      style.textContent = '#scene{width:100vw!important;height:100dvh!important}'
      document.head.append(style)
      const { default: client } = await import('/games/bayram-ziyareti/client.ts')
      const { seasonalPlayer } = await import('/src/seasonal.ts')
      const root = document.querySelector('.seasonal-stage')
      window.handCommands = []
      window.handFeedback = []
      root.addEventListener('game-feedback', e => window.handFeedback.push(e.detail.message))
      const player = seasonalPlayer('Sen')
      player.home = 0; player.walkingUntil = 1000; player.greetingUntil = 8000
      window.handState = { type: 'state', kind: 'bayram', now: 500, count: 1, feed: [], phase: 'playing',
        starts: 0, ends: 180000, next: 0, resultsAt: 0, round: 0, players: [player], queue: [], totals: {}, street: 0 }
      const render = client.mount(root, { capture, self: () => 'Sen', send: a => {
        window.handCommands.push(a)
        window.handCoach?.act(a)
      } })
      window.handRender = render
      render(window.handState)
      window.handArrive = (home = 0) => {
        player.home = home; player.gestures = []; player.seen = []; player.tea = false
        window.handState.now = 1200
        render(window.handState)
      }
    }, capture)
    await page.locator('.world-canvas').waitFor()
    await page.evaluate(() => window.handArrive())
    await page.locator('.hand-target').waitFor()
    await page.waitForTimeout(180)
    if (!capture) {
      await page.getByRole('button', { name: 'Elini öperek selamla', exact: true }).click({ timeout: 1500 })
      const positions = await page.locator('.hand-target').evaluate(async target => {
        const points = []
        for (let i = 0; i < 12; i++) {
          await new Promise(requestAnimationFrame)
          const b = target.getBoundingClientRect()
          points.push([b.x, b.y])
        }
        return points
      })
      assert.ok(positions.every(([x, y]) => x === positions[0][0] && y === positions[0][1]),
        'offered hand and greeting target stay still between normal-motion input frames')
    }
    for (let variant = 0; variant < 8; variant++) {
      await page.evaluate(home => window.handArrive(home), variant)
      await page.waitForTimeout(100)
      assert.equal(await page.locator('.doorway-line strong').innerText(), elders[variant].name)
      const geometry = await page.evaluate(() => {
        const world = window.handWorld
        const elder = world.scene.getObjectByName('bayram-elder')
        if (!elder) return { right: false, left: false }
        const right = elder.getObjectByName('elder-right-arm')
        const left = elder.getObjectByName('elder-left-arm')
        const hand = elder.getObjectByName('elder-offered-hand')
        const player = world.scene.getObjectByName('player-right-hand')
        const project = object => {
          const p = object.position.clone(); object.getWorldPosition(p); p.project(world.camera)
          return { x: (p.x + 1) * innerWidth / 2, y: (1 - p.y) * innerHeight / 2 }
        }
        return { right: !!right, left: !!left, arms: elder.children.filter(c => /elder-(right|left)-arm/.test(c.name)).length,
          variant: elder.getObjectByName('elder-look')?.userData.variant,
          male: !!elder.getObjectByName('elder-moustache'),
          scarf: !!elder.getObjectByName('elder-headscarf'),
          elbows: !!right?.getObjectByName('elder-right-elbow') && !!left?.getObjectByName('elder-left-elbow'),
          knees: !!elder.getObjectByName('elder-right-knee') && !!elder.getObjectByName('elder-left-knee'),
          hand: hand && project(hand), shoulder: right && project(right), playerRight: !!player,
          palm: hand && hand.children.find(c => c.name === 'offered-palm')?.scale.toArray() }
      })
      assert.equal(geometry.right, true, 'elder must offer her connected anatomical RIGHT arm, not a third arm')
      assert.equal(geometry.variant, variant, `${elders[variant].name} has the corresponding distinct figure`)
      assert.equal(geometry.male, variant % 2 === 1, `${elders[variant].name} has the correct gendered appearance`)
      assert.equal(geometry.scarf, variant === 2 || variant === 6, 'only the two scarf variants have that silhouette')
      assert.equal(geometry.left, true, 'elder retains one naturally resting left arm')
      assert.equal(geometry.arms, 2, 'exactly two elder arms')
      assert.equal(geometry.elbows, true, 'both fitted elder arms have connected elbow joints')
      assert.equal(geometry.knees, true, 'elders share jointed legs rather than sliding static limbs')
      assert.equal(geometry.playerRight, true, 'player gesture uses a right hand')
      assert.ok(geometry.palm[1] < geometry.palm[0] && geometry.palm[1] < geometry.palm[2], 'palm is down, not an upright stop sign')
      const boxes = await page.locator('.hand-target, .heart-target, .tray-target, .tea-target').evaluateAll(nodes =>
        nodes.filter(n => !n.hidden).map(n => {
          const b = n.getBoundingClientRect()
          return { name: n.className, x: b.x, y: b.y, right: b.right, bottom: b.bottom, width: b.width, height: b.height }
        }))
      const handBox = boxes.find(b => b.name.includes('hand-target'))
      const ring = await page.locator('.greeting-ring').boundingBox()
      await page.screenshot({ path: join(artifacts, `ring-${variant}-${width}x${height}.png`) })
      assert.ok(Math.abs(ring.x + ring.width / 2 - geometry.hand.x) < 2
        && Math.abs(ring.y + ring.height / 2 - geometry.hand.y) < 2,
      'progress ring is centred around the real offered right hand')
      assert.ok(geometry.hand.x < width * .5, `anatomical right offered hand is on screen LEFT: ${JSON.stringify({ width, height, geometry, boxes })}`)
      assert.ok(Math.abs(handBox.x + handBox.width / 2 - geometry.hand.x) < 2, 'target stays attached to real hand')
      for (const box of boxes) {
        assert.ok(box.width >= 44 && box.height >= 44, `${box.name}: 44px touch target`)
        assert.ok(box.x >= 0 && box.y >= 0 && box.right <= width && box.bottom <= height, `${box.name}: inside viewport ${JSON.stringify({ width, height, variant, geometry, boxes })}`)
        if (box !== handBox) assert.ok(box.right <= handBox.x || box.x >= handBox.right || box.bottom <= handBox.y || box.y >= handBox.bottom,
          `${box.name}: outside offered hand/ring path`)
      }
      assert.equal(await page.locator('.world-cue').isVisible(), false, 'walking cue clears upon arrival')
      await page.screenshot({ path: join(artifacts, `elder-${variant}-${width}x${height}.png`) })
      {
        const clip = { x: Math.max(0, geometry.hand.x - width * .19), y: Math.max(0, geometry.hand.y - height * .22),
          width: width * .68, height: height * .43 }
        clip.width = Math.min(clip.width, width - clip.x); clip.height = Math.min(clip.height, height - clip.y)
        await page.screenshot({ path: join(artifacts, `closeup-${variant}-${width}x${height}.png`), clip })
      }
    }
    if (!capture) {
      await page.evaluate(() => window.handArrive(0))
      const hand = page.locator('.hand-target')
      const b = await hand.boundingBox()
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
      await page.mouse.down()
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 45)
      await page.screenshot({ path: join(artifacts, `kiss-${width}x${height}.png`) })
      await page.mouse.up()
      assert.deepEqual(await page.evaluate(() => window.handCommands.at(-1)), { kind: 'greet', gesture: 'down' })
      await page.evaluate(() => {
        window.handState.players[0].gestures = ['down']; window.handState.players[0].seen = [1200]
        window.handState.now = 5200; window.handRender(window.handState)
      })
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
      await page.mouse.down()
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 45)
      await page.screenshot({ path: join(artifacts, `forehead-${width}x${height}.png`) })
      await page.mouse.up()
      assert.deepEqual(await page.evaluate(() => window.handCommands.at(-1)), { kind: 'greet', gesture: 'up' })
      await page.evaluate(() => window.handArrive())
      await hand.click()
      assert.deepEqual(await page.evaluate(() => window.handCommands.at(-1)), { kind: 'greet', gesture: 'tap' })
      await page.evaluate(async () => {
        localStorage.setItem('practice-v1:bayram-ziyareti', 'complete')
        const { seasonalCoach } = await import('/src/seasonal-coach.ts')
        const app = document.querySelector('.seasonal-app'), stage = document.querySelector('.seasonal-stage')
        window.handCoach = seasonalCoach(app, stage, 'bayram-ziyareti', 'bayram', window.handRender, () => {})
        window.handState.now = 500; window.handRender(window.handState)
        stage.dispatchEvent(new CustomEvent('game-feedback', { detail: { message: 'Kapıya gidiyorsun!' } }))
      })
      assert.match(await page.locator('.object-feedback').innerText(), /Kapıya gidiyorsun/)
      await page.evaluate(() => window.handArrive())
      assert.equal(await page.locator('.object-feedback').isVisible(), false, 'walking toast clears immediately without covering the elder')
      await page.screenshot({ path: join(artifacts, `arrival-${width}x${height}.png`) })
      await page.getByRole('button', { name: 'Nasıl oynanır? Alıştırmayı aç' }).click()
      await page.locator('.house[data-home="0"]').click()
      await page.locator('.hand-target').waitFor()
      assert.equal(await page.evaluate(() => !!window.handWorld.scene.getObjectByName('bayram-elder').getObjectByName('elder-offered-hand')), true,
        'native practice uses the corrected connected right hand')
      await page.screenshot({ path: join(artifacts, `practice-${width}x${height}.png`) })
      const practiceHand = await page.locator('.hand-target').boundingBox()
      const practiceClip = { x: Math.max(0, practiceHand.x - width * .1), y: Math.max(0, practiceHand.y - height * .22),
        width: width * .72, height: height * .43 }
      practiceClip.width = Math.min(practiceClip.width, width - practiceClip.x)
      practiceClip.height = Math.min(practiceClip.height, height - practiceClip.y)
      await page.screenshot({ path: join(artifacts, `practice-closeup-${width}x${height}.png`), clip: practiceClip })
      await page.locator('.hand-target').click()
      assert.deepEqual(await page.evaluate(() => window.handCommands.at(-1)), { kind: 'greet', gesture: 'tap' },
        'practice retains its tap alternative')
      await page.evaluate(() => {
        window.handState.players[0].gestures = ['tap']; window.handRender(window.handState)
      })
      await hand.click()
      assert.deepEqual(await page.evaluate(() => window.handCommands.at(-1)), { kind: 'greet', gesture: 'tap' })
    }
    assert.deepEqual(errors, [])
    results.push({ width, height, elders: 8, geometry: 'pass', controls: capture ? 'disabled capture' : 'down/up/tap/tap pass',
      practice: capture ? 'not interactive' : 'native practice tap pass', arrival: capture ? 'no toast' : 'walking toast clears' })
    await context.close()
  }
  await writeFile(join(artifacts, 'results.json'), JSON.stringify(results, null, 2))
  console.log(`Bayram hand: ${results.length} viewports × 8 elders; right-hand geometry, clearance and unchanged gesture commands pass.`)
} finally {
  await browser.close()
  await server.close()
}
