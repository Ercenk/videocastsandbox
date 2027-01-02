import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { installAudioCapture, finishAudioCapture } from './capture-audio.mjs'

const repo = fileURLToPath(new URL('../../', import.meta.url)), require = createRequire(join(repo, 'package.json'))
const { chromium } = require('playwright-core')
const { roadEvents, eventWindow, laneCooldown, trunkSlots, trunkCapacity } =
  await import(pathToFileURL(join(repo, 'games', 'sila-yolu', 'shared.ts')).href)
const artifacts = await mkdtemp(join(tmpdir(), 'sila-review-'))
const port = 5295, clockPort = 5296, base = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['--input-type=module', '-e', `
  import {createServer as vite} from 'vite';
  import {createServer} from 'node:http';
  import {attachParty} from './server/transport.ts';
  let offset=0;const originalNow=Date.now;Date.now=()=>originalNow()+offset;
  const app=await vite({server:{host:'127.0.0.1',port:${port},strictPort:true}});
  attachParty(app.httpServer);await app.listen();
  createServer((req,res)=>{if(req.method==='POST'&&req.url.startsWith('/__clock?ms=')){
    offset+=Number(new URL(req.url,'http://localhost').searchParams.get('ms'));res.end(String(Date.now()))
  }else res.writeHead(404).end()}).listen(${clockPort},'127.0.0.1');
  console.log('ready');
`], { cwd: repo, env: { ...process.env, SUNDOWN_RECORDS_FILE: '', GAME_HOST_EMAILS: '' },
  stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Actual fixture exited') })])
  browser = await chromium.launch({ channel: 'msedge' })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    recordVideo: { dir: artifacts, size: { width: 390, height: 844 } } })
  const videoStarted = Date.now()
  const page = await context.newPage(), errors = [], stops = [], changes = [], bursts = new Set()
  await installAudioCapture(page)
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    localStorage.setItem('practice-v1:sila-yolu', 'complete')
    localStorage.setItem('guided-round-v1:sila-yolu', 'complete')
    window.WebSocket = class extends WebSocket {
      constructor(...args) { super(...args); this.addEventListener('message', event => {
        const value = JSON.parse(event.data); if (value.type === 'state') window.gameState = value
      }) }
    }
  })
  const room = randomBytes(8).toString('hex')
  await page.goto(`${base}/sila-yolu/play?room=${room}`)
  await page.locator('.world-canvas').waitFor()
  await page.getByLabel('Adın', { exact: true }).fill('Misafir')
  await page.locator('.seasonal-join button[type=submit]').click()
  await page.waitForFunction(() => window.gameState?.self === 'Misafir')
  const clock = async ms => Number(await (await fetch(`http://127.0.0.1:${clockPort}/__clock?ms=${ms}`, { method: 'POST' })).text())
  const step = async ms => {
    const now = await clock(ms)
    await page.evaluate(() => new Promise((resolve, reject) => {
      const url = new URL(location.pathname.replace(/\/play$/, '') + '/party' + location.search, location.origin)
      url.protocol = 'ws:'; url.searchParams.set('capture', '')
      const socket = new WebSocket(url)
      socket.onerror = () => reject(Error('Read-only clock synchronization failed'))
      socket.onmessage = () => { socket.close(); resolve() }
    }))
    await page.waitForFunction(now => window.gameState.now >= now, now)
  }
  const starts = await page.evaluate(() => window.gameState.starts)
  await step(Math.max(0, starts + 100 - await clock(0)))
  await page.waitForFunction(() => window.gameState.phase === 'playing')
  const steer = async lane => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const current = await page.evaluate(() => window.gameState.players.find(p => p.name === 'Misafir'))
      if (current.lane === lane || current.arrivedAt) return
      const adjacent = current.lane + Math.sign(lane - current.lane)
      const box = await page.locator(`.sila-lane-target[data-lane="${adjacent}"]`).boundingBox()
      assert.ok(box, 'lane target remains available')
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
      await page.waitForFunction(lane => {
        const p = window.gameState.players.find(p => p.name === 'Misafir')
        return p.lane === lane || p.arrivedAt
      }, adjacent, { timeout: 2500 })
      changes.push(adjacent); await page.waitForTimeout(laneCooldown + 40)
    }
  }
  await page.getByRole('button', { name: 'Sesi aç', exact: true }).click()
  await steer(0); await page.waitForTimeout(300); await steer(2)
  const saved = new Set(), deadline = performance.now() + 120000
  let final
  while (performance.now() < deadline) {
    const view = await page.evaluate(() => ({
      state: window.gameState, stop: document.querySelector('.sila-progress strong')?.textContent,
      passing: document.querySelector('.sila-scene').classList.contains('is-overtaking'),
      passed: document.querySelector('.sila-scene').classList.contains('is-being-passed'),
    }))
    const state = view.state, p = state.players.find(p => p.name === 'Misafir'), elapsed = state.now - state.starts
    if (view.passing) bursts.add('gain'); if (view.passed) bursts.add('loss')
    if (view.stop && !stops.includes(view.stop)) {
      stops.push(view.stop); await page.screenshot({ path: join(artifacts, `stop-${stops.length}.png`) })
    }
    for (const [key, happened] of [['pickup', p.trunk.length > 0], ['roadworks', p.penalties > 0], ['overtake', view.passing]]) {
      if (happened && !saved.has(key)) { await page.screenshot({ path: join(artifacts, `${key}.png`) }); saved.add(key) }
    }
    if (state.phase === 'results') { final = state; break }
    if (!p.arrivedAt) {
      const soon = roadEvents.find(event => event.at + eventWindow / 2 > elapsed
        && event.at + eventWindow / 2 <= elapsed + 2500)
      if (soon) {
        const want = soon.kind === 'roadworks' ? p.penalties === 0
          : soon.id !== 1 && trunkSlots(p) < trunkCapacity(p) && p.trunk.length < 6
        await steer(want ? soon.lane : p.lane === soon.lane ? (p.lane + 1) % 3 : p.lane)
      }
    }
    await step(1000); await page.waitForTimeout(140)
  }
  assert.ok(final, 'actual authoritative round finishes')
  await page.waitForTimeout(6500)
  await page.screenshot({ path: join(artifacts, 'winner.png') })
  const human = final.players.find(p => p.name === 'Misafir')
  assert.equal(final.players.length, 8, 'normal field includes seven existing computer plans')
  assert.ok(changes.length >= 2); assert.ok(human.trunk.length); assert.ok(human.penalties)
  assert.ok(bursts.has('gain'), 'record a real score-based overtake burst')
  assert.ok(stops.length >= 5, 'record route stops and approaching sunset')
  assert.deepEqual(errors, [])
  const silentVideo = join(artifacts, 'sila-silent.webm')
  const muxAudio = await finishAudioCapture(page, videoStarted, silentVideo, join(artifacts, 'sila-round.webm'),
    join(artifacts, 'sila-audio.webm'))
  const video = page.video(); await context.close()
  await video.saveAs(silentVideo); await video.delete(); await muxAudio()
  await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ actualServerRound: true,
    acceleratedClockOnly: true, presentationSpeed: 1, handSetState: false, normalField: final.players.length,
    computers: final.players.filter(p => p.bot).length, laneChanges: changes.length, stops,
    bursts: [...bursts], human: { score: human.score, gifts: human.trunk.length, penalties: human.penalties },
    errors, audioRecorded: true, realPhonePerformance: false }, null, 2))
  console.log(`Saved actual Sıla round, accelerated server clock and real-speed presentation: ${artifacts}`)
} finally { await browser?.close(); server.kill() }
