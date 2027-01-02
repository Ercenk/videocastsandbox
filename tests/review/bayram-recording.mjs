import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { installAudioCapture, finishAudioCapture } from './capture-audio.mjs'

const repo = fileURLToPath(new URL('../../', import.meta.url))
const require = createRequire(join(repo, 'package.json'))
const { chromium } = require('playwright-core')
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href)
const artifacts = await mkdtemp(join(tmpdir(), 'bayram-review-'))
const server = await createServer({ root: repo, configFile: false,
  server: { host: '127.0.0.1', port: 5288, strictPort: true } })
await server.listen()
let browser
try {
  browser = await chromium.launch({ channel: 'msedge' })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 },
    isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: 'no-preference',
    recordVideo: { dir: artifacts, size: { width: 390, height: 844 } } })
  await context.route('**/visual-after', route => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body class="seasonal"><main id="scene"><div class="seasonal-app bayram-ziyareti has-player" data-phase="playing"><div class="seasonal-stage"></div></div></main>' }))
  const videoStarted = Date.now()
  const page = await context.newPage(), errors = []
  await installAudioCapture(page)
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('http://127.0.0.1:5288/visual-after')
  await page.evaluate(async () => {
    await import('/src/seasonal.css')
    const style = document.createElement('style')
    style.textContent = '#scene{width:100vw!important;height:100dvh!important}'
    document.head.append(style)
    const { default: client } = await import('/games/bayram-ziyareti/client.ts')
    const { seasonalPlayer } = await import('/src/seasonal.ts')
    const { homes, square, walkingTime } = await import('/games/bayram-ziyareti/shared.ts')
    const player = seasonalPlayer('Sen')
    player.home = 5; player.walkingUntil = walkingTime(square, homes[5])
    player.greetingUntil = player.walkingUntil + 8000
    const bots = Array.from({ length: 4 }, (_, i) => {
      const bot = seasonalPlayer(`Bilgisayar ${i + 1}`, true)
      bot.home = i; bot.walkingUntil = walkingTime(square, homes[i]); return bot
    })
    const state = { type: 'state', kind: 'bayram', now: 0, count: 1, feed: [], phase: 'playing',
      starts: 0, ends: 180000, next: 0, resultsAt: 0, round: 0,
      players: [player, ...bots], queue: [], totals: {}, street: 0 }
    const mount = client.mount(document.querySelector('.seasonal-stage'),
      { capture: false, self: () => 'Sen', send: () => {} })
    const render = state => {
      document.querySelector('.seasonal-app').dataset.phase = state.phase
      mount(state)
    }
    render(state); window.after = { state, render, player }
  })
  await page.locator('.world-canvas').waitFor()
  await page.getByRole('button', { name: 'Sesi aç', exact: true }).click()
  await page.getByRole('button', { name: 'Sesi kapat', exact: true }).waitFor()
  await page.mouse.move(1, 1)
  await page.evaluate(() => {
    const { state, render, player } = window.after, start = performance.now()
    window.afterTimer = setInterval(() => {
      state.now = Math.min(player.walkingUntil, performance.now() - start)
      render(state)
    }, 50)
  })
  const walkingUntil = await page.evaluate(() => window.after.player.walkingUntil)
  await page.waitForTimeout(walkingUntil / 2)
  await page.screenshot({ path: join(artifacts, 'walk.png') })
  await page.waitForTimeout(walkingUntil / 2 + 200)
  await page.evaluate(() => {
    clearInterval(window.afterTimer)
    const { state, render, player } = window.after
    state.now = player.walkingUntil + 200; render(state)
  })
  await page.waitForTimeout(1200)
  await page.screenshot({ path: join(artifacts, 'door.png') })
  await page.evaluate(() => {
    const { state, render, player } = window.after
    player.gestures = ['tap']; player.seen = [state.now]; state.now += 4000; render(state)
  })
  await page.waitForTimeout(4000)
  await page.evaluate(() => {
    const { state, render, player } = window.after
    player.gestures = ['tap', 'tap']; state.now = player.greetingUntil; render(state)
  })
  await page.waitForTimeout(3000)
  await page.evaluate(() => {
    const { state, render, player } = window.after
    player.visits = [5]; player.sweets = 9; player.home = -1; render(state)
  })
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(artifacts, 'sweets.png') })
  await page.waitForTimeout(1300)
  await page.evaluate(() => {
    const { state, render, player } = window.after
    state.phase = 'results'; state.resultsAt = state.now; player.score = 9; render(state)
  })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: join(artifacts, 'square.png') })
  await page.waitForTimeout(5500)
  if (errors.length) throw Error(errors.join('\n'))
  await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({
    viewport: '390x844', syntheticStates: true, speed: 1, performanceEvidence: false, audioRecorded: true, errors,
  }, null, 2))
  const silentVideo = join(artifacts, 'bayram-silent.webm')
  const muxAudio = await finishAudioCapture(page, videoStarted, silentVideo, join(artifacts, 'bayram-round.webm'),
    join(artifacts, 'bayram-audio.webm'))
  const video = page.video()
  await context.close()
  await video.saveAs(silentVideo); await video.delete(); await muxAudio()
  console.log(`Saved real-speed synthetic visual fixture, not an actual round: ${artifacts}`)
} finally {
  await browser?.close(); await server.close()
}
