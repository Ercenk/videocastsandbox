import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { WebSocket } from 'ws'
import { standings, projectedScore, roadEvents } from '../games/sila-yolu/shared.ts'

const real = process.env.REAL_RACE === '1', port = '5225', clockPort = 5224
const base = real ? 'http://127.0.0.1:5173' : `http://127.0.0.1:${port}`
const artifacts = process.env.ARTIFACT_DIR
if (artifacts) await mkdir(artifacts, { recursive: true })
let server, browser
const sockets = []
const errors = [], events = [], phases = new Set()
const clock = async ms => Number(await (await fetch(`http://127.0.0.1:${clockPort}/__clock?ms=${ms}`, { method: 'POST' })).text())
try {
  if (!real) {
    server = spawn(process.execPath, ['--input-type=module', '-e', `
      import { preview } from 'vite';
      import { createServer } from 'node:http';
      import { attachParty } from './server/transport.ts';
      let offset=0; const realNow=Date.now; Date.now=()=>realNow()+offset;
      const app=await preview({preview:{host:'127.0.0.1',port:${port},strictPort:true}});
      createServer((req,res)=>{if(req.method==='POST'&&req.url.startsWith('/__clock?ms=')){offset+=Number(new URL(req.url,'http://localhost').searchParams.get('ms'));res.end(String(Date.now()))}else res.writeHead(404).end()}).listen(${clockPort},'127.0.0.1');
      attachParty(app.httpServer); console.log('ready');
    `], { stdio: ['ignore', 'pipe', 'inherit'] })
    await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Fixture exited') })])
  }
  browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
  async function profile(name, room, capture = false, joinNow = true) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    const page = await context.newPage()
    page.on('pageerror', e => errors.push(e.message))
    await page.addInitScript(() => {
      localStorage.setItem('practice-v1:sila-yolu', 'complete')
      localStorage.setItem('guided-round-v1:sila-yolu', 'complete')
      window.WebSocket = class extends WebSocket {
        constructor(...args) { super(...args); this.addEventListener('message', e => {
          const value = JSON.parse(e.data); if (value.type === 'state') window.gameState = value
        }) }
      }
    })
    await page.goto(`${base}/sila-yolu${capture ? '' : '/play'}?room=${room}`)
    await page.locator('.world-canvas').waitFor()
    const result = { page, context, name }
    if (!capture && joinNow) await admit(result)
    return result
  }
  async function admit({ page, name }) {
    await page.getByLabel('Adın', { exact: true }).fill(name)
    await page.locator('.seasonal-join button[type=submit]').click()
    await page.waitForFunction(name => window.gameState?.self === name, name)
  }
  async function shot(page, file) {
    if (artifacts) await page.screenshot({ path: join(artifacts, file) })
  }
  async function layout(page) {
    const result = await page.evaluate(() => {
      const sign = document.querySelector('.sila-sign'), rect = sign.getBoundingClientRect()
      const labels = [...document.querySelectorAll('.sila-driver')].filter(n => n.getClientRects().length).map(n => n.getBoundingClientRect())
      const disjoint = (a, b) => a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom
      return {
        noScroll: document.documentElement.scrollHeight <= innerHeight,
        fits: rect.right <= innerWidth && rect.left >= 0 && sign.scrollWidth <= sign.clientWidth,
        noLabelOverlap: labels.every((a, i) => labels.slice(i + 1).every(b => disjoint(a, b))),
        tap: getComputedStyle(document.querySelector('.sila-lane-target')).webkitTapHighlightColor,
        feedClear: [...document.querySelectorAll('.rival-feedback:not([hidden])')].every(n => {
          const box = n.getBoundingClientRect()
          return [...document.querySelectorAll('.sila-lane-target:not([hidden]),.sila-present-target:not([hidden]),.sila-event-name:not([hidden]),.seasonal-hero,.sila-sign,.sila-progress,.sila-cargo:not([hidden])')].every(t => disjoint(box, t.getBoundingClientRect()))
        }),
      }
    })
    assert.equal(result.noScroll, true)
    assert.equal(result.fits, true)
    assert.equal(result.noLabelOverlap, true, 'rival tags do not overlap each other or the own tag')
    assert.equal(result.tap, 'rgba(0, 0, 0, 0)')
    assert.equal(result.feedClear, true)
  }
  const room = randomBytes(8).toString('hex')
  const a = await profile('Ayşe', room, false, false), b = await profile('Ömer', room, false, false), capture = await profile('', room, true)
  await admit(a); await admit(b)
  assert.equal(await a.page.evaluate(() => window.gameState.phase), 'waiting')
  assert.match(await a.page.locator('.sila-place').innerText(), /Yola çıkıyoruz!/, 'the countdown must not claim that the race already started')
  async function advanceClock(ms) {
    const now = await clock(ms)
    // A read-only connection wakes expiry; advancing Date.now does not advance Node timers.
    await capture.page.evaluate(() => new Promise((resolve, reject) => {
      const url = new URL(location.pathname + '/party' + location.search, location.origin)
      url.protocol = 'ws:'; url.searchParams.set('capture', '')
      const socket = new WebSocket(url)
      socket.onerror = () => reject(Error('Clock synchronization capture failed'))
      socket.onmessage = () => { socket.close(); resolve() }
    }))
    await Promise.all([a, b].map(p => p.page.waitForFunction(now => window.gameState.now >= now, now)))
  }
  if (!real) {
    const starts = await a.page.evaluate(() => window.gameState.starts)
    await advanceClock(Math.max(0, starts + 100 - await clock(0)))
  }
  await a.page.waitForFunction(() => window.gameState?.phase === 'playing', null, { timeout: 15_000 })
  for (const profile of [a, b, capture]) {
    assert.match(await profile.page.locator('.sila-place').innerText(), /Yarış başladı!/, 'tied starters must not be assigned a visible name-order winner')
    assert.equal(await profile.page.locator('.sila-place-number').isVisible(), false)
    assert.match(await profile.page.locator('.sila-sign').getAttribute('aria-label'), /Tahmini 100 puan/, 'projected score remains available to screen readers')
    assert.equal(await profile.page.getByRole('group', { name: /Tahmini 100 puan/ }).count(), 1, 'projected score has a semantic accessible container')
    assert.equal(await profile.page.locator('.sila-progress .sila-milestones i').count(), 6)
    assert.equal(await profile.page.locator('.sila-route-car svg').isVisible(), true)
  }
  await shot(a.page, 'sila-race-start.png')
  await b.page.emulateMedia({ reducedMotion: 'reduce' })
  // Isolate message ownership before the road events; actual overtakes are required below.
  await a.page.locator('.sila-scene').evaluate(scene => scene.dispatchEvent(new CustomEvent('game-feedback', {
    bubbles: true, detail: { message: 'Yarış haberi denemesi', rival: 'overtake' },
  })))
  const initialLane = await a.page.evaluate(() => window.gameState.players.find(p => p.name === 'Ayşe').lane)
  const checkLane = initialLane === 0 ? 1 : initialLane - 1
  const checkTarget = await a.page.locator(`.sila-lane-target[data-lane="${checkLane}"]`).boundingBox()
  await a.page.touchscreen.tap(checkTarget.x + checkTarget.width / 2, checkTarget.y + checkTarget.height / 2)
  await a.page.waitForFunction(lane => window.gameState.players.find(p => p.name === 'Ayşe').lane === lane, checkLane)
  assert.equal(await a.page.locator('.object-feedback').textContent(), 'Yarış haberi denemesi', 'a routine lane acknowledgement must not erase a readable rival announcement')
  assert.equal(await a.page.locator('.world-cue').evaluate(n => n.hidden), false, 'one accepted move still permits the steering hint')
  await a.page.waitForTimeout(350)
  await a.page.touchscreen.tap(checkTarget.x + checkTarget.width / 2, checkTarget.y + checkTarget.height / 2)
  await a.page.waitForTimeout(350)
  assert.equal(await a.page.locator('.world-cue').evaluate(n => n.hidden), false, 'same-lane input is not a second accepted move')
  const secondTarget = await a.page.locator(`.sila-lane-target[data-lane="${initialLane}"]`).boundingBox()
  await a.page.touchscreen.tap(secondTarget.x + secondTarget.width / 2, secondTarget.y + secondTarget.height / 2)
  await a.page.waitForFunction(lane => window.gameState.players.find(p => p.name === 'Ayşe').lane === lane, initialLane)
  assert.equal(await a.page.locator('.world-cue').evaluate(n => n.hidden), true, 'two accepted lane changes retire the road hint')
  await a.page.waitForTimeout(2500)
  const lastTap = new Map(), saved = new Set()
  let observedCrossing = false, consistent = 0, freshCarFrames = 0, minimumRivalGapMs = Infinity
  const lastAnnouncements = new Map(), lastRivalAt = new Map()
  const placePops = new Set()
  const depths = new Map()
  const deadline = Date.now() + (real ? 270_000 : 100_000)
  while (true) {
    assert.ok(Date.now() < deadline, 'race finishes within its unchanged time limit')
    const snapshots = await Promise.all([a, b].map(p => p.page.evaluate(() => ({
      state: window.gameState,
      place: document.querySelector('.sila-sign').dataset.place,
      score: document.querySelector('.sila-sign').dataset.score,
      phase: document.querySelector('.sila-scene').dataset.racePhase,
      pops: document.querySelector('.sila-place-number').getAnimations().map(a => a.effect.getKeyframes()[0].color),
      numberText: document.querySelector('.sila-place-number').textContent,
      fieldText: document.querySelector('.sila-field-size').textContent,
      placeText: document.querySelector('.sila-place').textContent,
      numberSize: parseFloat(getComputedStyle(document.querySelector('.sila-place-number')).fontSize),
      arrowsVisible: [...document.querySelectorAll('.sila-rivals svg')].filter(n => n.getClientRects().length).length,
      event: document.querySelector('.object-feedback:not([hidden])[data-rival-kind]')?.textContent,
      cars: [...document.querySelectorAll('.sila-driver[data-driver]')].map(n => ({name:n.dataset.driver,rank:Number(n.dataset.rank),target:Number(n.dataset.depth),shown:Number(n.dataset.shownDepth),lane:Number(n.dataset.lane)})),
    }))))
    for (const [index, view] of snapshots.entries()) {
      const profile = [a, b][index], state = view.state, p = state.players.find(p => p.name === profile.name)
      for (const colour of view.pops) placePops.add(colour)
      if (index === 1) assert.deepEqual(view.pops, [], 'reduced-motion drivers never receive place-pop animations')
      const field = standings(state.players), rank = field.findIndex(p => p.name === profile.name)
      assert.equal(Number(view.place), rank + 1, 'each profile sees its shared authoritative projected place')
      assert.equal(Number(view.score), projectedScore(p))
      phases.add(view.phase)
      // The DOM HUD updates on a snapshot; WebGL and car metadata update on the next animation frame.
      const currentCars = view.cars.every(car => field[car.rank - 1]?.name === car.name && field[car.rank - 1].lane === car.lane)
      if (view.phase === 'road' && currentCars) for (const car of view.cars) {
        freshCarFrames++
        const driver = field.find(p => p.name === car.name)
        assert.equal(car.lane, driver.lane)
        if (field.indexOf(driver) < rank) assert.ok(car.target < 18)
        else assert.ok(car.target > 18)
        if (car.name === (index ? 'Ayşe' : 'Ömer') && Math.abs(car.shown - 18) > .3) {
          const key = `${profile.name}:${car.name}`, side = Math.sign(car.shown - 18)
          if (depths.has(key) && depths.get(key) !== side) observedCrossing = true
          depths.set(key, side)
        }
      }
      if (view.event && view.event !== lastAnnouncements.get(profile.name)) {
        const at = Date.now(), previous = lastRivalAt.get(profile.name)
        if (previous !== undefined) minimumRivalGapMs = Math.min(minimumRivalGapMs, at - previous)
        lastRivalAt.set(profile.name, at)
        events.push(view.event)
        if (/Öne geçtin:/.test(view.event) && !saved.has('overtake')) {
          await shot(profile.page, 'sila-overtake.png'); saved.add('overtake')
        }
      }
      lastAnnouncements.set(profile.name, view.event ?? '')
      const elapsed = state.now - state.starts
      if (field.some(driver => projectedScore(driver) !== projectedScore(field[0])) && view.phase === 'road') {
        assert.equal(view.numberText, `${rank + 1}.`)
        assert.equal(view.fieldText, `/${field.length}`)
        assert.doesNotMatch(view.placeText, /Tahmini/, 'the main visual does not repeat the projected-score paragraph')
        assert.ok(view.numberSize >= 28, 'place is readable at a glance')
        assert.equal(view.arrowsVisible, 2, 'directions have compact illustrated arrows')
      }
      if (elapsed > 15_000 && view.phase === 'road' && !saved.has('midrace')) {
        await layout(profile.page); await shot(profile.page, 'sila-mid-race.png'); await shot(capture.page, 'sila-spectator.png'); saved.add('midrace')
      }
      if (view.phase === 'finish' && !saved.has('finish')) {
        await shot(profile.page, 'sila-finish.png'); saved.add('finish')
        assert.match(await profile.page.locator('.sila-finish').innerText(), /İlk varmak, puan birincisi olmak değildir/)
      }
      if (view.phase === 'welcome' && !saved.has('welcome')) {
        await shot(profile.page, 'sila-welcome.png'); saved.add('welcome')
      }
      if (state.phase !== 'playing' || p.arrivedAt || elapsed < 0) continue
      const soon = roadEvents.find(e => e.at + 1000 > elapsed && e.at + 1000 <= elapsed + (real ? 1300 : 3000))
      let lane = p.lane
      if (soon?.kind === 'roadworks' && p.lane === soon.lane) lane = (p.lane + 1) % 3
      if (soon?.kind === 'present') {
        const wanted = index === 0 ? soon.id !== 1 : soon.id % 3 === 1
        if (wanted && p.trunk.length < 6) lane = soon.lane
        else if (lane === soon.lane) lane = (lane + 1) % 3
      }
      const inputTime = real ? Date.now() : elapsed
      if (lane !== p.lane && inputTime - (lastTap.get(profile.name) ?? 0) >= (real ? 350 : 300)) {
        const adjacent = p.lane + Math.sign(lane - p.lane)
        const box = await profile.page.locator(`.sila-lane-target[data-lane="${adjacent}"]`).boundingBox()
        if (box) {
          await profile.page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
          if (!real) await profile.page.waitForFunction(([name, lane]) => {
            const p = window.gameState.players.find(p => p.name === name)
            return p.lane === lane || p.arrivedAt
          }, [profile.name, adjacent], { timeout: 3000 })
          lastTap.set(profile.name, inputTime)
        }
      }
    }
    if (snapshots[0].state.now === snapshots[1].state.now) {
      assert.deepEqual(standings(snapshots[0].state.players).map(p=>p.name),standings(snapshots[1].state.players).map(p=>p.name)); consistent++
    }
    if (snapshots.every(v => v.state.phase === 'results')) break
    if (!real) await advanceClock(500)
    await a.page.waitForTimeout(real ? 100 : 80)
  }
  await a.page.waitForTimeout(6500)
  await shot(a.page, 'sila-final-scores.png')
  const final = await a.page.evaluate(() => window.gameState)
  console.log(JSON.stringify({ events, observedCrossing, consistent, phases: [...phases], humans: final.players.filter(p=>!p.bot).map(p=>({name:p.name,score:p.score})) }))
  assert.deepEqual(standings(final.players).map(p => p.name), final.players.map(p => p.name))
  assert.ok(phases.has('finish') && phases.has('welcome'))
  assert.ok(saved.has('overtake'), 'observe a real score-based overtake')
  assert.ok(observedCrossing)
  assert.ok(freshCarFrames > 5)
  assert.ok(placePops.has('rgb(164, 255, 185)'), 'a gained place pops green')
  assert.ok(placePops.has('rgb(255, 194, 183)'), 'a lost place pops red')
  assert.ok(minimumRivalGapMs >= 5500, 'per-profile rival messages respect the six-second presentation rate, allowing sampling latency')
  assert.ok(consistent > 0, 'independent profiles agree on identical authoritative snapshots')
  assert.ok(final.players.find(p=>p.name==='Ayşe').trunk.length)
  assert.ok(final.players.every(p=>projectedScore(p)===p.score))
  for (const profile of [a, b, capture]) await profile.context.close()

  const fullRoom = randomBytes(8).toString('hex')
  const full = await profile('İÖÜĞŞ', fullRoom)
  for (let i=1;i<20;i++) {
    const socket=new WebSocket(`${base.replace('http','ws')}/sila-yolu/party?play&room=${fullRoom}&session=${randomUUID()}`, { origin: base })
    sockets.push(socket); await once(socket,'open')
    const admitted = new Promise((resolve,reject) => socket.on('message', data => {
      const state=JSON.parse(data.toString()); if(state.type==='error') reject(Error(state.message))
      if(state.type==='state'&&state.self) resolve()
    }))
    socket.send(JSON.stringify({type:'join',name:`Yolcu ${String(i).padStart(2,'0')}`,text:'katıl'})); await admitted
  }
  if (!real) await clock(10_100)
  await full.page.waitForFunction(()=>window.gameState?.phase==='playing'&&document.querySelector('.sila-scene').dataset.carCount==='20',null,{timeout:15000})
  await full.page.waitForTimeout(800)
  assert.equal(await full.page.locator('.sila-driver').count(),20)
  await layout(full.page); await shot(full.page,'sila-twenty-cars.png')
  await full.page.keyboard.press('Tab')
  assert.ok(await full.page.locator(':focus-visible').count(), 'keyboard focus remains visible')
  await full.page.emulateMedia({ reducedMotion: 'reduce' })
  await full.page.waitForTimeout(500)
  assert.equal(await full.page.locator('.sila-place-number').evaluate(n => n.getAnimations().length), 0, 'reduced motion suppresses place pops')
  for (const slug of ['bayram-ziyareti','iftar-sofrasi']) {
    const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
    await page.goto(`${base}/${slug}/play`)
    await page.locator('.world-target').first().waitFor({state:'attached'})
    assert.equal(await page.locator('.world-target').first().evaluate(n=>getComputedStyle(n).webkitTapHighlightColor),'rgba(0, 0, 0, 0)')
    await page.close()
  }
  assert.deepEqual(errors,[])
  const evidence={realTime:real,independentProfiles:2,consistentSnapshots:consistent,minimumRivalGapMs:Number.isFinite(minimumRivalGapMs)?minimumRivalGapMs:null,placePopColours:[...placePops],neutralStart:true,acknowledgedLaneHintRetirement:true,phases:[...phases],events,finishOrder:[...final.players].sort((a,b)=>a.arrivedAt-b.arrivedAt||a.name.localeCompare(b.name,'tr')).map(p=>({name:p.name,at:p.arrivedAt})),scores:final.players.map(p=>({name:p.name,score:p.score,projection:projectedScore(p)})),capacity:20}
  if(artifacts) await writeFile(join(artifacts,real?'real-race-evidence.json':'race-evidence.json'),JSON.stringify(evidence,null,2))
  console.log(JSON.stringify(evidence))
} finally {
  for(const socket of sockets) socket.close()
  await browser?.close()
  server?.kill()
}
