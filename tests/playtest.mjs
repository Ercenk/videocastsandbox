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

async function view(id, path = '/play') {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(8000)
  const token = await new SignJWT({ sub: `synthetic-${id}`, email: `tester${id}@example.test`, type: 'app' })
    .setIssuer(`https://${team}`).setAudience(audience).setExpirationTime('5m')
    .setProtectedHeader({ alg: 'RS256', kid: 'fixture' }).sign(keys.privateKey)
  const headers = { host, 'Cf-Access-Jwt-Assertion': token }
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    assert.equal(url.origin, origin)
    const response = await page.request.get(`http://${local}${url.pathname}`, { headers })
    assert.equal(response.status(), 200, url.pathname)
    await route.fulfill({ response })
  })
  await page.routeWebSocket('**/*', route => {
    const target = path === '/play' ? '/party?play' : '/party?capture'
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
  const two = await view(2)
  const capture = await view(3, '/')
  assert.equal(await capture.locator('input, button').count(), 0)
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
  assert.ok(await one.locator('#welcome').isHidden())
  assert.ok(await one.getByLabel('Fake handle').isHidden())
  await one.getByRole('button', { name: /VIP float/ }).click()
  await capture.locator('[data-guest="Sky"][data-effect="vip"]').waitFor()
  await two.getByRole('button', { name: /DJ booth/ }).click()
  await capture.locator('#booth').getByText(/Dune/).waitFor()
  await one.locator('#wall li').first().getByText('@Dune').waitFor()
  assert.ok(await one.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    document.querySelector('#gifts').getBoundingClientRect().bottom <= innerHeight))
  assert.deepEqual(errors, [])
  if (process.env.PLAYTEST_SCREENSHOT) {
    await one.evaluate(() => document.fonts.ready)
    await one.waitForTimeout(1500)
    await one.screenshot({ path: process.env.PLAYTEST_SCREENSHOT, fullPage: true })
  }
  console.log('Passed: private mobile join, duplicate alias, refresh, shared comment and gifts, clean capture, identity privacy')
} finally {
  await browser.close()
  server.close()
}
