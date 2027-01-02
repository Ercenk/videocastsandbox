import assert from 'node:assert/strict'
import { on, once } from 'node:events'
import { createServer } from 'node:http'
import test, { type TestContext } from 'node:test'
import { WebSocket } from 'ws'
import pool from '../games/pool/server.ts'
import type { Party } from '../games/pool/shared.ts'
import type { GameDefinition, Message, Snapshot } from '../src/protocol.ts'
import { attachParty } from '../server/transport.ts'
import starter from '../templates/starter/server.ts'
import type { MeterState } from '../templates/starter/shared.ts'

async function serve(t: TestContext, registry?: ReadonlyMap<string, GameDefinition>) {
  const server = createServer()
  attachParty(server, registry)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const host = `127.0.0.1:${address.port}`
  return { base: `ws://${host}`, url: `ws://${host}/party`, origin: `http://${host}` }
}

function connect<S extends Snapshot = Party>(t: TestContext, url: string, origin: string) {
  const socket = new WebSocket(url, { origin })
  t.after(() => socket.terminate())
  const messages = on(socket, 'message')
  async function read(): Promise<Message<S>> {
    const { value } = await messages.next()
    assert.ok(value)
    return JSON.parse(value[0].toString())
  }
  async function state(): Promise<S> {
    const message = await read()
    assert.equal(message.type, 'state')
    return message
  }
  return { send: (data: string) => socket.send(data), read, state }
}

  test('local host routes are always hidden rather than falling through to the SPA', async t => {
    const server = createServer((_req, res) => res.writeHead(200).end('SPA'))
    attachParty(server)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    for (const path of ['/host', '/host/data', '/host/remove']) {
      assert.equal((await fetch(`http://127.0.0.1:${address.port}${path}`)).status, 404)
    }
  })
test('party requires a matching local origin and host', { timeout: 5_000 }, async t => {
  const { url, origin } = await serve(t)
  for (const options of [
    {}, { origin: 'https://example.org' }, { origin: 'http://127.0.0.1:1' },
    { origin: 'http://example.org', headers: { Host: 'example.org' } },
  ]) {
    const socket = new WebSocket(url, options)
    t.after(() => socket.terminate())
    await assert.rejects(once(socket, 'open'), /403/)
  }
  const local = connect(t, url, origin)
  assert.equal((await local.state()).guests.length, 9)
})

test('local studio paths isolate seeds, captures, fills and resets; legacy alias shares first game',
  { timeout: 5_000 }, async t => {
    const registry = new Map<string, GameDefinition>([['pool', pool], ['starter', starter]])
    const { base, url, origin } = await serve(t, registry)
    for (const path of ['/unknown/party', '/starter/party?play', '/pool/party?capture&control']) {
      const socket = new WebSocket(base + path, { origin })
      t.after(() => socket.terminate())
      await assert.rejects(once(socket, 'open'))
    }
    const alias = connect(t, url, origin)
    const capture = connect(t, base + '/pool/party?capture', origin)
    const poolStudio = connect(t, base + '/pool/party', origin)
    const meter = connect<MeterState>(t, base + '/starter/party', origin)
    const meterView = connect<MeterState>(t, base + '/starter/party?capture', origin)
    const boot = await alias.state()
    assert.equal(boot.count, 9)
    assert.deepEqual((await capture.state()).feed, boot.feed)
    assert.deepEqual((await poolStudio.state()).feed, boot.feed)
    assert.equal((await meter.state()).count, 0)
    assert.equal((await meterView.state()).total, 0)
    meterView.send('{"type":"fill"}')
    assert.equal((await meterView.read()).type, 'error')
    meter.send('{"type":"fill"}')
    const full = await meter.state()
    assert.equal(full.count, 12)
    assert.deepEqual(await meterView.state(), full)
    alias.send('{"type":"reset"}')
    assert.equal((await poolStudio.state()).count, 0)
    assert.equal((await capture.state()).count, 0)
    meter.send('{"type":"reset"}')
    assert.equal((await meter.state()).count, 0)
    assert.equal((await meterView.state()).total, 0)
    poolStudio.send('{"type":"comment","name":"Mint","text":"hello"}')
    assert.equal((await capture.state()).feed[0].text, 'hello')
  })

test('read-only capture gets full updates, never invalid writes or duplicate frames', { timeout: 5_000 }, async t => {
  const { url, origin } = await serve(t)
  const control = connect(t, url, origin)
  const capture = connect(t, `${url}?capture`, origin)
  const boot = await control.state()
  assert.deepEqual((await capture.state()).feed, boot.feed)
  capture.send('{"type":"reset"}')
  assert.equal((await capture.read()).type, 'error')
  for (const bad of ['{', '{"type":"comment","name":"?"}']) {
    control.send(bad)
    assert.equal((await control.read()).type, 'error')
  }
  const gift = { type: 'gift', name: 'nova', coins: 100, streakId: 'a', final: true }
  control.send(JSON.stringify({ ...gift, final: false }))
  control.send(JSON.stringify(gift))
  const first = await control.state()
  assert.deepEqual(await capture.state(), first)
  assert.equal(first.dj?.name, 'nova')
  assert.equal(first.guests.length, boot.guests.length + 1)
  control.send(JSON.stringify(gift))
  control.send('{"type":"reset"}')
  const empty = await capture.state()
  assert.equal(empty.guests.length, 0)
  assert.deepEqual(await control.state(), empty)
  const reconnected = connect(t, url, origin)
  assert.equal((await reconnected.state()).guests.length, 0)
})

test('server publishes splash expiry without a client tick or idle frames', { timeout: 8_000 }, async t => {
  const { url, origin } = await serve(t)
  const client = connect(t, url, origin)
  await client.state()
  client.send(JSON.stringify({ type: 'gift', name: 'nova', coins: 1, streakId: 'a', final: true }))
  const splash = await client.state()
  const deadline = splash.now + 3_000
  assert.equal(splash.guests.at(-1)?.splashUntil, deadline)
  const expired = await client.state()
  assert.ok(expired.now >= deadline)
  assert.equal(expired.guests.at(-1)?.splashUntil, 0)
  assert.deepEqual(expired.feed, splash.feed)
})
