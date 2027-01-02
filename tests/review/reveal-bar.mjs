import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { sceneViewports } from './scene-portrait.mjs'

const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 5295, strictPort: true } })
await server.listen()
const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
try {
  for (const slug of ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi']) for (const [width, height] of sceneViewports) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 })
    await context.route('**/reveal-fixture', route => route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main id="scene" style="position:fixed;inset:0;width:100vw;height:100dvh"></main>' }))
    await context.route('**/availability', route => route.fulfill({ json: { games: [] } }))
    const page = await context.newPage()
    await page.goto('http://127.0.0.1:5295/reveal-fixture')
    await page.evaluate(async slug => {
      await import('/src/seasonal.css')
      const { default: client } = await import(`/games/${slug}/client.ts`)
      const { seasonalPlayer } = await import('/src/seasonal.ts')
      const { mountSceneShell } = await import('/tests/review/scene-shell.mjs')
      const kind = slug === 'bayram-ziyareti' ? 'bayram' : slug === 'sila-yolu' ? 'sila' : 'iftar'
      const state = { type: 'state', kind, now: 0, starts: 0, ends: kind === 'sila' ? 240000 : 10000, resultsAt: 0,
        count: 1, feed: [], phase: 'playing', next: 0, round: 0,
        players: [seasonalPlayer('Sen'), ...Array.from({ length: 4 }, (_, i) => seasonalPlayer(`Bilgisayar ${i + 1}`, true))],
        queue: [], totals: {}, street: 0 }
      await mountSceneShell(slug, client, state, () => {})
      window.revealFixture = state
    }, slug)
    await page.locator('.world-canvas').waitFor()
    await page.waitForTimeout(200)
    await page.evaluate(() => {
      const state = window.revealFixture
      state.phase = 'results'; state.now = state.resultsAt = state.ends
      if (state.kind === 'sila') for (const player of state.players) player.arrivedAt = 167000
      window.reviewSocket.deliver(state)
      setInterval(() => { state.now += 250; window.reviewSocket.deliver(state) }, 250)
    })
    const bar = page.locator('.results-reveal')
    try { await bar.waitFor({ timeout: 7000 }) } catch (error) {
      console.error(slug, width, height, await bar.evaluate(node => {
        const parents = []
        for (let parent = node; parent; parent = parent.parentElement) parents.push({
          class: parent.className, hidden: parent.hidden, display: getComputedStyle(parent).display,
          width: parent.getBoundingClientRect().width, height: parent.getBoundingClientRect().height })
        return parents
      }))
      throw error
    }
    const geometry = await bar.evaluate(node => {
      const button = node.querySelector('button'), name = node.querySelector('span')
      const range = document.createRange(); range.selectNodeContents(button)
      const box = button.getBoundingClientRect(), text = range.getBoundingClientRect()
      return { width: box.width, height: box.height, name: name.textContent,
        clipped: name.scrollWidth > name.clientWidth,
        centered: Math.abs(text.x + text.width / 2 - box.x - box.width / 2) < 1 }
    })
    assert.ok(geometry.width >= 44 && geometry.width <= 72 && geometry.height >= 44,
      `${slug} ${width}x${height}: compact 44px skip target: ${JSON.stringify(geometry)}`)
    assert.ok(!geometry.clipped && geometry.centered, `${slug}: full bot name and centred skip: ${JSON.stringify(geometry)}`)
    await context.close()
  }
  console.log('All three native reveal bars keep a compact centred skip and full normal bot names.')
} finally { await browser.close(); await server.close() }
