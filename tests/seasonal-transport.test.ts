import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { on, once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { WebSocket } from 'ws'
import iftar from '../games/iftar-sofrasi/server.ts'
import type { Message } from '../src/protocol.ts'
import type { SeasonalState } from '../src/seasonal.ts'
import { Playtest } from '../server/play.ts'
import { attachParty } from '../server/transport.ts'

test('direct play restores connected tabs, expires disconnected seats at thirty seconds', () => {
  const play = new Playtest(iftar)
  play.attach('a', 1)
  play.receive('a', JSON.stringify({ type: 'join', name: 'Ayşe', text: 'katıl' }), 1)
  play.attach('a', 2)
  play.detach('a', 3)
  play.room.expire(40_000)
  assert.equal(play.self('a'), 'Ayşe')
  play.detach('a', 40_001)
  play.room.expire(70_000)
  assert.equal(play.self('a'), 'Ayşe')
  play.attach('a', 70_000)
  play.room.expire(70_002)
  assert.equal(play.self('a'), 'Ayşe')
  play.detach('a', 80_000)
  play.room.expire(110_000)
  assert.equal(play.self('a'), null)
})

test('expired bindings never inherit a reused name and abandoned rooms accept a fresh lobby', () => {
  const play = new Playtest(iftar)
  const join = JSON.stringify({ type: 'join', name: 'Ayşe', text: 'katıl' })
  play.attach('old', 1)
  play.receive('old', join, 1)
  play.detach('old', 2)
  play.room.expire(40_000)
  play.receive('new', join, 40_001)
  assert.equal(play.self('old'), null)
  assert.equal(play.self('new'), 'Ayşe')
  assert.throws(() => play.receive('old', '{"type":"action","action":{"kind":"boost","item":"stove"}}', 40_002), /katıl/i)
  assert.deepEqual(play.room.snapshot(40_002).players[0].boosts, [])
})

test('rematches preserve the original disconnection deadline', () => {
  const play = new Playtest(iftar)
  for (const [id, name] of [['a', 'Ayşe'], ['b', 'Ömer']]) {
    play.attach(id, 1)
    play.receive(id, JSON.stringify({ type: 'join', name, text: 'katıl' }), 1)
  }
  play.room.expire(185_000)
  play.detach('a', 185_000)
  play.room.expire(190_001)
  play.receive('b', '{"type":"action","action":{"kind":"again"}}', 191_000)
  play.room.expire(215_000)
  assert.equal(play.self('a'), null)
})

test('expired participant bindings do not exhaust the admission map over successive lobbies', () => {
  const play = new Playtest(iftar)
  for (let n = 0; n < 30; n++) {
    const now = n * 40_000 + 1
    const id = `id-${n}`
    play.attach(id, now)
    play.receive(id, JSON.stringify({ type: 'join', name: 'Ayşe', text: 'katıl' }), now)
    play.detach(id, now + 1)
    play.room.expire(now + 30_001)
  }
})

test('direct socket rooms isolate names and actions and captures cannot write', { timeout: 5000 }, async t => {
  const server = createServer()
  attachParty(server, new Map([['iftar', iftar]]))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const addr = server.address()
  assert.ok(addr && typeof addr !== 'string')
  const host = `127.0.0.1:${addr.port}`
  const connect = (query: string) => {
    const socket = new WebSocket(`ws://${host}/iftar/party?${query}`, { origin: `http://${host}` })
    t.after(() => socket.terminate())
    const messages = on(socket, 'message')
    return { socket, read: async (): Promise<Message<SeasonalState>> => JSON.parse((await messages.next()).value![0].toString()) }
  }
  t.after(() => server.close())
  const a = connect(`play&room=aaaaaaaaaaaaaaaa&session=${randomUUID()}`)
  const b = connect(`play&room=bbbbbbbbbbbbbbbb&session=${randomUUID()}`)
  await a.read(); await b.read()
  for (const c of [a, b]) {
    c.socket.send(JSON.stringify({ type: 'join', name: 'Ayşe', text: 'katıl' }))
    const state = await c.read()
    assert.equal(state.type, 'state')
    if (state.type === 'state') assert.equal(state.count, 1)
  }
  const capture = connect('capture&room=aaaaaaaaaaaaaaaa')
  const snapshot = await capture.read()
  assert.equal(snapshot.type, 'state')
  if (snapshot.type === 'state') assert.equal(snapshot.self, undefined)
  await a.read() // capture connection republishes the current state
  capture.socket.send('{"type":"action","action":{"kind":"boost","item":"stove"}}')
  assert.equal((await capture.read()).type, 'error')
  a.socket.send('{"type":"action","name":"Other","action":{"kind":"boost","item":"stove"}}')
  assert.equal((await a.read()).type, 'error')
  a.socket.send('{"type":"action","action":{"kind":"boost","item":"stove"}}')
  const boosted = await a.read()
  assert.equal(boosted.type, 'state')
  if (boosted.type === 'state') assert.deepEqual(boosted.players[0].boosts, ['stove'])
  const otherCapture = connect('capture&room=bbbbbbbbbbbbbbbb')
  const other = await otherCapture.read()
  assert.equal(other.type, 'state')
  if (other.type === 'state') assert.deepEqual(other.players[0].boosts, [])
})

test('idle scoped rooms are reclaimed after reconnect grace instead of exhausting the registry forever', { timeout: 10_000 }, async t => {
  const server = createServer()
  attachParty(server, new Map([['iftar', iftar]]))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const addr = server.address()
  assert.ok(addr && typeof addr !== 'string')
  const host = `127.0.0.1:${addr.port}`
  t.after(() => server.close())
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  for (let n = 0; n < 96; n++) {
    const key = n.toString(16).padStart(16, '0')
    const socket = new WebSocket(`ws://${host}/iftar/party?play&session=${randomUUID()}&room=${key}`, { origin: `http://${host}` })
    await once(socket, 'message')
    const closed = once(socket, 'close')
    socket.close()
    await closed
    now += 30_001
  }
  const fresh = new WebSocket(`ws://${host}/iftar/party?play&session=${randomUUID()}&room=ffffffffffffffff`, { origin: `http://${host}` })
  t.after(() => fresh.terminate())
  const [message] = await once(fresh, 'message')
  assert.equal(JSON.parse(message.toString()).type, 'state')
})

test('live shared sockets match waiting humans, split late arrivals and reconnect to their original room', { timeout: 5000 }, async t => {
  const base = Date.now()
  let now = base
  t.mock.method(Date, 'now', () => now)
  const server = createServer()
  attachParty(server, new Map([['iftar', iftar]]))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const addr = server.address()
  assert.ok(addr && typeof addr !== 'string')
  const host = `127.0.0.1:${addr.port}`
  t.after(() => server.close())
  const connect = (id = randomUUID()) => {
    const socket = new WebSocket(`ws://${host}/iftar/party?play&session=${id}`, { origin: `http://${host}` })
    t.after(() => socket.terminate())
    const frames = on(socket, 'message')
    return {
      socket, id,
      read: async (name?: string): Promise<Message<SeasonalState>> => {
        for (;;) {
          const message: Message<SeasonalState> = JSON.parse((await frames.next()).value![0].toString())
          if (message.type === 'error' || !name || message.self === name) return message
        }
      },
    }
  }
  const a = connect()
  await a.read()
  a.socket.send(JSON.stringify({ type: 'join', name: 'Ayşe', text: 'katıl' }))
  const joined = await a.read('Ayşe')
  assert.equal(joined.type, 'state')
  const b = connect()
  await b.read()
  b.socket.send(JSON.stringify({ type: 'join', name: 'Ömer', text: 'katıl' }))
  const paired = await b.read('Ömer')
  assert.equal(paired.type, 'state')
  assert.ok(joined.type === 'state' && paired.type === 'state' && joined.room && paired.room === joined.room)
  now += 10_001
  const late = connect()
  await late.read()
  late.socket.send(JSON.stringify({ type: 'join', name: 'Elif', text: 'katıl' }))
  const fresh = await late.read('Elif')
  assert.equal(fresh.type, 'state')
  assert.ok(fresh.type === 'state' && fresh.room !== joined.room && fresh.phase === 'waiting')
  assert.ok(fresh.starts - now <= 15_000)
  const returned = connect(a.id)
  const restored = await returned.read('Ayşe')
  assert.ok(restored.type === 'state' && restored.room === joined.room && restored.phase === 'playing')
})
