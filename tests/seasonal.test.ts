import assert from 'node:assert/strict'
import test from 'node:test'
import bayram from '../games/bayram-ziyareti/server.ts'
import sila from '../games/sila-yolu/server.ts'
import iftar from '../games/iftar-sofrasi/server.ts'
import { Playtest } from '../server/play.ts'
import { player } from '../server/seasonal.ts'
import { presents, scoreBreakdown, trunkCapacity, driveTime } from '../games/sila-yolu/shared.ts'

const join = (name = 'Ayşe') => JSON.stringify({ type: 'join', name, text: 'katıl' })
const action = (action: Record<string, unknown>) => JSON.stringify({ type: 'action', action })

test('seasonal actions are sender-bound, Turkish names validated and rounds auto-start', () => {
  const play = new Playtest(bayram)
  play.receive('a', join(), 0)
  assert.equal(play.self('a'), 'Ayşe')
  assert.throws(() => play.receive('b', join('aptal'), 0), /başka/i)
  assert.throws(() => play.receive('b', action({ kind: 'visit', home: 0 }), 0), /katıl/i)
  assert.throws(() => play.receive('a', JSON.stringify({ type: 'action', name: 'other', action: { kind: 'visit', home: 0 } }), 0))
  play.room.expire(10_000)
  const state = play.room.snapshot(10_000)
  assert.equal(state.phase, 'playing')
  assert.equal(state.players.length, 6)
  assert.equal(state.players.filter(p => p.bot).length, 5)
  assert.ok(state.players.filter(p => p.bot).every(p => p.name.includes('Bilgisayar')))
  assert.throws(() => play.receive('a', action({ kind: 'visit', home: 1.5 }), 11_000))
})

test('Bayram requires travel and seven-second greeting; late and duplicate visits fail', () => {
  const room = bayram.createRoom('studio')
  room.join('Ayşe', 0)
  room.expire(10_000)
  room.act!('Ayşe', { kind: 'visit', home: 0 }, 10_000)
  assert.throws(() => room.act!('Ayşe', { kind: 'greet', gesture: 'down' }, 12_999))
  room.act!('Ayşe', { kind: 'greet', gesture: 'down' }, 13_000)
  room.act!('Ayşe', { kind: 'greet', gesture: 'up' }, 17_000)
  assert.throws(() => room.act!('Ayşe', { kind: 'complete' }, 19_999))
  room.act!('Ayşe', { kind: 'complete' }, 20_000)
  assert.equal(room.snapshot(20_000).players[0].visits.length, 1)
  assert.throws(() => room.act!('Ayşe', { kind: 'visit', home: 0 }, 20_001))
  assert.throws(() => room.act!('Ayşe', { kind: 'visit', home: 12 }, 20_001), /açıl/i)
  room.expire(190_000)
  assert.equal(room.snapshot(190_000).phase, 'results')
  assert.throws(() => room.act!('Ayşe', { kind: 'complete' }, 190_000))
})

test('İftar cold boundary, set seats, guest independence and stove cutoff are authoritative', () => {
  const room = iftar.createRoom('studio')
  room.join('Ayşe', 0)
  room.join('Ömer', 0)
  room.expire(10_000)
  room.act!('Ayşe', { kind: 'cook', dish: 0, stove: 0 }, 10_000)
  assert.throws(() => room.act!('Ayşe', { kind: 'serve', stove: 0 }, 19_999))
  room.act!('Ayşe', { kind: 'serve', stove: 0 }, 30_000)
  assert.equal(room.snapshot(30_000).players[0].parts.dishes, 5)
  assert.throws(() => room.act!('Ayşe', { kind: 'seat', guest: 0 }, 45_000), /takım/i)
  assert.throws(() => room.act!('Ayşe', { kind: 'cook', dish: 6, stove: 0 }, 159_999), /yetiş/i)
  assert.throws(() => room.act!('Ayşe', { kind: 'cook', dish: 0, stove: 0 }, 160_000), /kapandı/i)
})

test('Sıla validates lane moves and calculates trunk and arrival components on server', () => {
  const room = sila.createRoom('studio')
  room.join('Ayşe', 0)
  room.act!('Ayşe', { kind: 'profile', city: 'İzmir', family: 'komşular' }, 0)
  room.expire(10_000)
  assert.equal(room.snapshot(10_000).players.length, 8)
  assert.throws(() => room.act!('Ayşe', { kind: 'lane', lane: 8 }, 10_000))
  assert.throws(() => room.act!('Ayşe', { kind: 'collect', item: 100 }, 10_000))
  room.expire(250_000)
  const p = room.snapshot(250_000).players.find(p => p.name === 'Ayşe')!
  assert.equal(room.snapshot(250_000).phase, 'results')
  assert.equal(p.city, 'İzmir')
  assert.equal(p.family, 'komşular')
  assert.ok(p.arrivedAt > 0)
  assert.equal(p.score, p.parts.presents + p.parts.wishes + p.parts.arrival)
})

test('boost reservations are limited, rewarded every third finish and refunded on cancellation', () => {
  const room = iftar.createRoom('studio')
  room.join('Ayşe', 0)
  room.act!('Ayşe', { kind: 'boost', item: 'stove' }, 0)
  assert.throws(() => room.act!('Ayşe', { kind: 'boost', item: 'stove' }, 0))
  room.abort!()
  assert.equal(room.snapshot(1).players[0].tokens, 10)
  for (let n = 0; n < 3; n++) {
    const now = n * 200_000 + 2
    room.act!('Ayşe', { kind: 'again' }, now)
    room.expire(now + 190_000)
  }
  assert.equal(room.snapshot(600_002).players.find(p => p.name === 'Ayşe')!.freeBoosts, 1)
})

test('exhaustive Sıla trunk scores reconcile the non-additive combined boost gain', () => {
  const maxima = [[], ['rack'], ['tea'], ['rack', 'tea']].map(boosts => {
    const p = player('Ayşe')
    p.boosts = boosts
    let best = 0
    function pack(index: number, slots: number) {
      if (index === presents.length) {
        p.arrivedAt = driveTime(p)
        const parts = scoreBreakdown(p)
        best = Math.max(best, parts.presents + parts.wishes + parts.arrival)
        return
      }
      const start = p.trunk.length
      for (let count = 0; slots + count * presents[index].slots <= trunkCapacity(p); count++) {
        pack(index + 1, slots + count * presents[index].slots)
        p.trunk.push(index)
      }
      p.trunk.length = start
    }
    pack(0, 0)
    return best
  })
  assert.deepEqual(maxima, [338, 386, 346, 396])
  assert.equal(maxima[3] - maxima[0], 58)
})
