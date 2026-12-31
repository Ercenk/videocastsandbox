import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { on, once } from 'node:events'
import { request } from 'node:http'
import test, { type TestContext } from 'node:test'
import { exportJWK, generateKeyPair, SignJWT, type FetchImplementation } from 'jose'
import { WebSocket } from 'ws'
import { createHostedServer } from '../server/hosted.ts'
import type { Message } from '../src/protocol.ts'

const env = {
  SUNDOWN_HOSTNAME: 'scene.example.test',
  SUNDOWN_ACCESS_TEAM_DOMAIN: 'fixture.cloudflareaccess.com',
  SUNDOWN_ACCESS_AUD: 'test-application',
}
const origin = `https://${env.SUNDOWN_HOSTNAME}`
const issuer = `https://${env.SUNDOWN_ACCESS_TEAM_DOMAIN}`
const assets = new Map([
  ['/index.html', Buffer.from('scene')],
  ['/assets/scene.js', Buffer.from('draw()')],
])
const keys = await generateKeyPair('RS256')
const publicKey = await exportJWK(keys.publicKey)
const alice = { sub: 'alice-fixture-subject', email: 'alice@example.test' }
const bob = { sub: 'bob-fixture-subject', email: 'bob@example.test' }
const play = '/pool/party?play'
const capturePath = '/pool/party?capture'
const join = (name: string) => ({ type: 'join', name, text: ' JOIN ' })
const gift = (coins: number) => ({ type: 'gift', coins, streakId: randomUUID() })

function sign(claims = {}, key = keys.privateKey) {
  return new SignJWT({
    iss: issuer, aud: [env.SUNDOWN_ACCESS_AUD], exp: Math.floor(Date.now() / 1000) + 300, ...claims,
  }).setProtectedHeader({ alg: 'RS256', kid: 'local' }).sign(key)
}

async function serve(t: TestContext, playtest?: string, fetchKeys: FetchImplementation = async url => {
  assert.equal(url, `${issuer}/cdn-cgi/access/certs`)
  return Response.json({ keys: [{ ...publicKey, kid: 'local' }] })
}) {
  const server = createHostedServer({ ...env, SUNDOWN_PLAYTEST: playtest }, assets, fetchKeys)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const port = address.port
  function headers(token?: string, host = env.SUNDOWN_HOSTNAME) {
    return token ? { Host: host, 'Cf-Access-Jwt-Assertion': token } : { Host: host }
  }
  function http(path: string, token?: string, method = 'GET', host = env.SUNDOWN_HOSTNAME) {
    return new Promise<{ status?: number; body: string; location?: string }>((resolve, reject) => {
      const req = request({ hostname: '127.0.0.1', port, path, method, headers: headers(token, host) }, res => {
        let body = ''
        res.on('data', chunk => { body += chunk })
        res.on('end', () => resolve({ status: res.statusCode, body,
          ...(res.headers.location && { location: res.headers.location }) }))
      })
      req.on('error', reject)
      req.end()
    })
  }
  function ws(token?: string, path = capturePath, from = origin) {
    const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`, { headers: headers(token), origin: from })
    t.after(() => socket.terminate())
    return socket
  }
  return { http, ws }
}

function connect(client: WebSocket) {
  const frames = on(client, 'message', { close: ['close'] })
  async function read(): Promise<Message> {
    const frame = await frames.next()
    assert.ok(!frame.done)
    const text = frame.value[0].toString()
    assert.doesNotMatch(text, /fixture-subject|@example\.test/)
    return JSON.parse(text)
  }
  async function state() {
    const message = await read()
    assert.equal(message.type, 'state')
    return message
  }
  async function reject(data: unknown) {
    client.send(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data))
    const message = await read()
    assert.equal(message.type, 'error')
    return message.message
  }
  return { client, send: (command: unknown) => client.send(JSON.stringify(command)), state, reject }
}

test('hosted startup requires a single hostname, Cloudflare team domain, AUD and built index', () => {
  for (const name of Object.keys(env)) {
    assert.throws(() => createHostedServer({ ...env, [name]: ' ' }, assets))
  }
  assert.throws(() => createHostedServer({ ...env, SUNDOWN_HOSTNAME: '*.example.test' }, assets))
  assert.throws(() => createHostedServer({ ...env, SUNDOWN_ACCESS_TEAM_DOMAIN: 'other.example.test' }, assets))
  assert.throws(() => createHostedServer(env, new Map()))
})

test('Access signature, expiry, issuer and audience are mandatory on HTTP and WS', async t => {
  const { http, ws } = await serve(t)
  const untrusted = await generateKeyPair('RS256')
  for (const token of [
    undefined, 'malformed', await sign({ exp: undefined }), await sign({ exp: 1 }),
    await sign({ aud: 'other-app' }), await sign({ iss: 'https://other.cloudflareaccess.com' }),
    await sign({}, untrusted.privateKey),
  ]) {
    assert.equal((await http('/pool', token)).status, 403)
    await assert.rejects(once(ws(token), 'open'), /403/)
  }
  for (const path of ['/assets/scene.js', '/healthz', '/party', '/missing']) {
    assert.equal((await http(path)).status, 403)
  }
})

test('unavailable verification keys fail closed on both protocols', async t => {
  const { http, ws } = await serve(t, undefined, async () => new Response(null, { status: 503 }))
  const token = await sign()
  assert.equal((await http('/pool', token)).status, 403)
  await assert.rejects(once(ws(token), 'open'), /403/)
})

test('authenticated legacy links redirect with the entire query string', async t => {
  const { http } = await serve(t, 'true')
  const token = await sign(alice)
  for (const [from, to] of [['/', '/pool'], ['/play', '/pool/play']]) {
    for (const query of ['', '?capture&tag=sun%20set&tag=a?b']) {
      assert.equal((await http(from + query)).status, 403)
      assert.deepEqual(await http(from + query, token), { status: 302, location: to + query, body: '' })
    }
    assert.equal((await http(from, token, 'POST')).status, 405)
  }
  assert.equal((await http('/play', await sign())).status, 403)
})

test('hosted HTTP serves only capture assets; no health, Vite, simulator or write paths', async t => {
  const { http } = await serve(t)
  const token = await sign()
  assert.deepEqual(await http('/pool', token), { status: 200, body: 'scene' })
  assert.deepEqual(await http('/assets/scene.js', token), { status: 200, body: 'draw()' })
  assert.deepEqual(await http('/pool', token, 'HEAD'), { status: 200, body: '' })
  assert.equal((await http('/pool', token, 'GET', 'other.example.test')).status, 403)
  for (const path of ['/healthz', '/pool/party', '/simulator', '/@vite/client', '/server.ts', '/.env']) {
    assert.equal((await http(path, token)).status, 404)
  }
  assert.equal((await http('/pool/party', token, 'POST')).status, 405)
})

test('hosted socket is same-origin capture only and closes on simulator input', async t => {
  const { ws } = await serve(t)
  const token = await sign()
  for (const path of ['/party?capture', '/pool/party', '/pool/party?control', '/pool/party?capture&control', '/']) {
    await assert.rejects(once(ws(token, path), 'open'), /403/)
  }
  await assert.rejects(once(ws(token, capturePath, 'https://other.example.test'), 'open'), /403/)
  const client = ws(token)
  const [data] = await once(client, 'message')
  const state = JSON.parse(data.toString())
  assert.equal(state.type, 'state')
  assert.deepEqual(state.guests, [])
  client.send('{"type":"fill"}')
  const [code] = await once(client, 'close')
  assert.equal(code, 1008)
  const [next] = await once(ws(token), 'message')
  assert.deepEqual(JSON.parse(next.toString()).guests, [])
})

test('capture connection expires with its Access assertion', { timeout: 5_000 }, async t => {
  const { ws } = await serve(t)
  const client = ws(await sign({ exp: Math.floor(Date.now() / 1000) + 2 }))
  await once(client, 'message')
  const [code] = await once(client, 'close')
  assert.equal(code, 1008)
})

test('only an exact opt-in enables the playtest', async t => {
  const token = await sign(alice)
  for (const flag of [undefined, 'false', '1', 'TRUE']) {
    const { http, ws } = await serve(t, flag)
    assert.equal((await http('/play', token)).location, '/pool/play')
    assert.equal((await http('/pool/play', token)).status, 404)
    await assert.rejects(once(ws(token, play), 'open'), /403/)
  }
})

test('play requires a signed individual on both protocols and an exact same-origin socket', async t => {
  const { http, ws } = await serve(t, 'true')
  for (const claims of [{}, { sub: alice.sub }, { email: alice.email }, { ...alice, sub: ' ' },
    { ...alice, email: [] }, { ...alice, aud: 'other' }, { ...alice, exp: 1 }]) {
    const token = await sign(claims)
    assert.equal((await http('/pool/play', token)).status, 403)
    await assert.rejects(once(ws(token, play), 'open'), /403/)
  }
  const token = await sign(alice)
  assert.deepEqual(await http('/pool/play', token), { status: 200, body: 'scene' })
  assert.equal((await http('/pool/play', token, 'GET', 'other.example.test')).status, 403)
  assert.equal((await http('/pool/play', token, 'POST')).status, 405)
  assert.equal((await http('/pool?capture', await sign())).status, 200)
  await assert.rejects(once(ws(token, play, 'https://other.example.test'), 'open'), /403/)
  for (const path of ['/party?play', '/party?capture', '/pool/party', '/pool/party?play&capture', '/pool/party?play&control']) {
    await assert.rejects(once(ws(token, path), 'open'), /403/)
  }
})

test('one immutable handle follows the verified subject across tabs and reconnects', { timeout: 5_000 }, async t => {
  const { ws } = await serve(t, 'true')
  const token = await sign(alice)
  const first = connect(ws(token, play))
  const tab = connect(ws(token, play))
  const other = connect(ws(await sign(bob), play))
  for (const user of [first, tab, other]) assert.equal((await user.state()).self, null)
  await first.reject({ ...join('Mint'), text: 'hello' })
  await first.reject(join('@bad handle'))
  await first.reject(gift(3))
  await first.reject({ type: 'comment', text: 'join' })
  other.send(join(' @Mint '))
  assert.equal((await other.state()).self, 'Mint')
  assert.equal((await first.state()).self, null)
  assert.equal((await tab.state()).self, null)
  assert.match(await first.reject(join('MINT')), /taken|use/i)
  tab.send(join('Kiwi'))
  assert.equal((await tab.state()).self, 'Kiwi')
  assert.equal((await first.state()).self, 'Kiwi')
  assert.equal((await other.state()).self, 'Mint')
  await first.reject(join('newName'))
  first.client.terminate()
  tab.client.terminate()
  const restored = connect(ws(await sign({ ...alice, email: bob.email }), play))
  const state = await restored.state()
  assert.equal(state.self, 'Kiwi')
  assert.deepEqual(state.guests.map(g => g.name), ['Mint', 'Kiwi'])
})

test('hosted commands reject controls, attribution, malformed text and arbitrary gifts', { timeout: 5_000 }, async t => {
  const { ws } = await serve(t, 'true')
  for (const [i, invalid] of [
    ['{', Buffer.from('{}'), null, { type: 'reset' }, { type: 'fill' }, { type: 'comment', text: 'hi', name: 'bob' },
      { type: 'comment', text: '  ' }, { type: 'comment', text: 'x'.repeat(101) }],
    [gift(2), gift(5), gift(101), { ...gift(25), coins: '25' }, { ...gift(25), streakId: 'not-a-uuid' },
      { ...gift(3), final: true }, { ...gift(3), name: 'other' }, { ...gift(50), sub: 'other' }],
  ].entries()) {
    const user = connect(ws(await sign(i ? bob : alice), play))
    await user.state()
    await user.reject({ ...join('guest'), extra: true })
    user.send(join(`guest${i}`))
    await user.state()
    for (const bad of invalid) assert.doesNotMatch(await user.reject(bad), /slow|limit/i)
  }
  const state = await connect(ws(await sign())).state()
  assert.deepEqual(state.guests.map(g => g.coins), [0, 0])
  assert.equal(state.feed.length, 2)
})

test('capture shares tester activity, completed streaks, rankings, FIFO and server expiry', { timeout: 8_000 }, async t => {
  const { ws } = await serve(t, 'true')
  const capture = connect(ws(await sign()))
  const first = connect(ws(await sign(alice), play))
  const other = connect(ws(await sign(bob), play))
  assert.deepEqual((await capture.state()).guests, [])
  await first.state()
  await other.state()
  async function act(user: typeof first, command: unknown) {
    user.send(command)
    const state = await capture.state()
    assert.ok(!('self' in state))
    const { self, ...shared } = await user.state()
    assert.deepEqual(shared, state)
    await (user === first ? other : first).state()
    return state
  }
  await act(first, join('Mint'))
  await act(other, join('Kiwi'))
  const comment = await act(other, { type: 'comment', text: 'hello' })
  assert.equal(comment.feed[0].name, 'Kiwi')
  const dj = gift(100)
  await act(first, dj)
  first.send({ ...dj, coins: 50 })
  const second = await act(other, dj)
  assert.equal(second.dj?.name, 'Mint')
  assert.deepEqual(second.queue, ['Kiwi'])
  assert.equal((await act(first, gift(25))).feed[0].action, 'vip')
  assert.equal((await act(other, gift(50))).feed[0].action, 'pop')
  const splash = await act(first, gift(3))
  assert.deepEqual(splash.hosts.map(g => g.coins), [150, 128])
  assert.equal(splash.guests[0].splashUntil, splash.now + 3_000)
  assert.equal((await capture.state()).guests[0].splashUntil, 0)
  assert.equal((await first.state()).guests[0].splashUntil, 0)
  capture.send({ type: 'reset' })
  assert.equal((await once(capture.client, 'close'))[0], 1008)
})

test('burst limits include bad input and follow a subject across tabs and reconnects', { timeout: 5_000 }, async t => {
  const { ws } = await serve(t, 'true')
  const token = await sign(alice)
  const first = connect(ws(token, play))
  const tab = connect(ws(token, play))
  await first.state()
  await tab.state()
  for (let i = 0; i < 10; i++) await first.reject({})
  assert.match(await tab.reject(join('Mint')), /slow|limit/i)
  first.client.terminate()
  tab.client.terminate()
  const restored = connect(ws(token, play))
  await restored.state()
  assert.match(await restored.reject(join('Mint')), /slow|limit/i)
  const other = connect(ws(await sign(bob), play))
  await other.state()
  other.send(join('Mint'))
  assert.equal((await other.state()).self, 'Mint')
})

test('play connection expires with its Access assertion', { timeout: 5_000 }, async t => {
  const { ws } = await serve(t, 'true')
  const client = ws(await sign({ ...alice, exp: Math.floor(Date.now() / 1000) + 2 }), play)
  await once(client, 'message')
  assert.equal((await once(client, 'close'))[0], 1008)
})
