import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { portraitCheckpoint } from './mobile-layout.mjs'
import { meta as bayramMeta } from '../games/bayram-ziyareti/shared.ts'

process.env.PORTRAIT_MATRIX = '1'
const port = Number(process.env.SESSION_TEST_PORT || 5267)
const base = `http://127.0.0.1:${port}`
// This synthetic clock exists only in this disposable loopback test process.
const server = spawn(process.execPath, ['--input-type=module', '-e', `
  import { preview } from 'vite';
  import { createServer } from 'node:http';
  import { attachParty } from './server/transport.ts';
  let now = Date.now(); Date.now = () => now;
  const app = await preview({preview:{host:'127.0.0.1',port:${port},strictPort:true}});
  attachParty(app.httpServer);
  createServer((req,res) => {
    if (req.method !== 'POST' || !req.url.startsWith('/clock?ms=')) return res.writeHead(404).end();
    now += Number(new URL(req.url,'http://localhost').searchParams.get('ms')); res.end(String(now));
  }).listen(${port - 1},'127.0.0.1');
  console.log('ready');
`], { stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Test server exited') })])
  browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
  const artifacts = process.env.ARTIFACT_DIR
  if (artifacts) await mkdir(artifacts, { recursive: true })
  const errors = []
  async function clock(ms) {
    const response = await fetch(`http://127.0.0.1:${port - 1}/clock?ms=${ms}`, { method: 'POST' })
    assert.equal(response.status, 200)
    await new Promise(resolve => setTimeout(resolve, 600))
  }
  async function profile(slug, name, room = '') {
    const context = await browser.newContext({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
    await context.addInitScript(() => {
      for (const slug of ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi']) {
        localStorage.setItem(`practice-v1:${slug}`, 'complete')
        localStorage.setItem(`guided-round-v1:${slug}`, 'complete')
      }
      window.WebSocket = class extends WebSocket {
        constructor(...args) {
          super(...args)
          this.addEventListener('message', event => {
            const state = JSON.parse(event.data)
            if (state.type === 'state') window.gameState = state
          })
        }
      }
    })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(`${base}/${slug}/play${room ? `?room=${room}` : ''}`)
    await page.getByLabel('Adın', { exact: true }).fill(name)
    await page.locator('.seasonal-join button[type=submit]').click()
    await page.waitForFunction(name => window.gameState?.self === name, name)
    return { page, context }
  }
  async function play(page, slug) {
    const target = slug === 'bayram-ziyareti' ? '.house:not(.closed)' : slug === 'sila-yolu' ? '.sila-lane-target' : '.dish-target'
    await page.locator(target).first().click()
    await page.waitForFunction(() => window.gameState.players.find(p => p.name === window.gameState.self)?.acted)
  }
  const allocation = await profile('bayram-ziyareti', 'Ayşe')
  const quota = await allocation.page.evaluate(async () => (await (await fetch('/availability')).json()).games.find(game => game.slug === 'bayram-ziyareti').quota)
  await allocation.page.evaluate(async ({ quota, word }) => {
    window.capacitySockets = await Promise.all(Array.from({ length: quota - 1 }, (_, i) => new Promise((resolve, reject) => {
      const socket = new WebSocket(`${location.origin.replace('http:', 'ws:')}/bayram-ziyareti/party?play&session=${crypto.randomUUID()}&room=${(i + 1).toString(16).padStart(16, '0')}`)
      socket.onerror = () => reject(Error('Capacity fixture connection failed'))
      socket.onopen = () => socket.send(JSON.stringify({ type: 'join', name: `Deneme ${i + 1}`, text: word, listing: false }))
      socket.onmessage = event => {
        const message = JSON.parse(event.data)
        if (message.type === 'error') reject(Error(message.message))
        else if (message.self) resolve(socket)
      }
    })))
  }, { quota, word: bayramMeta.join.word })
  const full = await allocation.context.newPage()
  await full.goto(`${base}/bayram-ziyareti/play?room=ffffffffffffffff`)
  await full.getByLabel('Adın', { exact: true }).fill('Fatma')
  await full.locator('.seasonal-join button[type=submit]').click()
  await full.waitForFunction(() => /dolu/i.test(document.querySelector('.seasonal-error').textContent))
  assert.match(await full.locator('.seasonal-error').innerText(), /dolu/i, 'real-player quota refusal stays visible without capture-only allocation')
  await allocation.page.evaluate(() => Promise.all(window.capacitySockets.map(socket => new Promise(resolve => {
    socket.addEventListener('close', resolve, { once: true }); socket.close()
  }))))
  await allocation.context.close()
  await clock(30_001)
  for (const slug of process.env.GAMES?.split(',') ?? ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi']) {
    const a = await profile(slug, 'Ayşe'), b = await profile(slug, 'Ömer İÜĞŞ')
    assert.equal(await a.page.evaluate(() => window.gameState.room), await b.page.evaluate(() => window.gameState.room))
    await clock(10_001)
    await a.page.waitForFunction(() => window.gameState.phase === 'playing')
    await play(a.page, slug); await play(b.page, slug)
    await clock(await a.page.evaluate(() => window.gameState.ends - window.gameState.now + 6000))
    await a.page.waitForFunction(() => window.gameState.phase === 'results')
    await a.page.locator('.seasonal-results').waitFor({ state: 'visible' })
    assert.equal(await a.page.locator('.object-feedback:visible').count(), 0, 'finished-round results must clear the previous gameplay toast')
    await portraitCheckpoint(a.page, { slug, phase: 'session-results', artifacts })
    await a.page.getByRole('button', { name: 'Diğer', exact: true }).click()
    await a.page.getByRole('button', { name: 'Deneme', exact: true }).click()
    await a.page.locator('.boost-options button').first().click()
    await a.page.waitForFunction(() => window.gameState.players.find(p => p.name === window.gameState.self)?.reservation.boosts.length === 1)
    assert.deepEqual(await a.page.evaluate(() => window.gameState.players.find(p => p.name === window.gameState.self).boosts), [])
    await a.page.getByRole('button', { name: 'Destekleri kapat', exact: true }).click()
    await a.page.getByRole('button', { name: 'Hemen başla', exact: true }).click()
    await a.page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe').ready)
    assert.equal(await b.page.evaluate(() => window.gameState.phase), 'results')
    await b.page.getByRole('button', { name: 'Ara ver', exact: true }).click()
    await b.page.waitForFunction(() => window.gameState.players.find(p => p.name === window.gameState.self).paused)
    await clock(15_000)
    await a.page.waitForFunction(() => window.gameState.round === 2 && window.gameState.phase === 'playing')
    await b.page.waitForFunction(() => window.gameState.round === 2 && window.gameState.phase === 'playing')
    await b.page.locator('.session-status').waitFor({ state: 'visible' })
    if (slug === 'sila-yolu') await b.page.waitForFunction(() => document.querySelector('.sila-self')?.textContent.startsWith('İzlenen:'))
    await portraitCheckpoint(b.page, { slug, phase: 'session-paused-watching', artifacts })
    assert.equal(await b.page.locator('.seasonal-stage button:visible').count(), 0)
    const previousRoom = await b.page.evaluate(() => window.gameState.room)
    await b.page.getByRole('button', { name: 'Tura dön', exact: true }).click()
    await b.page.waitForFunction(previous => window.gameState.room !== previous && window.gameState.phase === 'waiting', previousRoom)
    await clock(10_001)
    await b.page.waitForFunction(() => window.gameState.phase === 'playing')
    assert.equal(await b.page.evaluate(() => window.gameState.self), 'Ömer İÜĞŞ')
    await a.context.close(); await b.context.close()

    const room = crypto.randomUUID().replaceAll('-', '').slice(0, 16)
    const host = await profile(slug, 'Ayşe', room)
    await clock(10_001)
    await host.page.waitForFunction(() => window.gameState.phase === 'playing')
    await play(host.page, slug)
    const late = await profile(slug, 'Ömer İÜĞŞ', room)
    await late.page.locator('.session-status').waitFor({ state: 'visible' })
    assert.match(await late.page.locator('.session-status').innerText(), /İzliyorsun.*sn sonra sıradaki turdasın/)
    await portraitCheckpoint(late.page, { slug, phase: 'session-private-watching', artifacts })
    assert.equal(await late.page.locator('.seasonal-stage button:visible').count(), 0)
    await clock(await host.page.evaluate(() => window.gameState.ends - window.gameState.now + 6000))
    await host.page.locator('.seasonal-results').waitFor({ state: 'visible' })
    await host.page.getByRole('button', { name: 'Hemen başla', exact: true }).click()
    assert.equal(await host.page.evaluate(() => window.gameState.phase), 'results')
    await late.page.getByRole('button', { name: 'Hemen başla', exact: true }).click()
    await late.page.waitForFunction(() => window.gameState.phase === 'playing' && window.gameState.round === 2)
    assert.equal(await late.page.locator('.session-status').isVisible(), false)
    assert.ok(await late.page.locator('.seasonal-stage button:visible').count() > 0)
    assert.deepEqual((await late.page.evaluate(() => window.gameState.players.filter(p => !p.bot).map(p => p.name))).sort(), ['Ayşe', 'Ömer İÜĞŞ'].sort())
    await host.context.close(); await late.context.close()
    console.log(`Passed ${slug}: shared matching, voluntary readiness, automatic continuation, visible break and return, private watching and next-round admission; nine touch sizes.`)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  server.kill()
  if (server.exitCode === null) await once(server, 'exit')
}
