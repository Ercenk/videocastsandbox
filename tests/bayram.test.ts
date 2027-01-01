import assert from 'node:assert/strict'
import test from 'node:test'
import bayram, { rules } from '../games/bayram-ziyareti/server.ts'
import { elders, homes, meta, square, walkingTime } from '../games/bayram-ziyareti/shared.ts'
import { player } from '../server/seasonal.ts'
import type { Visitor } from '../src/seasonal.ts'

const state = () => bayram.createRoom('studio').snapshot(0)
const act = (p: Visitor, action: Record<string, unknown>, at: number) => rules.act(p, action, at, state())
function greet(p: Visitor, mode = 'down', spacing = 4_000) {
  const at = p.walkingUntil
  act(p, { kind: 'greet', gesture: mode }, at)
  act(p, { kind: 'greet', gesture: mode === 'down' ? 'up' : mode }, at + spacing)
}

test('browser-safe content supplies sixteen homes, distinct elders and private direct-play metadata', () => {
  assert.equal(meta.title, 'Bayram Ziyareti')
  assert.equal(meta.direct, true)
  assert.equal(meta.capacity, 12)
  assert.equal(meta.join.word, 'katıl')
  assert.deepEqual(meta.gifts, [])
  assert.equal(homes.length, 16)
  assert.equal(new Set(homes.map(h => `${h.x},${h.y}`)).size, 16)
  assert.equal(homes.filter(h => h.opensAt === 60_000).length, 4)
  assert.equal(homes.filter(h => h.tea).length, 3)
  assert.equal(new Set(homes.filter(h => h.tea).map(h => h.elder)).size, 3)
  assert.ok(elders.length >= 8)
  assert.equal(new Set(elders.map(e => e.personality)).size, elders.length)
  assert.equal(new Set(elders.map(e => e.line)).size, elders.length)
  assert.ok(homes.every(h => elders[h.elder]))
  assert.equal(walkingTime(square, homes[0]), 3_000)
})

test('room integration enforces walking, greeting and the final cutoff using server time', () => {
  const room = bayram.createRoom('studio')
  room.join('Ayşe', 0)
  room.expire(10_000)
  room.act!('Ayşe', { kind: 'visit', home: 0 }, 10_000)
  assert.equal(room.snapshot(10_000).players[0].walkingUntil, 3_000)
  assert.throws(() => room.act!('Ayşe', { kind: 'greet', gesture: 'down' }, 12_999))
  room.act!('Ayşe', { kind: 'greet', gesture: 'down' }, 13_000)
  room.act!('Ayşe', { kind: 'greet', gesture: 'up' }, 17_000)
  assert.throws(() => room.act!('Ayşe', { kind: 'complete' }, 19_999))
  room.act!('Ayşe', { kind: 'complete' }, 20_000)
  const p = room.snapshot(20_000).players[0]
  assert.deepEqual(p.visits, [0])
  assert.equal(p.score, 1)
  assert.equal(p.sweets, 3)
  assert.equal(p.last, 10_000)
  assert.equal(p.home, -1)
  assert.throws(() => room.act!('Ayşe', { kind: 'visit', home: 0 }, 20_001))
  assert.throws(() => room.act!('Ayşe', { kind: 'visit', home: 12 }, 20_001), /açıl/i)
  room.expire(190_000)
  assert.equal(room.snapshot(190_000).phase, 'results')
  assert.throws(() => room.act!('Ayşe', { kind: 'complete' }, 190_000))
})

test('closed homes open on the sixty-second boundary and invalid requests leave visits unchanged', () => {
  const p = player('Ayşe')
  for (const home of [-1, 16, 1.5, '0', NaN, undefined]) {
    assert.throws(() => act(p, { kind: 'visit', home }, 0))
  }
  assert.throws(() => act(p, { kind: 'visit', home: 12 }, 59_999), /açıl/i)
  act(p, { kind: 'visit', home: 12 }, 60_000)
  assert.equal(p.home, 12)
  assert.throws(() => act(p, { kind: 'visit', home: 1 }, 60_001))
  assert.deepEqual(p.visits, [])
})

test('each greeting mode earns the same timing-derived careful, good and rushed sweets', () => {
  for (const mode of ['down', 'heart', 'tap']) {
    for (const [spacing, sweets] of [[4_000, 3], [2_500, 2], [0, 1]]) {
      const p = player('Ayşe')
      act(p, { kind: 'visit', home: 0 }, 0)
      greet(p, mode, spacing)
      act(p, { kind: 'complete', score: 999, sweets: 999, quality: 'careful' }, 10_000)
      assert.equal(p.sweets, sweets, `${mode}, ${spacing}ms`)
    }
  }
})

test('greeting quality includes the first input delay and exact quality thresholds', () => {
  for (const [delay, spacing, sweets] of [[1_000, 3_000, 3], [1_001, 4_000, 2], [2_500, 4_000, 2], [2_501, 4_000, 1]]) {
    const p = player('Ayşe')
    act(p, { kind: 'visit', home: 0 }, 0)
    act(p, { kind: 'greet', gesture: 'down' }, 3_000 + delay)
    act(p, { kind: 'greet', gesture: 'up' }, 3_000 + delay + spacing)
    act(p, { kind: 'complete' }, 10_000)
    assert.equal(p.sweets, sweets)
  }
})

test('gesture order, mode changes, duplicate inputs and missing gestures cannot complete a visit', () => {
  const p = player('Ayşe')
  assert.throws(() => act(p, { kind: 'complete' }, 0))
  act(p, { kind: 'visit', home: 0 }, 0)
  assert.throws(() => act(p, { kind: 'greet', gesture: 'up' }, 3_000))
  assert.throws(() => act(p, { kind: 'greet', gesture: 'invented' }, 3_000))
  act(p, { kind: 'greet', gesture: 'down' }, 3_000)
  assert.throws(() => act(p, { kind: 'greet', gesture: 'heart' }, 4_000))
  assert.throws(() => act(p, { kind: 'complete' }, 10_000))
  act(p, { kind: 'greet', gesture: 'up' }, 10_000)
  assert.throws(() => act(p, { kind: 'greet', gesture: 'up' }, 10_000))
  act(p, { kind: 'complete' }, 10_000)
  assert.equal(p.sweets, 1)
  assert.throws(() => act(p, { kind: 'unknown' }, 10_001))
  assert.throws(() => act(p, { kind: 'visit', home: 1 }, 9_999))
})

test('walking uses the shortest Manhattan distance from the last completed home, never below three seconds', () => {
  const p = player('Ayşe')
  act(p, { kind: 'visit', home: 0 }, 0)
  greet(p)
  act(p, { kind: 'complete' }, 10_000)
  act(p, { kind: 'visit', home: 5 }, 10_000)
  const blocks = Math.abs(homes[0].x - homes[5].x) + Math.abs(homes[0].y - homes[5].y)
  assert.equal(p.walkingUntil, 10_000 + Math.max(3_000, blocks * 3_000))
  assert.equal(walkingTime(homes[0], homes[0]), 3_000)
})

test('tea is an irrevocable four-second choice at exactly three elders, worth three extra sweets', () => {
  const home = homes.findIndex(h => h.tea)
  const p = player('Ayşe')
  act(p, { kind: 'visit', home }, 0)
  assert.throws(() => act(p, { kind: 'tea', value: true }, p.walkingUntil - 1))
  act(p, { kind: 'tea', value: false }, p.walkingUntil)
  act(p, { kind: 'tea', value: true }, p.walkingUntil)
  greet(p, 'heart')
  assert.throws(() => act(p, { kind: 'tea', value: true }, p.walkingUntil + 4_000))
  assert.throws(() => act(p, { kind: 'tea', value: false }, p.walkingUntil + 4_000))
  assert.throws(() => act(p, { kind: 'complete' }, p.walkingUntil + 10_999))
  act(p, { kind: 'complete' }, p.walkingUntil + 11_000)
  assert.equal(p.sweets, 6)
  assert.equal(p.score, 1)
  assert.equal(p.tea, false)
  const other = player('Ömer')
  act(other, { kind: 'visit', home: 0 }, 0)
  assert.throws(() => act(other, { kind: 'tea', value: true }, 3_000))
  const offered = player('Deniz')
  act(offered, { kind: 'visit', home }, 0)
  assert.throws(() => act(offered, { kind: 'tea', value: 'yes' }, offered.walkingUntil))
})

test('the ride saves at most nine seconds once, with a minimum ten-second total visit', () => {
  const p = player('Ayşe')
  p.boosts.push('ride')
  act(p, { kind: 'visit', home: 15, ride: true }, 60_000)
  const normal = walkingTime(square, homes[15])
  assert.equal(p.walkingUntil, 60_000 + normal - Math.min(9_000, normal - 3_000))
  greet(p)
  act(p, { kind: 'complete' }, p.greetingUntil)
  const finished = p.last
  assert.throws(() => act(p, { kind: 'visit', home: 0, ride: true }, finished))
  act(p, { kind: 'visit', home: 0 }, finished)
  assert.equal(p.walkingUntil, finished + walkingTime(homes[15], homes[0]))
  const short = player('Ömer')
  short.boosts.push('ride')
  assert.throws(() => act(short, { kind: 'visit', home: 0, ride: true }, 0))
  act(short, { kind: 'visit', home: 4, ride: true }, 0)
  assert.equal(short.walkingUntil, 3_000)
  assert.equal(short.greetingUntil, 10_000)
})

test('rides require a pre-round reservation, cannot be forged, and decorative sweets never affect score', () => {
  const p = player('Ayşe')
  assert.throws(() => act(p, { kind: 'visit', home: 4, ride: true }, 0))
  assert.throws(() => act(p, { kind: 'visit', home: 4, ride: 'yes' }, 0))
  const room = bayram.createRoom('studio')
  room.join('Ayşe', 0)
  room.act!('Ayşe', { kind: 'boost', item: 'ride' }, 0)
  room.act!('Ayşe', { kind: 'boost', item: 'sweets' }, 0)
  assert.throws(() => room.act!('Ayşe', { kind: 'boost', item: 'ride' }, 0))
  room.expire(10_000)
  const snapshot = room.snapshot(10_000)
  assert.equal(snapshot.players[0].score, 0)
  assert.equal(snapshot.players[0].sweets, 0)
  assert.throws(() => room.act!('Ayşe', { kind: 'boost', item: 'ride' }, 10_000))
})

test('unfinished visits cannot count at or beyond the round deadline', () => {
  const late = player('Ayşe')
  act(late, { kind: 'visit', home: 0 }, 170_000)
  greet(late)
  assert.throws(() => act(late, { kind: 'complete' }, 180_000))
  assert.equal(late.score, 0)
  const timely = player('Ömer')
  act(timely, { kind: 'visit', home: 0 }, 169_999)
  greet(timely)
  act(timely, { kind: 'complete' }, 179_999)
  assert.equal(timely.score, 1)
})

test('ranking prioritizes actual visits, then sweets, then the earliest final completion', () => {
  const a = player('Ayşe')
  const b = player('Ömer')
  a.visits = [0, 1]
  b.visits = [0]
  b.score = 999
  b.sweets = 999
  assert.ok(rules.rank(a, b) < 0)
  b.visits = [0, 1]
  a.sweets = b.sweets + 1
  assert.ok(rules.rank(a, b) < 0)
  b.sweets = a.sweets
  a.last = 20_000
  b.last = 21_000
  assert.ok(rules.rank(a, b) < 0)
  assert.equal(rules.rank(a, a), 0)
})

test('bots perform reproducible timed visits without boosts or fabricated points', () => {
  const run = () => {
    const p = player('Bilgisayar 1', true)
    const s = state()
    s.players.push(p)
    rules.tick(p, 250, 0, s)
    assert.equal(p.score, 0)
    assert.ok(p.home >= 0)
    const arrival = p.walkingUntil
    for (let at = 500; at <= 180_000; at += 250) {
      rules.tick(p, at, at - 250, s)
      if (at < arrival + 7_000) assert.equal(p.score, 0)
    }
    return p
  }
  const a = run()
  assert.deepEqual(a, run())
  assert.ok(a.visits.length >= 6)
  assert.equal(a.visits.length, new Set(a.visits).size)
  assert.equal(a.score, a.visits.length)
  assert.deepEqual(a.boosts, [])
  assert.ok(a.sweets >= a.visits.length && a.sweets <= a.visits.length * 3 + 9)
})
