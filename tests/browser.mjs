import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { once } from 'node:events'
import { stripVTControlCharacters } from 'node:util'
import { chromium } from 'playwright-core'

// Use a disposable party: this check fills and resets the room.
const port = '5198'
const url = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['server.ts', '--preview'], {
  env: { ...process.env, PORT: port }, stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  const [ready] = await Promise.race([
    once(server.stdout, 'data', { signal: AbortSignal.timeout(15000) }),
    once(server, 'exit').then(() => { throw new Error('Preview server exited') }),
  ])
  assert.ok(stripVTControlCharacters(ready.toString()).includes(url))
  browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
  const studio = await browser.newPage({ viewport: { width: 1366, height: 870 } })
  const output = await browser.newPage({ viewport: { width: 1080, height: 1920 } })
  const errors = []
  for (const page of [studio, output]) {
    page.on('pageerror', e => errors.push(e.message))
    page.setDefaultTimeout(10000)
  }
  await studio.goto(url + '/play')
  assert.equal(studio.url(), url + '/pool/play')
  await studio.getByText('Connected', { exact: true }).waitFor()
  assert.equal((await studio.request.get(url + '/missing/studio')).status(), 404)
  assert.equal(await studio.locator('#capture-link').getAttribute('href'), '/pool')
  await studio.goto(url + '/pool/studio')
  await studio.getByText('Connected', { exact: true }).waitFor()
  await studio.getByRole('button', { name: 'Sound off' }).click()
  await studio.getByRole('button', { name: 'Sound on' }).click()
  await output.addInitScript(() => {
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args)
        window.captureSocket = this
      }
    }
  })
  await output.goto(url + '/pool')
  assert.equal(await output.locator('button, input').count(), 0)
  assert.deepEqual(await output.locator('#scene').boundingBox(), { x: 0, y: 0, width: 1080, height: 1920 })
  await studio.getByLabel('Username', { exact: true }).fill('nova')
  await studio.getByLabel('Comment', { exact: true }).fill('Sunset!')
  await studio.getByRole('button', { name: 'Send comment' }).click()
  await studio.getByText('Sunset!', { exact: true }).waitFor()
  await output.locator('[data-guest="nova"]').waitFor()
  for (const action of ['Splash', 'VIP float', 'Champagne', 'DJ booth']) {
    await studio.getByRole('button', { name: new RegExp(action, 'i') }).click()
    await output.locator(`[data-effect="${action.split(' ')[0].toLowerCase()}"]`).first().waitFor()
  }
  await output.reload()
  await output.locator('[data-effect="dj"]').getByText(/nova/).waitFor()
  await studio.getByRole('button', { name: 'Fill crowd' }).click()
  await output.waitForFunction(() => document.querySelectorAll('[data-guest]').length === 80)
  await output.evaluate(() => window.captureSocket.close())
  await output.waitForFunction(() => window.captureSocket.readyState === WebSocket.OPEN)
  studio.on('dialog', d => d.accept())
  await studio.getByRole('button', { name: 'Reset room' }).click()
  await output.waitForFunction(() => document.querySelectorAll('[data-guest]').length === 0)
  // Serve the actual hosted build via intercepted HTTPS. No network or Access account needed.
  const hosted = await browser.newPage()
  hosted.on('pageerror', e => errors.push(e.message))
  await hosted.route('**/*', route => {
    const path = new URL(route.request().url()).pathname
    return route.fulfill({ path: join('dist-hosted', path === '/pool' ? 'index.html' : path) })
  })
  await hosted.routeWebSocket('**/*', ws => {
    assert.equal(ws.url(), 'wss://scene.example.test/pool/party?capture')
    ws.send(JSON.stringify({ type: 'state', now: Date.now(), count: 0, guests: [], hosts: [], queue: [], dj: null, feed: [] }))
  })
  await hosted.goto('https://scene.example.test/pool')
  await hosted.locator('#wall li').first().waitFor()
  assert.equal(await hosted.locator('button, input, template').count(), 0)
  const entry = await hosted.locator('script[type=module]').getAttribute('src')
  assert.doesNotMatch(await readFile(join('dist-hosted', entry), 'utf8'), /#username|#custom|#reset|#fill|Fill crowd/)
  assert.deepEqual(errors, [])
  console.log('Passed: sound toggle, comment, all gift effects, capture, reload, reconnect, 80 guests, reset and hosted WSS routing')
} finally {
  await browser?.close()
  server.kill()
}
