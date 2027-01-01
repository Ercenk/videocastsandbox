import assert from 'node:assert/strict'
import test from 'node:test'
import bayram from '../games/bayram-ziyareti/server.ts'
import sila from '../games/sila-yolu/server.ts'
import iftar from '../games/iftar-sofrasi/server.ts'
import type { GameRoom } from '../src/protocol.ts'
import type { SeasonalState } from '../src/seasonal.ts'

const start = 10_001
function input(room: GameRoom<SeasonalState>, name: string) {
  const kind = room.snapshot(start).kind
  room.act!(name, kind === 'bayram' ? { kind: 'visit', home: 0 }
    : kind === 'sila' ? { kind: 'lane', lane: 0 } : { kind: 'cook', dish: 0, stove: 0 }, start)
}
function fixture(game = iftar, activeSecond = true) {
  const room = game.createRoom('studio')
  room.join('Ayşe', 1); room.join('Ömer', 1)
  room.expire(start)
  input(room, 'Ayşe')
  if (activeSecond) input(room, 'Ömer')
  const end = room.snapshot(start).ends
  room.expire(end)
  return { room, end }
}

for (const [label, game] of [['Bayram', bayram], ['Sıla', sila], ['İftar', iftar]] as const) {
  test(`${label}: one readiness vote preserves everybody's results; unanimity starts the same rivals early`, () => {
    const { room, end } = fixture(game)
    const scores = room.snapshot(end).players.map(p => [p.name, p.score])
    assert.equal(room.snapshot(end).next, end + 15_000)
    room.act!('Ayşe', { kind: 'again' }, end + 1)
    assert.equal(room.snapshot(end + 1).phase, 'results')
    assert.deepEqual(room.snapshot(end + 1).players.map(p => [p.name, p.score]), scores)
    assert.equal(room.snapshot(end + 1).players.find(p => p.name === 'Ayşe')!.ready, true)
    room.act!('Ömer', { kind: 'again' }, end + 2)
    const next = room.snapshot(end + 2)
    assert.equal(next.phase, 'playing')
    assert.equal(next.round, 2)
    assert.deepEqual(next.players.filter(p => !p.bot).map(p => p.name), ['Ayşe', 'Ömer'])
    assert.equal(next.ends - next.starts, end - start)
  })

  test(`${label}: a real fifteen-second deadline automatically continues active humans`, () => {
    const { room, end } = fixture(game)
    room.expire(end + 14_999)
    assert.equal(room.snapshot(end + 14_999).phase, 'results')
    room.expire(end + 15_000)
    const state = room.snapshot(end + 15_000)
    assert.equal(state.phase, 'playing')
    assert.equal(state.starts, end + 15_000)
    assert.equal(state.players.filter(p => !p.bot).length, 2)
    assert.ok(state.players.filter(p => !p.bot).every(p => !p.acted && !p.ready))
  })
}

test('full-round inactivity pauses only that person; queued arrivals are not mistaken for idle players', () => {
  const { room, end } = fixture(iftar, false)
  const idle = room.participant!('Ömer')
  room.join('Elif', end + 1)
  room.expire(end + 15_000)
  const state = room.snapshot(end + 15_000)
  assert.deepEqual(state.players.filter(p => !p.bot).map(p => p.name), ['Ayşe', 'Elif'])
  assert.equal(state.queue.find(p => p.name === 'Ömer')!.paused, true)
  assert.equal(room.participant!('Ömer'), idle)
  assert.throws(() => room.act!('Ömer', { kind: 'cook', dish: 0, stove: 0 }, end + 15_001), /bekli/)
  room.act!('Ömer', { kind: 'again' }, end + 15_002)
  assert.equal(room.snapshot(end + 15_002).queue.find(p => p.name === 'Ömer')!.paused, false)
})

test('pause is as authoritative as readiness, and cannot be undone by another human', () => {
  const { room, end } = fixture()
  room.act!('Ömer', { kind: 'pause' }, end + 1)
  room.act!('Ayşe', { kind: 'again' }, end + 2)
  assert.equal(room.snapshot(end + 2).phase, 'results')
  room.expire(end + 15_000)
  const state = room.snapshot(end + 15_000)
  assert.deepEqual(state.players.filter(p => !p.bot).map(p => p.name), ['Ayşe'])
  assert.equal(state.queue[0].name, 'Ömer')
  assert.equal(state.queue[0].paused, true)
})

test('an entirely paused room has no fake next-round countdown or repeated bot-only rounds', () => {
  const room = iftar.createRoom('studio')
  room.join('Ayşe', 1); room.expire(start)
  input(room, 'Ayşe')
  room.expire(190_001)
  room.act!('Ayşe', { kind: 'pause' }, 190_002)
  assert.equal(room.snapshot(190_002).next, 0)
  room.expire(990_000)
  assert.equal(room.snapshot(990_000).round, 1)
  assert.equal(room.snapshot(990_000).phase, 'results')
  room.act!('Ayşe', { kind: 'again' }, 990_001)
  assert.equal(room.snapshot(990_001).phase, 'playing')
})

test('rejected and non-gameplay actions do not bypass whole-round idle exclusion', () => {
  const room = iftar.createRoom('studio')
  room.join('Ayşe', 1)
  room.act!('Ayşe', { kind: 'boost', item: 'treat' }, 2)
  room.expire(start)
  room.act!('Ayşe', { kind: 'share' }, start)
  assert.throws(() => room.act!('Ayşe', { kind: 'serve', stove: 0 }, start))
  room.expire(190_001)
  assert.equal(room.snapshot(190_001).players.find(p => !p.bot)!.paused, true)
  assert.equal(room.snapshot(190_001).next, 0)
})

test('a late private profile and its identity survive automatic admission into the next round', () => {
  const room = sila.createRoom('studio')
  room.join('Ayşe', 1); room.expire(start)
  input(room, 'Ayşe')
  room.join('Ömer', start + 1)
  const person = room.participant!('Ömer')
  room.act!('Ömer', { kind: 'profile', city: 'İzmir', family: 'nine' }, start + 2)
  room.expire(250_001); room.expire(265_001)
  const p = room.snapshot(265_001).players.find(p => p.name === 'Ömer')!
  assert.equal(p.city, 'İzmir'); assert.equal(p.family, 'nine')
  assert.equal(room.participant!('Ömer'), person)
  assert.equal(room.snapshot(265_001).queue.length, 0)
})

for (const [label, game, first, second] of [
  ['Bayram', bayram, 'ride', 'sweets'], ['Sıla', sila, 'tea', 'rack'], ['İftar', iftar, 'stove', 'treat'],
] as const) {
  test(`${label}: next-round reservations leave finished results unchanged and retain the original cost and refund`, () => {
    const room = game.createRoom('studio')
    room.join('Ayşe', 1); room.join('Ömer', 1)
    room.act!('Ayşe', { kind: 'boost', item: first }, 2)
    room.expire(start)
    input(room, 'Ayşe'); input(room, 'Ömer')
    const end = room.snapshot(start).ends
    room.expire(end)
    const result = room.snapshot(end).players.find(p => p.name === 'Ayşe')!
    const score = result.score
    room.act!('Ayşe', { kind: 'boost', item: second }, end + 1)
    const booked = room.snapshot(end + 1).players.find(p => p.name === 'Ayşe')!
    assert.deepEqual(booked.boosts, [first], 'the completed round must not acquire the next round’s advantage')
    assert.equal(booked.score, score)
    assert.equal(booked.tokens, 8)
    assert.throws(() => room.act!('Ayşe', { kind: 'boost', item: second }, end + 2), /bir kez/)
    room.act!('Ayşe', { kind: 'again' }, end + 3)
    room.act!('Ömer', { kind: 'again' }, end + 4)
    const next = room.snapshot(end + 4).players.find(p => p.name === 'Ayşe')!
    assert.deepEqual(next.boosts, [second])
    assert.equal(next.tokens, 8)
    room.abort!()
    assert.equal(room.snapshot(end + 4).players.find(p => p.name === 'Ayşe')!.tokens, 9, 'cancel only refunds the uncompleted round')
  })
}
