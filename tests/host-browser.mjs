import assert from 'node:assert/strict'
import { on as events, once } from 'node:events'
import { readFileSync, readdirSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { createHostedServer } from '../server/hosted.ts'
import { WebSocket } from 'ws'

const env = {
  SUNDOWN_HOSTNAME: 'scene.example.test',
  SUNDOWN_ACCESS_TEAM_DOMAIN: 'fixture.cloudflareaccess.com',
  SUNDOWN_ACCESS_AUD: 'test-application',
  SUNDOWN_PLAYTEST: 'true',
}
const issuer = `https://${env.SUNDOWN_ACCESS_TEAM_DOMAIN}`
const keys = await generateKeyPair('RS256')
const publicKey = await exportJWK(keys.publicKey)
const tokens = new Map()
const portraitEmails = new Map()
for (const identity of ['host', 'guest']) {
  tokens.set(identity, await new SignJWT({ sub: `${identity}-fixture`, email: `${identity}@example.test` })
    .setProtectedHeader({ alg: 'RS256', kid: 'fixture' }).setIssuer(issuer)
    .setAudience(env.SUNDOWN_ACCESS_AUD).setExpirationTime('10m').sign(keys.privateKey))
}
for (const identity of ['portrait-guest', 'portrait-watching']) {
  const email = `${identity}.${'x'.repeat(42)}@${'synthetic.'.repeat(8)}example.test`
  portraitEmails.set(identity, email)
  tokens.set(identity, await new SignJWT({ sub: `${identity}-fixture`, email })
    .setProtectedHeader({ alg: 'RS256', kid: 'fixture' }).setIssuer(issuer)
    .setAudience(env.SUNDOWN_ACCESS_AUD).setExpirationTime('10m').sign(keys.privateKey))
}
const assets = new Map()
for (const directory of ['', 'assets']) for (const file of readdirSync(join('dist-hosted', directory), { withFileTypes: true })) {
  if (file.isFile()) assets.set(`/${directory ? directory + '/' : ''}${file.name}`, readFileSync(join('dist-hosted', directory, file.name)))
}
const servers = []
async function serve(enabled) {
  const hosted = createHostedServer({ ...env, ...(enabled && { GAME_HOST_EMAILS: 'host@example.test' }) }, assets,
    async () => Response.json({ keys: [{ ...publicKey, kid: 'fixture' }] }))
  // Synthetic loopback Access proxy: real signatures are still verified by the application.
  const proxy = createServer((req, res) => {
    const identity = req.headers['x-fixture-identity']
    req.headers.host = env.SUNDOWN_HOSTNAME
    req.headers['cf-access-jwt-assertion'] = tokens.get(identity)
    if (req.headers.origin) req.headers.origin = `https://${env.SUNDOWN_HOSTNAME}`
    hosted.emit('request', req, res)
  })
  proxy.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://localhost')
    req.headers['cf-access-jwt-assertion'] = tokens.get(url.searchParams.get('fixture'))
    url.searchParams.delete('fixture')
    req.url = url.pathname + url.search
    req.headers.host = env.SUNDOWN_HOSTNAME
    req.headers.origin = `https://${env.SUNDOWN_HOSTNAME}`
    hosted.emit('upgrade', req, socket, head)
  })
  proxy.listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  servers.push({ proxy, hosted })
  return `http://127.0.0.1:${proxy.address().port}`
}

let browser
try {
  const off = await serve(false), on = await serve(true)
  browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
  const errors = []
  async function context(identity, viewport = { width: 390, height: 844 }) {
    const context = await browser.newContext({ viewport,
      isMobile: true, hasTouch: true, extraHTTPHeaders: { 'X-Fixture-Identity': identity } })
    await context.addInitScript(identity => {
      if (!location.protocol.startsWith('http')) return
      for (const slug of ['bayram-ziyareti', 'iftar-sofrasi', 'sila-yolu']) {
        localStorage.setItem(`practice-v1:${slug}`, 'complete')
        localStorage.setItem(`guided-round-v1:${slug}`, 'complete')
      }
      window.fixtureSocketAttempts = 0
      const Native = window.WebSocket
      window.WebSocket = class extends Native {
        constructor(input, protocols) {
          const url = new URL(input); url.searchParams.set('fixture', identity)
          super(url, protocols)
          window.fixtureSocketAttempts++
          this.addEventListener('message', event => {
            if (event.data.includes('@example.test') || event.data.includes('"email"')) throw new Error('Private email leaked into a game frame')
            const state = JSON.parse(event.data)
            if (state.type === 'state') window.fixtureState = state
          })
          this.addEventListener('close', event => { window.fixtureClose = event.code })
        }
      }
    }, identity)
    context.on('page', page => page.on('pageerror', error => errors.push(error.message)))
    return context
  }
  if (process.env.HOST_PORTRAIT_ONLY === '1') {
    const checks = []
    const nativeSockets = []
    async function nativePlayer(base, identity, slug, name) {
      const socket = new WebSocket(`${base.replace('http:', 'ws:')}/${slug}/party?play&fixture=${identity}`)
      nativeSockets.push(socket)
      const frames = events(socket, 'message', { close: ['close'] })
      async function read() {
        const frame = await frames.next()
        assert.equal(frame.done, false)
        const text = frame.value[0].toString()
        assert.equal(text.includes('"email"'), false, 'private fields must not enter game frames')
        for (const email of portraitEmails.values()) assert.equal(text.includes(email), false)
        return JSON.parse(text)
      }
      await read()
      if (name) {
        socket.send(JSON.stringify({ type: 'join', name, text: slug === 'pool' ? 'join' : 'katıl',
          ...(slug !== 'pool' && { listing: false }) }))
        let state = await read()
        while (state.type !== 'state' || state.self !== name) state = await read()
      }
      return socket
    }
    try {
      for (const [width, height] of [[320, 568], [360, 560], [360, 640], [375, 553], [375, 667],
        [390, 664], [390, 844], [412, 732], [430, 932]]) {
        const base = await serve(true)
        const player = await nativePlayer(base, 'portrait-guest', 'pool', 'W'.repeat(18))
        const tab = await nativePlayer(base, 'portrait-guest', 'pool')
        const watcher = await nativePlayer(base, 'portrait-watching', 'iftar-sofrasi', 'M'.repeat(18))
        watcher.close()
        await once(watcher, 'close')
        const hostContext = await context('host', { width, height })
        const external = []
        await hostContext.route('**/*', route => {
          if (new URL(route.request().url()).origin !== base) {
            external.push(route.request().url())
            return route.abort()
          }
          return route.continue()
        })
        const page = await hostContext.newPage()
        await page.goto(`${base}/host`)
        await page.getByRole('heading', { name: 'W'.repeat(18), exact: true }).waitFor()
        await page.getByRole('heading', { name: 'M'.repeat(18), exact: true }).waitFor()
        const data = await page.evaluate(async () => (await fetch('/host/data')).json())
        assert.equal(data.people.length, 2)
        assert.equal(data.people.some(person => person.email.length > 150), true)
        assert.equal(data.people.some(person => person.status === 'disconnected'), true)
        const geometry = await page.evaluate(() => ({
          width: innerWidth, height: innerHeight,
          scrollWidth: document.documentElement.scrollWidth,
          buttons: [...document.querySelectorAll('button')].map(button => {
            const { width, height } = button.getBoundingClientRect()
            return { width, height }
          }),
          headingsFit: [...document.querySelectorAll('article h2')].every(node => node.scrollWidth <= node.clientWidth),
          headings: [...document.querySelectorAll('article h2')].map(node => ({ clientWidth: node.clientWidth, scrollWidth: node.scrollWidth })),
        }))
        assert.equal(geometry.width, width, JSON.stringify(geometry))
        assert.equal(geometry.height, height)
        assert.ok(geometry.scrollWidth <= width, `${width}x${height}: horizontal overflow`)
        assert.equal(geometry.headingsFit, true, 'long valid handles must wrap, not clip')
        for (const button of geometry.buttons) assert.ok(button.width >= 44 && button.height >= 44, '44px touch targets')
        const counts = await page.evaluate(async () => (await fetch('/availability')).text())
        assert.equal(counts.includes('"email"'), false)
        for (const email of portraitEmails.values()) assert.equal(counts.includes(email), false)
        if (process.env.ARTIFACT_DIR) {
          await mkdir(process.env.ARTIFACT_DIR, { recursive: true })
          const redact = async route => {
            const response = await route.fetch()
            const data = await response.json()
            for (const person of data.people) person.email = '[SYNTHETIC SIGN-IN EMAIL REDACTED]'
            await route.fulfill({ response, json: data })
          }
          await page.route('**/host/data', redact)
          await page.locator('article p').evaluateAll(nodes => {
            for (const node of nodes) if (node.textContent.includes('@')) node.textContent = '[SYNTHETIC SIGN-IN EMAIL REDACTED]'
          })
          assert.equal(await page.locator('article').evaluateAll(nodes => nodes.some(node => node.textContent.includes('@'))), false)
          await page.screenshot({ path: join(process.env.ARTIFACT_DIR, `host-portrait-${width}x${height}-redacted.png`), fullPage: true })
          await page.unroute('**/host/data', redact)
        }
        const card = page.locator('article').filter({ has: page.getByRole('heading', { name: 'W'.repeat(18), exact: true }) })
        page.once('dialog', dialog => dialog.dismiss())
        await card.getByRole('button', { name: 'Çıkar', exact: true }).click()
        assert.equal(player.readyState, WebSocket.OPEN)
        const delay = async route => {
          await new Promise(resolve => setTimeout(resolve, 300))
          await route.continue()
        }
        await page.route('**/host/remove?*', delay)
        const closed = [once(player, 'close'), once(tab, 'close')]
        page.once('dialog', dialog => dialog.accept())
        await card.getByRole('button', { name: 'Çıkar', exact: true }).click()
        assert.equal(await card.getByRole('button', { name: 'Çıkar', exact: true }).isDisabled(), true)
        for (const [code] of await Promise.all(closed)) assert.equal(code, 4001)
        await page.getByRole('heading', { name: 'W'.repeat(18), exact: true }).waitFor({ state: 'detached' })
        assert.equal(await page.getByRole('heading', { name: 'M'.repeat(18), exact: true }).count(), 1)
        assert.equal(await page.evaluate(async () => (await fetch('/host/remove?target=synthetic', { method: 'POST' })).status), 204)
        assert.deepEqual(external, [])
        assert.equal((await hostContext.request.get(`${off}/host`)).status(), 404)
        assert.equal((await hostContext.request.post(`${off}/host/remove?target=synthetic`)).status(), 404)
        checks.push({ width, height, ...geometry, confirmedRemoval: true, privacy: true })
        await hostContext.close()
      }
      assert.deepEqual(errors, [])
      if (process.env.ARTIFACT_DIR) await writeFile(join(process.env.ARTIFACT_DIR, 'host-portrait-checks.json'), JSON.stringify(checks, null, 2))
      console.log('Host-only portrait gate passed: 320x568, 360x560, 360x640, 375x553, 375x667, 390x664, 390x844, 412x732, 430x932; long synthetic fields, 44px targets, privacy and confirmed all-tab removal.')
    } finally {
      for (const socket of nativeSockets) socket.terminate()
    }
  } else {
  const guest = await context('guest')
  for (const slug of ['pool', 'bayram-ziyareti', 'iftar-sofrasi', 'sila-yolu']) {
    const page = await guest.newPage()
    await page.goto(`${off}/${slug}/play`)
    await page.waitForFunction(() => !!window.fixtureState)
    assert.equal(await page.locator('.game-host-notice').count(), 0)
    await page.goto(`${on}/${slug}/play`)
    await page.waitForFunction(() => !!window.fixtureState)
    assert.equal(await page.locator('.game-host-notice').count(), 1)
    assert.match(await page.locator('.game-host-notice').innerText(), slug === 'pool' ? /host.*sign-in email/i : /ev sahibi.*giriş e-posta/i)
    await page.close()
  }
  const player = await guest.newPage()
  await player.goto(`${on}/pool/play`)
  await player.waitForFunction(() => !!window.fixtureState)
  await player.locator('#handle').fill('Fikret')
  await player.locator('#phrase').fill('join')
  await player.locator('#join button').click()
  await player.waitForFunction(() => window.fixtureState?.self === 'Fikret')
  const tab = await guest.newPage()
  await tab.goto(`${on}/pool/play`)
  await tab.waitForFunction(() => window.fixtureState?.self === 'Fikret')
  const hostContext = await context('host')
  const host = await hostContext.newPage()
  await host.goto(`${on}/host`)
  await host.getByRole('heading', { name: 'Fikret' }).waitFor()
  assert.equal(await host.getByText('guest@example.test', { exact: true }).count(), 1)
  const overflow = await host.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  assert.equal(overflow, false)
  if (process.env.ARTIFACT_DIR) {
    await mkdir(process.env.ARTIFACT_DIR, { recursive: true })
    await host.getByText('guest@example.test', { exact: true }).evaluate(node => { node.textContent = '[sentetik giriş e-postası]' })
    await host.screenshot({ path: join(process.env.ARTIFACT_DIR, 'host-phone-redacted.png'), fullPage: true })
  }
  host.once('dialog', dialog => dialog.dismiss())
  await host.getByRole('button', { name: 'Çıkar', exact: true }).click()
  assert.equal(await player.evaluate(() => window.fixtureState.self), 'Fikret')
  await host.route('**/host/remove?*', async route => {
    await new Promise(resolve => setTimeout(resolve, 300))
    await route.continue()
  })
  host.once('dialog', dialog => dialog.accept())
  await host.getByRole('button', { name: 'Çıkar', exact: true }).click()
  assert.equal(await host.getByRole('button', { name: 'Çıkar', exact: true }).isDisabled(), true)
  for (const page of [player, tab]) {
    await page.waitForFunction(() => window.fixtureClose === 4001)
    const attempts = await page.evaluate(() => window.fixtureSocketAttempts)
    await page.waitForTimeout(1700)
    assert.equal(await page.evaluate(() => window.fixtureSocketAttempts), attempts, 'removed tabs must not silently reconnect')
    assert.match(await page.locator('#error').innerText(), /removed/i)
  }
  await player.reload()
  await player.waitForFunction(() => window.fixtureState && window.fixtureState.self === null)
  await player.locator('#handle').fill('Fikret')
  await player.locator('#phrase').fill('join')
  await player.locator('#join button').click()
  await player.waitForFunction(() => window.fixtureState?.self === 'Fikret')
  for (const [index, slug] of ['bayram-ziyareti', 'iftar-sofrasi', 'sila-yolu'].entries()) {
    const name = `Çağrı ${index + 1}`
    const page = await guest.newPage()
    await page.goto(`${on}/${slug}/play?room=aaaaaaaaaaaaaaaa`)
    await page.waitForFunction(() => !!window.fixtureState)
    await page.getByLabel('Adın', { exact: true }).fill(name)
    await page.locator('.seasonal-join button[type=submit]').click()
    await page.waitForFunction(name => window.fixtureState?.self === name, name)
    const second = await guest.newPage()
    await second.goto(`${on}/${slug}/play?room=aaaaaaaaaaaaaaaa`)
    await second.waitForFunction(name => window.fixtureState?.self === name, name)
    await host.getByRole('button', { name: 'Yenile', exact: true }).click()
    await host.getByRole('heading', { name, exact: true }).waitFor()
    host.once('dialog', dialog => dialog.accept())
    await host.locator('article').filter({ has: host.getByRole('heading', { name, exact: true }) })
      .getByRole('button', { name: 'Çıkar', exact: true }).click()
    for (const removed of [page, second]) {
      await removed.waitForFunction(() => window.fixtureClose === 4001)
      const attempts = await removed.evaluate(() => window.fixtureSocketAttempts)
      await removed.waitForTimeout(1700)
      assert.equal(await removed.evaluate(() => window.fixtureSocketAttempts), attempts)
      assert.match(await removed.locator('.seasonal-error').innerText(), /seni çıkardı/)
    }
    await page.reload()
    await page.waitForFunction(() => window.fixtureState && window.fixtureState.self === null)
    await page.getByLabel('Adın', { exact: true }).fill(name)
    await page.locator('.seasonal-join button[type=submit]').click()
    await page.waitForFunction(name => window.fixtureState?.self === name, name)
    await page.close(); await second.close()
    await host.getByRole('button', { name: 'Yenile', exact: true }).click()
  }
  await guest.close(); await hostContext.close()
  assert.deepEqual(errors, [])
  console.log('Host phone page, conditional four-game notices, all-tab removal and explicit rejoin passed (synthetic verified Access).')
  }
} finally {
  await browser?.close()
  for (const { proxy, hosted } of servers) { proxy.closeAllConnections(); proxy.close(); hosted.emit('close') }
}
