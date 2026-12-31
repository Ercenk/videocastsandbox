import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { chromium } from 'playwright-core'
import { WebSocket } from 'ws'
import { createHostedServer } from '../server/hosted.ts'

// Synthetic Access identities and keys stay in this process. Only the test
// browser's intercepted requests go to the ephemeral loopback server.
const host = 'scene.example.test'
const origin = `https://${host}`
const team = 'fixture.cloudflareaccess.com'
const audience = 'private-test'
const keys = await generateKeyPair('RS256')
const jwk = await exportJWK(keys.publicKey)
const assets = new Map()
for (const dir of ['/', '/assets/']) {
  for (const file of await readdir(join('dist-hosted', dir), { withFileTypes: true })) {
    if (file.isFile()) assets.set(dir + file.name, await readFile(join('dist-hosted', dir, file.name)))
  }
}
const server = createHostedServer({
  SUNDOWN_HOSTNAME: host, SUNDOWN_ACCESS_TEAM_DOMAIN: team,
  SUNDOWN_ACCESS_AUD: audience, SUNDOWN_PLAYTEST: 'true',
}, assets, async () => Response.json({ keys: [{ ...jwk, kid: 'fixture' }] }))
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const local = `127.0.0.1:${server.address().port}`
const errors = []
const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })

const phone = { width: 390, height: 844 }
const desktop = { width: 1440, height: 960 }

async function identity(id) {
  const token = await new SignJWT({ sub: `synthetic-${id}`, email: `tester${id}@example.test`, type: 'app' })
    .setIssuer(`https://${team}`).setAudience(audience).setExpirationTime('5m')
    .setProtectedHeader({ alg: 'RS256', kid: 'fixture' }).sign(keys.privateKey)
  return { host, 'Cf-Access-Jwt-Assertion': token }
}

async function view(id, path = '/pool/play', viewport = phone) {
  const mobile = viewport === phone
  const page = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 })
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(8000)
  const headers = await identity(id)
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    assert.equal(url.origin, origin)
    const response = await page.request.get(`http://${local}${url.pathname}`, { headers })
    assert.equal(response.status(), 200, url.pathname)
    await route.fulfill({ response })
  })
  await page.routeWebSocket('**/*', route => {
    const target = path === '/pool/play' ? '/pool/party?play' : '/pool/party?capture'
    assert.equal(route.url(), `wss://${host}${target}`)
    const upstream = new WebSocket(`ws://${local}${target}`, { headers, origin })
    upstream.on('message', data => {
      assert.doesNotMatch(data.toString(), /synthetic-|@example\.test/)
      route.send(data.toString())
    })
    upstream.on('close', () => route.close())
    route.onMessage(data => upstream.send(data))
    route.onClose(() => upstream.close())
    page.on('close', () => upstream.close())
  })
  await page.goto(origin + path)
  await page.locator('#wall li').first().waitFor()
  assert.equal(await page.locator('#reset, #fill, #random, #username, #custom').count(), 0)
  return page
}

async function checkFrame(page, viewport) {
  const { width, height } = viewport
  const frameWidth = Math.min(width, height * 9 / 16)
  const frame = await page.locator('main').boundingBox()
  assert.deepEqual(frame, { x: (width - frameWidth) / 2, y: 0, width: frameWidth, height })
  assert.equal(await page.locator('aside').count(), 0)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    document.documentElement.scrollHeight <= innerHeight))
  for (const selector of ['#feed', '#chat']) {
    const box = await page.locator(selector).boundingBox()
    assert.ok(box.x >= frame.x && box.x + box.width <= frame.x + frame.width)
    assert.ok(box.y > height * .6 && box.y + box.height <= height)
  }
}

async function openGifts(page) {
  await page.getByRole('button', { name: 'Open simulated gifts' }).click()
  const sheet = page.getByRole('dialog', { name: 'Simulated gifts' })
  await sheet.waitFor()
  assert.equal(await sheet.locator('#gifts button').count(), 4)
  const box = await sheet.boundingBox()
  const frame = await page.locator('main').boundingBox()
  assert.equal(box.x, frame.x)
  assert.equal(box.width, frame.width)
  assert.equal(box.y + box.height, frame.height)
  return sheet
}

async function joinParty(page, name, preview = false) {
  await page.getByLabel('Fake handle').fill(name)
  await page.getByLabel('Join comment').fill('join')
  if (preview && process.env.PLAYTEST_SCREENSHOT) {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: join(dirname(process.env.PLAYTEST_SCREENSHOT), 'join-review.png') })
  }
  await page.getByRole('button', { name: 'Join party' }).click()
}

try {
  const one = await view(1)
  const two = await view(2, '/pool/play', desktop)
  const capture = await view(3, '/pool')
  assert.equal(await capture.locator('input, button, dialog, #feed').count(), 0)
  assert.ok(await capture.locator('#invitation').isVisible())
  assert.ok(await one.locator('#gifts').isHidden())
  assert.ok(await one.locator('#self').isHidden())
  await joinParty(one, 'Sky', true)
  await one.locator('#self').getByText('@Sky', { exact: true }).waitFor()
  await joinParty(two, 'sky')
  await two.getByRole('alert').waitFor()
  await joinParty(two, 'Dune')
  await two.getByLabel('Comment', { exact: true }).fill('Meet me by the pool!')
  await two.getByRole('button', { name: 'Send comment' }).click()
  await one.getByText('Meet me by the pool!').waitFor()
  await one.reload()
  await one.locator('#self').getByText('@Sky', { exact: true }).waitFor()
  assert.ok(await one.getByLabel('Fake handle').isHidden())
  await checkFrame(one, phone)
  await checkFrame(two, desktop)
  await one.getByRole('button', { name: 'Sound' }).click()
  assert.equal(await one.locator('#audio').getAttribute('aria-pressed'), 'true')
  const sheet = await openGifts(one)
  await one.keyboard.press('Escape')
  await sheet.waitFor({ state: 'hidden' })
  await openGifts(one)
  await sheet.getByRole('button', { name: /VIP float/ }).click()
  await sheet.waitFor({ state: 'hidden' })
  await capture.locator('[data-guest="Sky"][data-effect="vip"]').waitFor()
  await openGifts(two)
  await two.mouse.click(10, desktop.height - 40)
  await two.getByRole('dialog').waitFor({ state: 'hidden' })
  await openGifts(two)
  await two.getByRole('button', { name: /DJ booth/ }).click()
  await capture.locator('#booth').getByText(/Dune/).waitFor()
  await one.locator('#wall li').first().getByText('@Dune').waitFor()
  if (process.env.PLAYTEST_SCREENSHOT) {
    const dir = dirname(process.env.PLAYTEST_SCREENSHOT)
    for (const [i, name] of ['Nova', 'Juno', 'Kai', 'Luna', 'Milo'].entries()) {
      const guest = new WebSocket(`ws://${local}/pool/party?play`, { headers: await identity(i + 4), origin })
      await once(guest, 'message')
      guest.send(JSON.stringify({ type: 'join', name, text: 'join' }))
      await once(guest, 'message')
      guest.send(JSON.stringify({ type: 'gift', streakId: crypto.randomUUID(), coins: [50, 25, 3, 50, 3][i] }))
      await once(guest, 'message')
      guest.close()
    }
    await two.getByLabel('Comment', { exact: true }).fill('Next song?')
    await two.getByRole('button', { name: 'Send comment' }).click()
    await one.getByText('Next song?').waitFor()
    await one.getByLabel('Comment', { exact: true }).fill('That sunset though!')
    await one.getByRole('button', { name: 'Send comment' }).click()
    await two.getByText('That sunset though!').waitFor()
    await one.evaluate(() => document.fonts.ready)
    await one.waitForTimeout(3300)
    await one.screenshot({ path: process.env.PLAYTEST_SCREENSHOT })
    await two.screenshot({ path: join(dir, 'pool-desktop.png') })
    await openGifts(one)
    await one.screenshot({ path: join(dir, 'pool-gifts.png') })
  }
  assert.deepEqual(errors, [])
  console.log('Passed: phone and desktop frame, chat, gift sheet, join, refresh, shared effects, capture, privacy')
} finally {
  await browser.close()
  server.close()
}
