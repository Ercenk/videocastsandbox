import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { assertMobileLayout, portraitViewports } from './mobile-layout.mjs'

const port = 5367
const server = spawn(process.execPath, ['server.ts', '--preview'], {
  env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Availability preview exited') })])
  browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
  for (const slug of ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi']) {
    const context = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true })
    await context.addInitScript(() => {
      for (const slug of ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi']) {
        localStorage.setItem(`practice-v1:${slug}`, 'complete')
        localStorage.setItem(`guided-round-v1:${slug}`, 'complete')
      }
      window.joinAttempts = []
      window.WebSocket = class extends WebSocket {
        constructor(...args) {
          super(...args)
          this.addEventListener('message', event => {
            const state = JSON.parse(event.data)
            if (state.type === 'state') window.latestState = state
          })
        }
        send(data) {
          const command = JSON.parse(data)
          if (command.type === 'join') {
            window.joinAttempts.push(command)
            if (window.joinAttempts.length === 1) {
              queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', {
                data: JSON.stringify({ type: 'error', code: 'quota-full', message: 'Oyun dolu. Yer açılınca otomatik katılacaksın.' }),
              })))
              return
            }
          }
          super.send(data)
        }
      }
    })
    const page = await context.newPage(), errors = []
    page.on('pageerror', error => errors.push(error.message))
    let full = true
    await page.route('**/availability', route => route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ games: [{ slug, quota: 60, taken: full ? 60 : 59 }] }),
    }))
    await page.goto(`http://127.0.0.1:${port}/${slug}/play`)
    await page.waitForFunction(() => window.latestState?.type === 'state')
    await page.locator('.seasonal-join .game-availability-label').getByText('Dolu', { exact: true }).waitFor()
    assert.match(await page.locator('.seasonal-join').innerText(), /yer açılınca otomatik/, 'full games explain admission before the first join tap')
    await page.getByLabel('Adın', { exact: true }).fill('Deneme')
    await page.getByRole('button', { name: 'Listede gösterme', exact: true }).click()
    if (slug === 'sila-yolu') await page.getByLabel('Memleketin', { exact: true }).fill('İzmir')
    await page.locator('.seasonal-join button[type=submit]').click()
    await page.locator('.seasonal-error').waitFor({ state: 'visible' })
    assert.equal(await page.locator('.seasonal-error').innerText(), 'Oyun dolu. Yer açılınca otomatik katılacaksın.')
    const sizes = process.env.PORTRAIT_MATRIX === '1' ? portraitViewports : portraitViewports.filter(({ width, height }) => ['320x568', '390x844', '430x932'].includes(`${width}x${height}`))
    for (const viewport of sizes) {
      await page.setViewportSize(viewport)
      await page.waitForFunction(() => {
        const rect = document.querySelector('#scene').getBoundingClientRect()
        return rect.top === 0 && rect.left === 0 && rect.width === innerWidth && rect.height === innerHeight
      })
      await assertMobileLayout(page, { slug, phase: 'join' })
    }
    await page.waitForTimeout(300)
    assert.equal(await page.evaluate(() => window.joinAttempts.length), 1, 'full counts never spam admission')
    full = false
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await page.waitForFunction(() => window.latestState?.self === 'Deneme')
    assert.equal(await page.locator('.seasonal-join').isVisible(), false, 'a released place admits without reloading')
    const attempts = await page.evaluate(() => window.joinAttempts)
    assert.equal(attempts.length, 2)
    assert.deepEqual(attempts[1], attempts[0], 'retry preserves the chosen name, listing choice and game phrase')
    if (slug === 'sila-yolu') {
      await page.waitForFunction(() => window.latestState.players.some(player => player.name === 'Deneme' && player.city === 'İzmir'))
    }
    assert.equal(await page.evaluate(() => performance.getEntriesByType('navigation').length), 1)
    assert.deepEqual(errors, [])
    await context.close()
  }
  console.log('Passed: three real seasonal joins after synthetic quota refusals; truthful meters, no reload/spam, retained profile and listing choice.')
} finally {
  await browser?.close()
  server.kill()
}
