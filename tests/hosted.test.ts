import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { on, once } from 'node:events'
import { request } from 'node:http'
import test, { type TestContext } from 'node:test'
import { exportJWK, generateKeyPair, SignJWT, type FetchImplementation } from 'jose'
import { WebSocket } from 'ws'
import pool from '../games/pool/server.ts'
import type { Party } from '../games/pool/shared.ts'
import { createHostedServer } from '../server/hosted.ts'
import type { GameDefinition, Message, Snapshot } from '../src/protocol.ts'
import starter from '../templates/starter/server.ts'
import type { MeterState } from '../templates/starter/shared.ts'
import iftar from '../games/iftar-sofrasi/server.ts'
import type { SeasonalState } from '../src/seasonal.ts'

const registry = new Map<string, GameDefinition>([['starter', starter], ['pool', pool]])

async function seasonalPrivateRooms(t: TestContext) {
  const { http, ws } = await serve(t, 'true', undefined, new Map([['iftar', iftar]]))
  const path = '/iftar/party?play&room=aaaaaaaaaaaaaaaa'
  assert.equal((await http('/iftar/play?room=aaaaaaaaaaaaaaaa')).status, 403)
  await assert.rejects(once(ws(await sign(), path), 'open'), /403/)
  const token = await sign(alice)
  await assert.rejects(once(ws(token, path + '&session=' + randomUUID()), 'open'), /403/)
  const a = connect<SeasonalState>(ws(token, path))
  const b = connect<SeasonalState>(ws(token, '/iftar/party?play&room=bbbbbbbbbbbbbbbb'))
  await a.state(); await b.state()
  for (const c of [a, b]) {
    c.send({ type: 'join', name: 'Ayşe', text: 'katıl' })
    assert.equal((await c.state()).self, 'Ayşe')
  }
  await a.reject({ type: 'action', name: 'Ömer', action: { kind: 'boost', item: 'stove' } })
  a.send({ type: 'action', action: { kind: 'boost', item: 'stove' } })
  assert.deepEqual((await a.state()).players[0].boosts, ['stove'])
  const capA = connect<SeasonalState>(ws(token, '/iftar/party?capture&room=aaaaaaaaaaaaaaaa'))
  const capB = connect<SeasonalState>(ws(token, '/iftar/party?capture&room=bbbbbbbbbbbbbbbb'))
  assert.deepEqual((await capA.state()).players[0].boosts, ['stove'])
  const other = await capB.state()
  assert.deepEqual(other.players[0].boosts, [])
  assert.equal(other.self, undefined)
  capA.send({ type: 'action', action: { kind: 'boost', item: 'stove' } })
  const [code] = await once(capA.client, 'close')
  assert.equal(code, 1008)
}

const env = {
  SUNDOWN_HOSTNAME: 'scene.example.test',
  SUNDOWN_ACCESS_TEAM_DOMAIN: 'fixture.cloudflareaccess.com',
  SUNDOWN_ACCESS_AUD: 'test-application',
}
const origin = `https://${env.SUNDOWN_HOSTNAME}`
const issuer = `https://${env.SUNDOWN_ACCESS_TEAM_DOMAIN}`
const assets = new Map([
  ['/index.html', Buffer.from('scene')],
  ['/home.html', Buffer.from('home')],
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
}, games?: ReadonlyMap<string, GameDefinition>, hostEmails?: string) {
  const server = createHostedServer({ ...env, SUNDOWN_PLAYTEST: playtest, GAME_HOST_EMAILS: hostEmails }, assets, fetchKeys, games)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const port = address.port
  function headers(token?: string, host = env.SUNDOWN_HOSTNAME) {
    return token ? { Host: host, 'Cf-Access-Jwt-Assertion': token } : { Host: host }
  }
  function http(path: string, token?: string, method = 'GET', host = env.SUNDOWN_HOSTNAME, from?: string) {
    return new Promise<{ status?: number; body: string; location?: string }>((resolve, reject) => {
      const req = request({ hostname: '127.0.0.1', port, path, method,
        headers: { ...headers(token, host), ...(from && { Origin: from }) } }, res => {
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

  test('host page, data and actions are hidden when disabled or claims are missing, forged or non-host', async t => {
    const token = await sign(alice)
    const disabled = await serve(t, 'true')
    const allowed = await serve(t, 'true', undefined, undefined, alice.email)
    const forged = await generateKeyPair('RS256')
    for (const path of ['/host', '/host/data', '/host/remove?target=unknown']) {
      const method = path.includes('remove') ? 'POST' : 'GET'
      assert.equal((await disabled.http(path, token, method, undefined, origin)).status, 404)
      for (const claim of [undefined, 'malformed', await sign(), await sign(bob), await sign(alice, forged.privateKey)]) {
        assert.equal((await allowed.http(path, claim, method, undefined, origin)).status, 404)
      }
      assert.equal((await allowed.http(path, token, method, undefined, 'https://other.example.test')).status, 403)
    }
    assert.equal((await allowed.http('/host', token)).status, 200)
    assert.deepEqual(JSON.parse((await allowed.http('/host/data', token)).body), { people: [] })
    assert.equal((await allowed.http('/host/remove?target=unknown', token, 'POST')).status, 403)
    assert.equal((await allowed.http('/host/remove?target=unknown', token, 'POST', undefined, origin)).status, 204)
  })

  test('host feature is off by default and server marks pre-join pages only when enabled', async t => {
    const off = await serve(t, 'true')
    const on = await serve(t, 'true', undefined, undefined, alice.email)
    const token = await sign(bob)
    for (const path of ['/pool/play', '/bayram-ziyareti/play', '/iftar-sofrasi/play', '/sila-yolu/play']) {
      assert.doesNotMatch((await off.http(path, token)).body, /game-host-enabled/)
      assert.match((await on.http(path, token)).body, /name="game-host-enabled" content="true"/)
    }
    assert.doesNotMatch((await on.http('/host', await sign(alice))).body, /@example\.test|fixture-subject/)
  })

  test('host removes all Pool tabs, releases name/seat, prevents self-removal and permits explicit later rejoin', { timeout: 5000 }, async t => {
    const { http, ws } = await serve(t, 'true', undefined, undefined, alice.email)
    const host = await sign(alice), token = await sign(bob)
    const hostPlayer = connect(ws(host, play))
    await hostPlayer.state()
    hostPlayer.send(join('Host'))
    await hostPlayer.state()
    const capture = connect(ws(token))
    assert.equal((await capture.state()).self, undefined)
    const a = connect(ws(token, play))
    await a.state()
    a.send(join('Fikret'))
    await a.state()
    const tab = connect(ws(token, play))
    assert.equal((await tab.state()).self, 'Fikret')
    let captureClosed = 0
    capture.client.once('close', code => { captureClosed = code })
    const people = JSON.parse((await http('/host/data', host)).body).people
    const target = people.find((p: { email: string }) => p.email === bob.email)
    const self = people.find((p: { email: string }) => p.email === alice.email)
    assert.equal(target.handle, 'Fikret')
    assert.equal(target.game, 'pool')
    assert.equal(target.status, 'playing')
    assert.equal(self.removable, false)
    assert.equal((await http(`/host/remove?target=${self.target}`, host, 'POST', undefined, origin)).status, 403)
    const closed = [once(a.client, 'close'), once(tab.client, 'close')]
    assert.equal((await http(`/host/remove?target=${target.target}`, host, 'POST', undefined, origin)).status, 204)
    for (const [code] of await Promise.all(closed)) assert.equal(code, 4001)
    await new Promise(resolve => setTimeout(resolve, 50))
    assert.equal(captureClosed, 4001, 'removal must disconnect the same identity’s read-only tabs too')
    assert.equal((await http(`/host/remove?target=${target.target}`, host, 'POST', undefined, origin)).status, 204)
    const counts = JSON.parse((await http('/availability', host)).body)
    assert.equal(counts.games.find((g: { slug: string }) => g.slug === 'pool').taken, 1)
    assert.doesNotMatch(JSON.stringify(counts), /@|email/)
    const later = connect(ws(token, play))
    const before = await later.state()
    assert.equal(before.self, null)
    later.send(join('Fikret'))
    assert.equal((await later.state()).self, 'Fikret')
  })
function connect<S extends Snapshot = Party>(client: WebSocket) {
  const frames = on(client, 'message', { close: ['close'] })
  async function read(): Promise<Message<S>> {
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
  return { client, send: (command: unknown) => client.send(JSON.stringify(command)), read, state, reject }
}

test('seasonal private rooms retain Access gates, sender authority, capture denial and room isolation', { timeout: 5000 }, seasonalPrivateRooms)

test('protected shared matchmaking splits a running room without granting another identity its alias', { timeout: 5000 }, async t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const { ws } = await serve(t, 'true', undefined, new Map([['iftar', iftar]]))
  const tokenA = await sign(alice), tokenB = await sign(bob)
  const path = '/iftar/party?play'
  const a = connect<SeasonalState>(ws(tokenA, path))
  await a.state()
  a.send({ type: 'join', name: 'Ayşe', text: 'katıl' })
  const first = await a.state()
  assert.ok(first.type === 'state' && first.room)
  now += 10_001
  const b = connect<SeasonalState>(ws(tokenB, path))
  const before = await b.state()
  assert.equal(before.self, null)
  b.send({ type: 'join', name: 'Ömer', text: 'katıl' })
  const next = await b.state()
  assert.ok(next.type === 'state' && next.room !== first.room && next.phase === 'waiting')
  assert.ok(next.starts - now <= 15_000)
  const otherTab = connect<SeasonalState>(ws(tokenA, path))
  const restored = await otherTab.state()
  assert.ok(restored.type === 'state' && restored.room === first.room && restored.self === 'Ayşe')
  otherTab.send({ type: 'join', name: 'Cem', text: 'katıl' })
  let refusal = await otherTab.read()
  while (refusal.type === 'state') refusal = await otherTab.read()
  assert.equal(refusal.message, 'Bu odaya zaten katıldınız.')
})

test('hosted startup requires a single hostname, Cloudflare team domain, AUD and built index', () => {
  for (const name of Object.keys(env)) {
    assert.throws(() => createHostedServer({ ...env, [name]: ' ' }, assets))
  }
  assert.throws(() => createHostedServer({ ...env, SUNDOWN_HOSTNAME: '*.example.test' }, assets))
  assert.throws(() => createHostedServer({ ...env, SUNDOWN_ACCESS_TEAM_DOMAIN: 'other.example.test' }, assets))
  assert.throws(() => createHostedServer(env, new Map()))
})

test('availability shares Access host, signature and expiry gates and exposes only quota counts', async t => {
  const { http } = await serve(t, 'true', undefined, new Map<string, GameDefinition>([['iftar-sofrasi', iftar], ['pool', pool]]))
  for (const token of [undefined, 'malformed', await sign({ exp: 1 })]) {
    assert.equal((await http('/availability', token)).status, 403)
  }
  const token = await sign()
  assert.equal((await http('/availability', token, 'GET', 'wrong.example.test')).status, 403)
  const response = await http('/availability', token)
  assert.equal(response.status, 200)
  assert.deepEqual(JSON.parse(response.body), { games: [
    { slug: 'iftar-sofrasi', quota: 60, taken: 0 }, { slug: 'pool', quota: 80, taken: 0 },
  ] })
  assert.equal((await http('/availability', token, 'POST')).status, 405)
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

test('home stays protected and legacy play redirects with the entire query string', async t => {
  const { http } = await serve(t, 'true')
  const token = await sign(alice)
  for (const query of ['', '?capture&tag=sun%20set&tag=a?b']) {
    assert.equal((await http('/' + query)).status, 403)
    assert.deepEqual(await http('/' + query, token), { status: 200, body: 'home' })
    assert.equal((await http('/' + query, token, 'HEAD')).body, '')
  }
  assert.equal((await http('/', token, 'POST')).status, 405)
  assert.equal((await http('/home.html', token)).status, 404)
  for (const [from, to] of [['/play', '/pool/play']]) {
    for (const query of ['', '?capture&tag=sun%20set&tag=a?b']) {
      assert.equal((await http(from + query)).status, 403)
      assert.deepEqual(await http(from + query, token), { status: 302, location: to + query, body: '' })
    }
    assert.equal((await http(from, token, 'POST')).status, 405)
  }
  assert.equal((await http('/play', await sign())).status, 403)
})

test('hosted routes and redirects follow the injected registry after Access verification', async t => {
  const { http, ws } = await serve(t, 'true', undefined, registry)
  const token = await sign(alice)
  const query = '?tag=a%20b&tag=c?d'
  assert.deepEqual(await http('/' + query, token), { status: 200, body: 'home' })
  for (const suffix of ['', '/play']) {
    if (suffix) assert.equal((await http(suffix + query, token)).location, '/starter' + suffix + query)
    for (const slug of registry.keys()) assert.equal((await http(`/${slug}${suffix}`, token)).status, 200)
    assert.equal((await http('/missing' + suffix)).status, 403)
    assert.equal((await http('/missing' + suffix, token)).status, 404)
  }
  for (const path of ['/index.html', '/starter/', '/starter/studio', '/starter/play/other', '/pool/../starter']) {
    assert.equal((await http(path, token)).status, 404)
  }
  assert.equal((await http('/starter/play', await sign())).status, 403)
  for (const mode of ['capture', 'play']) {
    const path = `/missing/party?${mode}`
    await assert.rejects(once(ws(undefined, path), 'open'), /403/)
    await assert.rejects(once(ws(token, path), 'open'), /404/)
    await assert.rejects(once(ws(token, `/starter/party?${mode}&x`), 'open'), /403/)
  }
})

test('two hosted games isolate subjects, handles, commands, streaks, feeds and expiry broadcasts',
  { timeout: 8_000 }, async t => {
    const { ws } = await serve(t, 'true', undefined, registry)
    const token = await sign(alice)
    const poolPlayer = connect(ws(token, play))
    const poolView = connect(ws(await sign()))
    const meterPlayer = connect<MeterState>(ws(token, '/starter/party?play'))
    const meterView = connect<MeterState>(ws(await sign(), '/starter/party?capture'))
    for (const viewer of [poolPlayer, poolView, meterPlayer, meterView]) {
      assert.equal((await viewer.state()).count, 0)
    }
    poolPlayer.send(join('Mint'))
    assert.equal((await poolPlayer.state()).self, 'Mint')
    assert.equal((await poolView.state()).feed.length, 1)
    await meterPlayer.reject(join('Mint'))
    meterPlayer.send({ ...join('Mint'), text: ' LIGHT ' })
    assert.equal((await meterPlayer.state()).self, 'Mint')
    assert.equal((await meterView.state()).feed.length, 1)
    await meterPlayer.reject(gift(25))
    await poolPlayer.reject(gift(12))
    const streak = gift(3)
    poolPlayer.send(streak)
    const splash = await poolView.state()
    assert.equal(splash.guests[0].coins, 3)
    assert.equal((await poolPlayer.state()).feed.length, 2)
    meterPlayer.send(streak)
    assert.equal((await meterPlayer.state()).scores.Mint, 1)
    assert.equal((await meterView.state()).total, 1)
    meterPlayer.send(gift(12))
    const lit = await meterView.state()
    assert.ok(!('self' in lit))
    assert.equal(lit.total, 6)
    assert.equal(lit.litUntil, lit.now + 1_000)
    assert.equal((await meterPlayer.state()).feed.length, 3)
    const dark = await meterView.state()
    assert.equal(dark.litUntil, 0)
    assert.deepEqual(dark.feed, lit.feed)
    assert.equal((await meterPlayer.state()).litUntil, 0)
    const dry = await poolView.state()
    assert.equal(dry.guests[0].splashUntil, 0)
    assert.deepEqual(dry.feed, splash.feed)
    assert.equal((await poolPlayer.state()).guests[0].splashUntil, 0)
    meterPlayer.send({ type: 'comment', text: 'still here' })
    assert.equal((await meterView.state()).feed[0].text, 'still here')
    assert.equal((await meterPlayer.state()).total, 6)
  })

test('a subject can use a different handle and burst allowance in each game', { timeout: 5_000 }, async t => {
  const { ws } = await serve(t, 'true', undefined, registry)
  const token = await sign(alice)
  const first = connect(ws(token, play))
  const second = connect<MeterState>(ws(token, '/starter/party?play'))
  await first.state()
  await second.state()
  first.send(join('Mint'))
  assert.equal((await first.state()).self, 'Mint')
  for (let i = 0; i < 9; i++) await first.reject({})
  assert.match(await first.reject(gift(3)), /slow|limit/i)
  second.send({ ...join('Lime'), text: 'light' })
  assert.equal((await second.state()).self, 'Lime')
  assert.equal((await connect(ws(token, play)).state()).self, 'Mint')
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

test('host data reports seasonal watching, break and disconnected without losing a private-room holder', { timeout: 5000 }, async t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const { http, ws } = await serve(t, 'true', undefined, new Map([['iftar-sofrasi', iftar]]), alice.email)
  const host = await sign(alice), token = await sign(bob)
  const path = '/iftar-sofrasi/party?play&room=aaaaaaaaaaaaaaaa'
  const a = connect<SeasonalState>(ws(token, path))
  await a.state()
  a.send({ type: 'join', name: 'Fikret', text: 'katıl' })
  await a.state()
  now += 10_001
  const watcher = connect<SeasonalState>(ws(host, path))
  assert.equal((await watcher.state()).phase, 'playing')
  watcher.send({ type: 'join', name: 'Çağrı', text: 'katıl' })
  await watcher.state()
  async function people() {
    const response = await http('/host/data', host)
    assert.equal(response.status, 200)
    return JSON.parse(response.body).people as { target: string; handle: string; email: string; status: string }[]
  }
  assert.equal((await people()).find(p => p.email === alice.email)?.status, 'watching')
  watcher.send({ type: 'action', action: { kind: 'pause' } })
  await watcher.state()
  assert.equal((await people()).find(p => p.email === alice.email)?.status, 'break')
  a.client.close()
  await once(a.client, 'close')
  assert.equal((await people()).find(p => p.email === bob.email)?.status, 'disconnected')
  const unjoinedTab = connect<SeasonalState>(ws(token, '/iftar-sofrasi/party?play&room=bbbbbbbbbbbbbbbb'))
  await unjoinedTab.state()
  const holder = (await people()).find(p => p.email === bob.email)
  assert.equal(holder?.handle, 'Fikret')
  const closed = once(unjoinedTab.client, 'close')
  assert.equal((await http(`/host/remove?target=${holder!.target}`, host, 'POST', undefined, origin)).status, 204)
  assert.equal((await closed)[0], 4001)
  assert.equal((await people()).find(p => p.email === bob.email), undefined)
  assert.equal((await people()).find(p => p.email === alice.email)?.status, 'break')
})

test('host data uses the latest verified sign-in email on a restored identity', async t => {
  const { http, ws } = await serve(t, 'true', undefined, undefined, alice.email)
  const a = connect(ws(await sign(bob), play))
  await a.state()
  a.send(join('Fikret'))
  await a.state()
  a.client.close()
  await once(a.client, 'close')
  const changed = { ...bob, email: 'updated@example.test' }
  const restored = connect(ws(await sign(changed), play))
  assert.equal((await restored.state()).self, 'Fikret')
  const response = await http('/host/data', await sign(alice))
  assert.equal(response.status, 200)
  assert.equal(JSON.parse(response.body).people[0].email, changed.email)
})
