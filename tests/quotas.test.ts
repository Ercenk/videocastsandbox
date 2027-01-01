import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer, request } from 'node:http'
import test, { type TestContext } from 'node:test'
import * as registry from '../games/registry.ts'
import { games } from '../server/games.ts'
import { RoomDirectory } from '../server/sessions.ts'
import { Playtest } from '../server/play.ts'
import { attachParty } from '../server/transport.ts'
import pool from '../games/pool/server.ts'

const join = (name: string, text = 'katıl') => JSON.stringify({ type: 'join', name, text })
function setup(t: TestContext) {
  let now = 1
  t.mock.method(Date, 'now', () => now)
  const directory = new RoomDirectory(games)
  t.after(() => directory.stop())
  const connect = (slug: string, id: string | null, scope = '') =>
    directory.connect(slug, scope, id, () => {}, now)
  const taken = (slug: string) => {
    assert.equal(typeof directory.availability, 'function', 'directory exposes availability')
    return directory.availability(now).games.find(game => game.slug === slug)!.taken
  }
  return { directory, connect, taken, advance: (at: number) => { now = at }, now: () => now }
}

test('confirmed quotas validate against room capacity and derive a finite directory bound', t => {
  assert.deepEqual(registry.playerQuotas, {
    pool: 80, 'bayram-ziyareti': 60, 'sila-yolu': 60, 'iftar-sofrasi': 60,
  })
  assert.equal(registry.slugs[0], 'pool')
  const { directory } = setup(t)
  assert.equal(directory.roomLimit, 183)
  assert.throws(() => registry.validatePlayerQuota(11, 12), /quota/i)
  for (const value of [0, -1, 12.5, Infinity, NaN]) {
    assert.throws(() => registry.validatePlayerQuota(value, 12), /quota/i)
  }
  for (const capacity of [0, .5, Infinity, NaN]) {
    assert.throws(() => registry.validatePlayerQuota(60, capacity), /quota/i)
  }
  assert.equal(registry.validatePlayerQuota(60, 12), 60)
})

test('last-place competing joins admit exactly one and a full-game holder reconnects', async t => {
  const { connect, taken } = setup(t)
  for (let i = 0; i < 59; i++) connect('iftar-sofrasi', `p${i}`).receive(join(`Kişi ${i}`), 1)
  const a = connect('iftar-sofrasi', 'last-a'), b = connect('iftar-sofrasi', 'last-b')
  const results = await Promise.allSettled([
    Promise.resolve().then(() => a.receive(join('Son A'), 1)),
    Promise.resolve().then(() => b.receive(join('Son B'), 1)),
  ])
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
  assert.match((results.find(result => result.status === 'rejected') as PromiseRejectedResult).reason.message, /dolu.*yeniden/i)
  assert.equal((results.find(result => result.status === 'rejected') as PromiseRejectedResult).reason.code, 'quota-full')
  assert.throws(() => b.receive(join('aptal'), 2), error => {
    assert.equal((error as { code?: string }).code, undefined)
    return true
  })
  assert.equal(taken('iftar-sofrasi'), 60)
  const tab = connect('iftar-sofrasi', 'p0')
  assert.equal(tab.current.party.self('p0'), 'Kişi 0')
  assert.equal(taken('iftar-sofrasi'), 60)
})

test('a dense simultaneous socket lobby admits all quota holders without exhausting pending bindings', t => {
  const { connect, taken } = setup(t)
  const people = Array.from({ length: 60 }, (_, i) => connect('iftar-sofrasi', `dense-${i}`))
  for (const [i, person] of people.entries()) person.receive(join(`Kişi ${i}`), 1)
  assert.equal(taken('iftar-sofrasi'), 60)
  assert.equal(new Set(people.map(person => person.current)).size, 5)
})

test('duplicate tabs and scoped identities count once; expiry is exactly thirty seconds', t => {
  const { connect, taken, advance } = setup(t)
  const a = connect('iftar-sofrasi', 'a', 'aaaaaaaaaaaaaaaa')
  a.receive(join('Ayşe'), 1)
  const tab = connect('iftar-sofrasi', 'a', 'aaaaaaaaaaaaaaaa')
  assert.equal(tab.current.party.self('a'), 'Ayşe')
  const other = connect('iftar-sofrasi', 'a', 'bbbbbbbbbbbbbbbb')
  other.receive(join('Ayşe'), 1)
  connect('sila-yolu', 'a').receive(join('Ayşe'), 1)
  assert.equal(taken('iftar-sofrasi'), 1)
  assert.equal(taken('sila-yolu'), 1)
  a.close(2); tab.close(3); other.close(3)
  advance(30_002)
  assert.equal(taken('iftar-sofrasi'), 1)
  advance(30_003)
  assert.equal(taken('iftar-sofrasi'), 0)
})

test('playing, watching, break, bots and capture retain the right real-human count', t => {
  const { connect, taken, advance } = setup(t)
  const a = connect('iftar-sofrasi', 'a', 'aaaaaaaaaaaaaaaa')
  a.receive(join('Ayşe'), 1)
  advance(10_001)
  a.current.party.room.expire(10_001)
  assert.ok(a.current.party.room.snapshot(10_001).count > 1, 'practice bots are present')
  const late = connect('iftar-sofrasi', 'late', 'aaaaaaaaaaaaaaaa')
  late.receive(join('Ömer'), 10_001)
  connect('iftar-sofrasi', null, 'aaaaaaaaaaaaaaaa')
  assert.equal(taken('iftar-sofrasi'), 2)
  advance(190_001)
  a.current.party.room.expire(190_001)
  a.receive('{"type":"action","action":{"kind":"pause"}}', 190_001)
  assert.equal(taken('iftar-sofrasi'), 2)
})

test('all seasonal quotas fit simultaneously in staggered near-empty public and private rooms', t => {
  const { connect, taken, advance, now, directory } = setup(t)
  for (const slug of ['bayram-ziyareti', 'iftar-sofrasi', 'sila-yolu']) {
    connect(slug, null)
    for (let i = 0; i < 60; i++) {
      const scope = i % 2 ? i.toString(16).padStart(16, '0') : ''
      const person = connect(slug, `${slug}-${i}`, scope)
      person.receive(join(`Kişi ${i}`), now())
      advance(now() + 10_001)
      person.current.party.room.expire(now())
    }
    assert.equal(taken(slug), 60)
    assert.throws(() => connect(slug, 'overflow').receive(join('Fazla'), now()), /dolu/i)
  }
  assert.equal(directory.size, 183)
  const party = new Playtest(pool)
  for (let i = 0; i < 80; i++) {
    const id = `pool-${i}`
    directory.receive('pool', party, id, party.command(id, join(`guest_${i}`, 'join'), now()), now())
  }
  assert.equal(taken('pool'), 80)
  assert.equal(directory.availability(now()).games.reduce((sum, game) => sum + game.taken, 0), 260)
})

for (const privateRooms of [false, true]) {
  test(`all quotas survive staggered single-human ${privateRooms ? 'private' : 'public'} rooms without starving another game`, t => {
    const { connect, taken, advance, now, directory } = setup(t)
    for (const slug of ['bayram-ziyareti', 'iftar-sofrasi', 'sila-yolu']) {
      for (let i = 0; i < 60; i++) {
        const scope = privateRooms ? i.toString(16).padStart(16, '0') : ''
        const person = connect(slug, `${slug}-${i}`, scope)
        person.receive(join(`Kişi ${i}`), now())
        advance(now() + 10_001)
        person.current.party.room.expire(now())
      }
      assert.equal(taken(slug), 60)
    }
    assert.equal(directory.size, 180)
  })
}

test('a full-game rematch move preserves the held slot and all connected tabs', t => {
  const { connect, taken, advance } = setup(t)
  const a = connect('iftar-sofrasi', 'a'), b = connect('iftar-sofrasi', 'b')
  a.receive(join('Ayşe'), 1); b.receive(join('Ömer'), 1)
  for (let i = 0; i < 58; i++) {
    connect('iftar-sofrasi', `p${i}`, i.toString(16).padStart(16, '0')).receive(join(`Kişi ${i}`), 1)
  }
  advance(10_001)
  a.current.party.room.expire(10_001)
  for (const person of [a, b]) {
    person.receive('{"type":"action","action":{"kind":"cook","dish":0,"stove":0}}', 10_001)
  }
  advance(190_001)
  a.current.party.room.expire(190_001)
  b.receive('{"type":"action","action":{"kind":"pause"}}', 190_001)
  a.receive('{"type":"action","action":{"kind":"again"}}', 190_001)
  advance(205_001)
  a.current.party.room.expire(205_001)
  const tab = connect('iftar-sofrasi', 'b')
  const old = b.current
  assert.equal(taken('iftar-sofrasi'), 60)
  b.receive('{"type":"action","action":{"kind":"again"}}', 205_001)
  assert.notEqual(b.current, old)
  assert.equal(tab.current, b.current)
  assert.equal(b.current.party.self('b'), 'Ömer')
  assert.equal(taken('iftar-sofrasi'), 60)
})

test('unjoined private room pressure is isolated to its own finite game budget', t => {
  const { connect, taken, directory } = setup(t)
  for (let i = 0; i < 61; i++) connect('bayram-ziyareti', `pending-${i}`, i.toString(16).padStart(16, '0'))
  assert.throws(() => connect('bayram-ziyareti', 'overflow', 'ffffffffffffffff'), /oda.*dolu/i)
  for (const slug of ['iftar-sofrasi', 'sila-yolu']) {
    for (let i = 0; i < 60; i++) connect(slug, `p${i}`).receive(join(`Kişi ${i}`), 1)
    assert.equal(taken(slug), 60)
  }
  assert.ok(directory.size <= 183)
})

test('capture-only private requests cannot consume human room capacity', t => {
  const { connect, directory } = setup(t)
  for (let i = 0; i < 200; i++) {
    assert.throws(() => connect('iftar-sofrasi', null, i.toString(16).padStart(16, '0')), /oda/i)
  }
  assert.equal(directory.size, 0)
  const cap = connect('iftar-sofrasi', null)
  assert.equal(directory.size, 1)
  assert.equal(connect('iftar-sofrasi', null).current, cap.current)
  connect('iftar-sofrasi', 'a').receive(join('Ayşe'), 1)
  assert.equal(directory.size, 1)
})

test('Pool reservations survive disconnect and cannot be reused until restart', t => {
  const { directory, taken, advance } = setup(t)
  const party = new Playtest(pool)
  for (let i = 0; i < 80; i++) {
    const id = `p${i}`
    party.attach(id, 1)
    directory.receive('pool', party, id, party.command(id, join(`guest_${i}`, 'join'), 1), 1)
    party.detach(id, 2)
  }
  advance(90_000)
  assert.equal(taken('pool'), 80)
  assert.equal(party.self('p0'), 'guest_0')
  assert.throws(() => directory.receive('pool', party, 'new',
    party.command('new', join('new_guest', 'join'), 90_000), 90_000), /dolu/i)
})

test('local availability is same-origin, no-store, flat and counts real Pool play', async t => {
  const server = createServer()
  attachParty(server)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const host = `127.0.0.1:${address.port}`
  const port = address.port
  function get(origin?: string) {
    return new Promise<{ status: number; body: string; cache?: string }>(resolve => {
      request({ host: '127.0.0.1', port, path: '/availability',
        headers: { Host: host, ...(origin ? { Origin: origin } : {}) } }, res => {
        let body = ''
        res.on('data', data => { body += data })
        res.on('end', () => resolve({ status: res.statusCode!, body, cache: res.headers['cache-control'] }))
      }).end()
    })

  }
  assert.equal((await get('https://other.example')).status, 403)
  const result = await get(`http://${host}`)
  assert.equal(result.status, 200)
  assert.equal(result.cache, 'private, no-store')
  const data = JSON.parse(result.body)
  assert.deepEqual(Object.keys(data), ['games'])
  for (const game of data.games) assert.deepEqual(Object.keys(game), ['slug', 'quota', 'taken'])
  const { WebSocket } = await import('ws')
  const socket = new WebSocket(`ws://${host}/pool/party?play&session=${randomUUID()}`, { origin: `http://${host}` })
  t.after(() => socket.terminate())
  await once(socket, 'message')
  socket.send(join('local_guest', 'join'))
  await once(socket, 'message')
  assert.equal(JSON.parse((await get()).body).games.find((game: { slug: string }) => game.slug === 'pool').taken, 1)
})

test('quota rejection alone carries quota-full over the existing socket error protocol', async t => {
  const iftar = games.get('iftar-sofrasi')!
  const server = createServer()
  attachParty(server, new Map([['tiny', { ...iftar, meta: { ...iftar.meta, capacity: 1 } }]]))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const host = `127.0.0.1:${address.port}`
  const { WebSocket } = await import('ws')
  const first = new WebSocket(`ws://${host}/tiny/party?play&session=${randomUUID()}`, { origin: `http://${host}` })
  t.after(() => first.terminate())
  await once(first, 'message')
  first.send(join('Ayşe'))
  await once(first, 'message')
  const second = new WebSocket(`ws://${host}/tiny/party?play&session=${randomUUID()}`, { origin: `http://${host}` })
  t.after(() => second.terminate())
  await once(second, 'message')
  second.send(join('Ömer'))
  const [packet] = await once(second, 'message')
  assert.equal(JSON.parse(packet.toString()).code, 'quota-full')
  second.send(join('aptal'))
  const [invalid] = await once(second, 'message')
  assert.deepEqual(Object.keys(JSON.parse(invalid.toString())), ['type', 'message'])
})
