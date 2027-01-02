import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const artifacts = process.env.ARTIFACT_DIR || 'character-artifacts'
await mkdir(artifacts, { recursive: true })
const server = await createServer({ configFile: false,
  server: { host: '127.0.0.1', port: 5289, strictPort: true } })
await server.listen()
const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
try {
  for (const [width, height] of [[320, 568], [390, 844], [430, 932]]) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true })
    await context.route('**/character-fixture', route => route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main style="position:fixed;inset:0"></main>' }))
    const page = await context.newPage()
    const errors = []
    const shadowWarnings = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'warning' && message.text().includes('PCFSoftShadowMap')) shadowWarnings.push(message.text()) })
    await page.goto('http://127.0.0.1:5289/character-fixture')
    await page.evaluate(async () => {
      const { createWorld } = await import('/src/seasonal-world.ts')
      window.characterWorld = await createWorld(document.querySelector('main'), 'bayram')
      window.character = window.characterWorld.person(0)
    })
    assert.equal(await page.evaluate(() => typeof window.characterWorld.animateCharacter), 'function',
      'the shared character has a jointed animation controller')
    const planted = await page.evaluate(() => {
      const actor = window.character, world = window.characterWorld
      const points = []
      for (const distance of [0, .028, .056, .084, .112]) {
        actor.position.z = distance
        world.animateCharacter(actor, 'walk', distance * 4, 1 / 60)
        const foot = actor.getObjectByName('character-left-foot')
        const point = actor.position.clone()
        foot.getWorldPosition(point)
        points.push(point.toArray())
      }
      return { points, knee: actor.getObjectByName('character-left-knee').rotation.x,
        arms: actor.children.filter(part => /character-(left|right)-arm/.test(part.name)).length }
    })
    assert.equal(planted.arms, 2)
    assert.ok(planted.knee > 0, 'the knee actually bends')
    assert.ok(planted.points.every(point => Math.abs(point[1] - .12) < 1e-6), 'planted feet stay on the floor')
    assert.ok(planted.points.every(point => Math.abs(point[2] - planted.points[0][2]) < 1e-6),
      'the rendered planted foot stays still while the character travels')
    const poses = await page.evaluate(() => {
      const actor = window.character, world = window.characterWorld
      const poses = {}
      for (const action of ['idle', 'run', 'wave', 'clap', 'hug', 'sit', 'carry']) {
        world.animateCharacter(actor, action, .3, 1 / 60)
        poses[action] = actor.getObjectByName('character-right-arm').rotation.toArray().slice(0, 3)
      }
      actor.position.x += .08
      world.animateCharacter(actor, 'walk', .4, 1 / 60)
      return { poses, turn: actor.rotation.y }
    })
    assert.ok(new Set(Object.values(poses.poses).map(pose => JSON.stringify(pose))).size >= 6,
      'wave, clap, hug, sit, carry and locomotion are distinct jointed poses')
    assert.ok(poses.turn > 0, 'the character turns toward its direction of travel')
    const retainedHeading = await page.evaluate(() => {
      const world = window.characterWorld, actor = world.person(1)
      world.animateCharacter(actor, 'walk', 0, 1 / 60)
      actor.position.x = .1
      for (let frame = 0; frame < 15; frame++) world.animateCharacter(actor, 'walk', frame / 60, 1 / 60)
      return actor.rotation.y
    })
    assert.ok(retainedHeading > Math.PI * .45,
      `a 90-degree turn keeps easing between 250ms presentation updates: ${retainedHeading}`)
    const celebration = await page.evaluate(async () => {
      const world = window.characterWorld, actor = window.character
      world.animateCharacter(actor, 'clap', 1, 1 / 60)
      const hand = actor.position.clone().set(0, -.3, .03)
      actor.getObjectByName('character-right-elbow').localToWorld(hand)
      for (let i = 0; i < 12; i++) world.person(i)
      await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame)
      return { handY: hand.y, calls: world.stats.calls }
    })
    assert.ok(celebration.handY > 1.2, 'clapping hands are raised to the chest rather than folded at the waist')
    assert.ok(celebration.calls <= 30, `jointed characters are efficiently instanced: ${celebration.calls} calls`)
    const elders = await page.evaluate(async () => {
      const world = window.characterWorld, actor = world.person(0, true, world.scene, true)
      const { Color } = await import('/node_modules/three/build/three.module.js')
      return Array.from({ length: 8 }, (_, variant) => {
        world.dressElder(actor, variant)
        for (const time of [0, .3, .7]) {
          actor.position.z += .1
          world.animateCharacter(actor, 'walk', time, 1 / 60)
        }
        const arm = actor.getObjectByName('elder-left-arm').children.find(node => node.isInstancedMesh)
        const color = new Color(); arm.getColorAt(0, color)
        return { variant, hair: !!actor.getObjectByName('elder-hair'),
          scarf: !!actor.getObjectByName('elder-headscarf'), skirt: !!actor.getObjectByName('elder-skirt'),
          moustache: !!actor.getObjectByName('elder-moustache'),
          sleeve: color.getHexString(), hand: !!actor.getObjectByName('elder-offered-hand'),
          upperLegsVisible: ['left', 'right'].flatMap(side => ['upper', 'lower'].map(segment =>
            actor.getObjectByName(`elder-${side}-${segment}-leg`)?.visible ?? true)) }
      })
    })
    for (const elder of elders) {
      assert.equal(elder.hand, true, 'all elder appearances preserve the anatomical right hand')
      assert.equal(elder.sleeve, ['a85168', '88634c', '429c91', '55845c', '8357a1', '376b94', 'a14d70', '554f75'][elder.variant],
        'changing elder recolours sleeves as well as the body')
      assert.equal(elder.skirt, elder.variant % 2 === 0, `elder ${elder.variant}: women wear a visible skirt`)
      assert.deepEqual(elder.upperLegsVisible, Array(4).fill(elder.variant % 2 === 1),
        'skirts hide upper-leg meshes through movement and appearance changes, while men retain trousers')
      assert.equal(elder.moustache, elder.variant % 2 === 1, `elder ${elder.variant}: men retain distinct facial hair`)
      if ([0, 4].includes(elder.variant)) assert.equal(elder.hair, true, 'Nermin and Ayten have visible dressed hair')
      if ([2, 6].includes(elder.variant)) assert.equal(elder.scarf, true, 'Emine and Fatma retain distinct headscarves')
    }
    assert.deepEqual(shadowWarnings, [], 'seasonal shadows use the supported PCF mode without renderer fallback warnings')
    assert.deepEqual(errors, [])
    await page.screenshot({ path: join(artifacts, `jointed-${width}x${height}.png`) })
    await context.close()
  }
  console.log('Shared character: three phone sizes, grounded feet, knees, two arms, turns and distinct poses pass.')
} finally {
  await browser.close()
  await server.close()
}
