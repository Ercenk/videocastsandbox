import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { assertTextContrast, portraitViewports } from './mobile-layout.mjs'

const port = process.env.HOME_TEST_PORT || '5357', base = `http://127.0.0.1:${port}`
const phoneSizes = process.env.PORTRAIT_MATRIX === '1' ? portraitViewports : portraitViewports.filter(({ width, height }) => ['320x568', '390x844', '430x932'].includes(`${width}x${height}`))
const server = spawn(process.execPath, ['server.ts', '--preview'], {
  env: { ...process.env, PORT: port }, stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Home preview exited') })])
  browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
  const context = await browser.newContext({ viewport: portraitViewports[0], isMobile: true, hasTouch: true })
  await context.addInitScript(() => {
    for (const slug of ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi']) {
      localStorage.setItem(`practice-v1:${slug}`, 'complete')
      localStorage.setItem(`guided-round-v1:${slug}`, 'complete')
    }
  })
  const page = await context.newPage(), errors = []
  page.on('pageerror', error => errors.push(error.message))
  let availabilityRequests = 0, taken = 12, unavailable = false
  await page.route('**/availability', async route => {
    availabilityRequests++
    await route.fulfill({
      status: unavailable ? 503 : 200, contentType: 'application/json',
      body: JSON.stringify({ games: ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi', 'pool'].map(slug => ({ slug, quota: slug === 'pool' ? 80 : 60, taken })) }),
    })
  })
  const requests = []
  page.on('request', request => requests.push(request.url()))
  const response = await page.goto(base + '/')
  assert.equal(response.status(), 200)
  await page.locator('.home-card').first().waitFor()
  const games = ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi', 'pool']
  assert.deepEqual(await page.locator('.home-card').evaluateAll(cards => cards.map(card => card.getAttribute('href'))), games.map(slug => `/${slug}/play`))
  assert.equal(await page.locator('canvas').count(), 0, 'home starts no live WebGL scene')
  assert.match(await page.innerText('main'), /İngilizce parti odası/)
  assert.match(await page.innerText('main'), /Süre sınırı yok/)
  assert.equal(await page.locator('.game-availability').count(), 4, 'each card has a real available-place meter')
  await page.locator('[data-game="bayram-ziyareti"] .game-availability-label').getByText('48 yer boş', { exact: true }).waitFor()
  assert.equal(await page.locator('[data-game="bayram-ziyareti"] meter').evaluate(node => node.value), 48)
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')) })
  const hiddenRequests = availabilityRequests
  await page.waitForTimeout(5200)
  assert.equal(availabilityRequests, hiddenRequests, 'hidden pages pause count polling')
  taken = 60
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange')) })
  await page.locator('[data-game="bayram-ziyareti"] .game-availability-label').getByText('Dolu', { exact: true }).waitFor()
  assert.equal(await page.locator('[data-game="bayram-ziyareti"] meter').evaluate(node => node.value), 0)
  assert.equal(await page.locator('[data-game="bayram-ziyareti"]').getAttribute('href'), '/bayram-ziyareti/play', 'full games still open')
  unavailable = true
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForFunction(() => [...document.querySelectorAll('.game-availability')].every(node => node.hidden))
  unavailable = false; taken = 12
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.locator('[data-game="bayram-ziyareti"] .game-availability-label').getByText('48 yer boş', { exact: true }).waitFor()
  const artifacts = process.env.ARTIFACT_DIR
  if (artifacts) await mkdir(artifacts, { recursive: true })
  for (const viewport of [...phoneSizes, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport)
    await page.waitForTimeout(100)
    const issues = await page.evaluate(() => {
      const issues = []
      if (document.documentElement.scrollWidth > innerWidth) issues.push('horizontal overflow')
      for (const card of document.querySelectorAll('.home-card')) {
        const rect = card.getBoundingClientRect()
        if (rect.width < 44 || rect.height < 44 || rect.left < 0 || rect.right > innerWidth + 1) issues.push('card geometry')
        if (!card.getAttribute('aria-label')) issues.push('missing accessible game name')
        if (card.querySelector('.home-logo').getBoundingClientRect().bottom > card.querySelector('.home-art').getBoundingClientRect().top) issues.push('logo overlaps its artwork')
      }
      for (const node of document.querySelectorAll('h1,h2,p,.home-duration,.home-action')) {
        if (getComputedStyle(node).fontSize.replace('px', '') < 12) issues.push('small text')
      }
      return issues
    })
    assert.deepEqual(issues, [], `${viewport.width}x${viewport.height}`)
    await assertTextContrast(page, `home ${viewport.width}x${viewport.height}`)
    for (const card of await page.locator('.home-card').all()) {
      await card.scrollIntoViewIfNeeded()
      await assertTextContrast(page, `home card ${viewport.width}x${viewport.height}`)
    }
    await page.evaluate(() => scrollTo(0, 0))
    if (artifacts && [320, 390, 1440].includes(viewport.width) && [568, 844, 900].includes(viewport.height)) {
      await page.screenshot({ path: join(artifacts, `home-${viewport.width}x${viewport.height}.png`), fullPage: true })
    }
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await page.locator('.home-logo').first().evaluate(node => getComputedStyle(node).animationName), 'none')
  await page.keyboard.press('Tab')
  assert.equal(await page.locator('.home-card').first().evaluate(node => node === document.activeElement), true)
  assert.notEqual(await page.locator('.home-card').first().evaluate(node => getComputedStyle(node).outlineStyle), 'none')
  await page.evaluate(() => {
    document.querySelector('main').style.setProperty('--safe-top', '24px')
    document.querySelector('main').style.setProperty('--safe-bottom', '20px')
  })
  const homeRequests = [...new Set(requests)].filter(url => new URL(url).pathname !== '/availability')
  for (const slug of games) {
    const result = await page.request.get(`${base}/${slug}/play`)
    assert.equal(result.status(), 200)
    assert.match(await result.text(), /main/)
  }
  for (const slug of games.filter(slug => slug !== 'pool')) {
    await page.goto(base)
    await page.locator(`.home-card[data-game="${slug}"]`).click()
    await page.getByRole('link', { name: 'Oyunlara dön', exact: true }).waitFor()
    assert.equal(new URL(page.url()).pathname, `/${slug}/play`)
    await page.getByRole('link', { name: 'Oyunlara dön', exact: true }).click()
    await page.locator('.home-card').first().waitFor()
    assert.equal(new URL(page.url()).pathname, '/')
  }
  const legacy = await page.request.get(`${base}/play?room=abc&tag=a%20b&tag=x?y`, { maxRedirects: 0 })
  assert.equal(legacy.status(), 302)
  assert.equal(legacy.headers().location, '/pool/play?room=abc&tag=a%20b&tag=x?y')
  assert.equal((await page.request.get(base + '/missing-game')).status(), 404)
  let bytes = 0
  for (const url of homeRequests) {
    assert.equal(new URL(url).origin, base, 'home uses only first-party assets')
    const asset = await page.request.get(url)
    assert.equal(asset.status(), 200)
    bytes += (await asset.body()).length
  }
  assert.ok(bytes < 400_000, `sharp 2x home initial payload ${bytes} bytes must remain below 400 kB`)
  assert.deepEqual(errors, [])
  console.log(`Passed: registry cards, protected-route contract, ${phoneSizes.length} phones/tablet/desktop, accessible focus, reduced motion; initial home payload ${bytes} bytes.`)
} finally {
  await browser?.close()
  server.kill()
}
