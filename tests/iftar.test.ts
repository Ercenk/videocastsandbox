import assert from 'node:assert/strict'
import test from 'node:test'
import iftar from '../games/iftar-sofrasi/server.ts'
import { guests } from '../games/iftar-sofrasi/shared.ts'

function kitchen(boost = false) {
  const room = iftar.createRoom('studio')
  room.join('Ayşe', 0)
  room.join('Ömer', 0)
  if (boost) room.act!('Ayşe', { kind: 'boost', item: 'stove' }, 0)
  room.expire(10_000)
  const act = (kind: string, fields: Record<string, unknown>, at: number, name = 'Ayşe') => room.act!(name, { kind, ...fields }, 10_000 + at)
  const me = (at = 0, name = 'Ayşe') => room.snapshot(10_000 + at).players.find(p => p.name === name)!
  return { room, act, me }
}

test('cold scoring changes at exactly ten seconds after readiness; early and repeated serves award nothing', () => {
  for (const [at, expected] of [[19_999, 10], [20_000, 5]]) {
    const { act, me } = kitchen()
    act('cook', { dish: 0, stove: 0 }, 0)
    assert.throws(() => act('serve', { stove: 0 }, 9999))
    act('serve', { stove: 0 }, at)
    assert.equal(me().score, expected)
    assert.throws(() => act('serve', { stove: 0 }, at + 1))
    assert.equal(me().score, expected)
  }
})

test('four courses open two seats; each table independently seats the same guest and receives favourites', () => {
  const { act, me } = kitchen()
  for (const name of ['Ayşe', 'Ömer']) {
    act('cook', { dish: 0, stove: 0 }, 0, name)
    act('cook', { dish: 6, stove: 1 }, 0, name)
    act('serve', { stove: 0 }, 10_000, name)
    act('cook', { dish: 2, stove: 0 }, 10_000, name)
    act('serve', { stove: 0 }, 25_000, name)
    act('cook', { dish: 4, stove: 0 }, 25_000, name)
    act('serve', { stove: 1 }, 30_000, name)
    act('serve', { stove: 0 }, 45_000, name)
    act('seat', { guest: 0 }, 45_000, name)
    act('seat', { guest: 1 }, 49_000, name)
    assert.equal(me(49_000, name).parts.sets, 20)
    assert.equal(me(49_000, name).guests.length, 2)
    assert.equal(me(49_000, name).parts.favourites, 10)
    assert.throws(() => act('seat', { guest: 2 }, 63_000, name), /takım/)
  }
})

test('third stove is unavailable without reservation, ends at 75 seconds and cannot cook past its lifetime', () => {
  const plain = kitchen()
  assert.throws(() => plain.act('cook', { dish: 0, stove: 2 }, 0))
  const { act, me } = kitchen(true)
  act('cook', { dish: 0, stove: 2 }, 65_000)
  act('serve', { stove: 2 }, 75_000)
  assert.equal(me().parts.dishes, 10)
  assert.throws(() => act('cook', { dish: 0, stove: 2 }, 75_000))
  const another = kitchen(true)
  assert.throws(() => another.act('cook', { dish: 0, stove: 2 }, 65_001), /yetiş/)
  assert.equal(another.me().stoves[2], undefined)
})

test('all tables get the same ten guests and bots are deterministic without boosts', () => {
  assert.equal(guests.length, 10)
  const a = kitchen().room
  const b = kitchen().room
  for (let at = 10_000; at <= 190_000; at += 250) a.expire(at)
  b.expire(190_000)
  assert.deepEqual(a.snapshot(190_000), b.snapshot(190_000))
  const state = a.snapshot(190_000)
  assert.equal(state.street, state.players.reduce((sum, p) => sum + p.score, 0))
  assert.ok(state.players.filter(p => p.bot).every(p => p.boosts.length === 0 && p.score > 0))
})
