import assert from 'node:assert/strict'
import test from 'node:test'
import pool from '../games/pool/server.ts'
import seed from '../games/pool/studio.ts'
import { Room } from '../server/room.ts'

const { capacity } = pool.meta
const now = 1_800_000_000_000
const gift = (name: string, coins: number, streakId = '1', final = true) =>
  ({ type: 'gift', name, coins, streakId, final })
const comment = (name: string, text = 'hello') => ({ type: 'comment', name, text })

test('comment and gift aliases refer to the first display name', () => {
  const room = new Room(pool)
  room.receive(comment(' @Mint.tea_1 ', ' Hi! '), now)
  room.receive(gift('mint.TEA_1', 30), now + 1)
  const { guests, feed } = room.snapshot(now + 1)
  assert.equal(guests.length, 1)
  assert.equal(room.snapshot(now + 1).count, 1)
  assert.equal(guests[0].coins, 30)
  assert.equal(guests[0].joinedAt, now)
  assert.deepEqual(feed.map(event => event.name), ['Mint.tea_1', 'Mint.tea_1'])
  assert.equal(feed[1].text, 'Hi!')
  assert.equal(feed[1].coins, 0)
  assert.ok(feed[0].text)
})

test('invalid inputs never reserve seats or streak IDs', () => {
  const room = new Room(pool)
  for (const input of [
    null, [], 'reset', {}, { type: 'unknown' }, { type: 'comment', name: 123, text: 'ok' },
    ...['', '@', '@@x', 'x-y', 'x y', 'x'.repeat(19)].map(name => comment(name)),
    comment('mint', '   '), comment('mint', 'x'.repeat(101)),
    ...[-1, 0, 1.5, NaN, Infinity, 1_000_000, '25'].map(coins => ({ ...gift('mint', 1), coins })),
    gift('mint', 10, ' '), { ...gift('mint', 10), final: 'false' },
  ]) {
    assert.throws(() => room.receive(input, now), Error)
  }
  assert.equal(room.snapshot(now).guests.length, 0)
  room.receive(comment('x'.repeat(18), 'x'.repeat(100)), now)
  room.receive(gift('mint', 999_999), now)
  assert.equal(room.snapshot(now).hosts[0].coins, 999_999)
})

test('only one completed streak per viewer counts, even with updated totals', () => {
  const room = new Room(pool)
  assert.equal(room.receive(gift('mint', 50, 'abc', false), now), false)
  assert.equal(room.snapshot(now).guests.length, 0)
  assert.equal(room.receive(gift('mint', 100, 'abc'), now), true)
  assert.equal(room.receive(gift('@MINT', 200, 'abc'), now), false)
  room.receive(gift('kiwi', 25, 'abc'), now)
  const state = room.snapshot(now)
  assert.deepEqual(state.guests.map(guest => guest.coins), [100, 25])
  assert.equal(state.feed.length, 2)
  assert.equal(state.dj?.name, 'mint')
  assert.deepEqual(state.queue, [])
})

test('rank by lifetime coins, but trigger effects by individual streak total', () => {
  const room = new Room(pool)
  for (let i = 0; i < 4; i++) room.receive(gift('mint', 25, String(i)), now)
  for (const coins of [4, 99, 30, 1, 5, 29]) room.receive(gift(`p${coins}`, coins), now)
  const { dj, hosts, feed } = room.snapshot(now)
  assert.equal(dj, null)
  assert.deepEqual(hosts.map(guest => guest.coins), [100, 99, 30, 29, 5])
  assert.deepEqual(feed.slice(0, 6).map(event => event.action),
    ['vip', 'vip', 'splash', 'pop', 'pop', 'splash'])
  assert.ok(feed.slice(6).every(event => event.action === 'vip'))
})

test('splashes and VIP expire independently and refreshed VIP lasts a full 20 s', () => {
  const room = new Room(pool)
  room.receive(gift('mint', 4), now)
  room.receive(gift('mint', 5, '2'), now)
  room.receive(gift('mint', 29, '3'), now + 1_000)
  assert.equal(room.nextDeadline(), now + 3_000)
  assert.equal(room.expire(now + 2_999), false)
  assert.equal(room.expire(now + 3_000), true)
  const { guests } = room.snapshot(now + 3_000)
  assert.equal(guests[0].splashUntil, 0)
  assert.equal(guests[0].vipUntil, now + 21_000)
  assert.equal(room.nextDeadline(), now + 21_000)
  assert.equal(room.expire(now + 20_999), false)
  assert.equal(room.expire(now + 21_000), true)
  assert.equal(room.snapshot(now + 21_000).guests[0].vipUntil, 0)
  assert.equal(room.expire(now + 21_001), false)
  assert.equal(room.nextDeadline(), undefined)
})

test('DJ turns follow the FIFO clock, including after a delayed timer', () => {
  const room = new Room(pool)
  for (const name of ['mint', 'kiwi', 'sun']) room.receive(gift(name, 100), now)
  assert.deepEqual(room.snapshot(now).queue, ['kiwi', 'sun'])
  assert.equal(room.expire(now + 14_999), false)
  assert.equal(room.expire(now + 15_000), true)
  const second = room.snapshot(now + 15_000)
  assert.deepEqual(second.dj, { name: 'kiwi', until: now + 30_000 })
  assert.deepEqual(second.queue, ['sun'])
  assert.equal(room.nextDeadline(), now + 30_000)
  assert.equal(room.expire(now + 46_000), true)
  assert.equal(room.snapshot(now + 46_000).dj, null)
})

test('fill tops up without evicting viewers; reset clears activity, timers and dedupe', () => {
  const room = new Room(pool)
  room.receive(gift('mint', 100), now)
  room.receive(gift('kiwi', 100), now)
  assert.equal(room.receive({ type: 'fill' }, now), true)
  assert.equal(room.receive({ type: 'fill' }, now), false)
  assert.equal(new Set(room.snapshot(now).guests.map(g => g.name.toLowerCase())).size, capacity)
  assert.throws(() => room.receive(comment('outside'), now), /full/i)
  assert.throws(() => room.receive(gift('outside', 1), now), /full/i)
  room.receive(comment('Mint'), now)
  assert.equal(room.snapshot(now).feed[0].name, 'mint')
  room.receive({ type: 'reset' }, now)
  assert.deepEqual(room.snapshot(now), new Room(pool).snapshot(now))
  assert.equal(room.nextDeadline(), undefined)
  assert.equal(room.receive(gift('mint', 100), now), true)
})

test('boot has nine guests, populated ranks, varied aged feed and no live effects', () => {
  const room = new Room(pool, seed, now)
  const state = room.snapshot(now)
  assert.equal(state.guests.length, 9)
  assert.equal(state.hosts.length, 5)
  assert.ok(state.hosts.every(guest => guest.coins > 0))
  assert.ok(state.guests.every(guest => !guest.splashUntil && !guest.vipUntil))
  assert.equal(state.dj, null)
  assert.deepEqual(state.queue, [])
  assert.ok(new Set(state.feed.map(event => event.action)).size >= 3)
  assert.ok(state.feed.every(event => event.at < now - 20_000))
  for (let i = 0; i < 20; i++) room.receive(comment('mint', String(i)), now)
  const { feed } = room.snapshot(now)
  assert.equal(new Set(feed.map(event => event.id)).size, 15)
  assert.deepEqual(feed.map(event => event.text), Array.from({ length: 15 }, (_, i) => String(19 - i)))
})
