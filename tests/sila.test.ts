import assert from 'node:assert/strict'
import test from 'node:test'
import sila, { rules } from '../games/sila-yolu/server.ts'
import {
  activeEvents, arrivalPoints, driveTime, elapsedTime, eventWindow, laneCooldown, meta,
  presents, progress, roadEvents, route, scoreBreakdown, stopAt, trunkCapacity, trunkSlots, wishes,
} from '../games/sila-yolu/shared.ts'
import { player } from '../server/seasonal.ts'
import type { GameRoom } from '../src/protocol.ts'
import type { SeasonalState } from '../src/seasonal.ts'
import * as competition from '../games/sila-yolu/shared.ts'

const start = 10_000
const items = roadEvents.filter(e => e.kind === 'present')
function room() {
  const room = sila.createRoom('studio')
  room.join('Ayşe', 0)
  return room
}
function self(room: GameRoom<SeasonalState>, now = start) {
  return room.snapshot(now).players.find(p => p.name === 'Ayşe')!
}
function steer(room: GameRoom<SeasonalState>, lane: number, elapsed: number, name = 'Ayşe') {
  let current = room.snapshot(start + elapsed).players.find(p => p.name === name)!.lane
  let now = start + elapsed
  while (current !== lane) {
    current += Math.sign(lane - current)
    room.act!(name, { kind: 'lane', lane: current }, now)
    now += laneCooldown
  }
}
function collect(room: GameRoom<SeasonalState>, index: number) {
  const e = items[index]
  steer(room, e.lane, e.at - 1_000)
  room.expire(start + e.at + eventWindow / 2)
}

test('direct Turkish game starts with eight cars and validates personal profile atomically', () => {
  assert.equal(meta.direct, true)
  assert.equal(meta.title, 'Sıla Yolu')
  assert.equal(meta.capacity, 20)
  assert.equal(meta.join.word, 'katıl')
  assert.deepEqual(meta.gifts, [])
  const r = room()
  r.act!('Ayşe', { kind: 'profile', city: '  İzmir  ', family: 'komşular' }, 0)
  for (const city of ['', '<script>', 'a'.repeat(33), 7, 'İzmir\nAnkara']) {
    assert.throws(() => r.act!('Ayşe', { kind: 'profile', city, family: 'anne' }, 0))
  }
  assert.throws(() => r.act!('Ayşe', { kind: 'profile', city: 'Ankara', family: 'herkes' }, 0))
  assert.equal(self(r).city, 'İzmir')
  assert.equal(self(r).family, 'komşular')
  r.expire(start)
  assert.equal(r.snapshot(start).players.length, 8)
  assert.equal(r.snapshot(start).phase, 'playing')
  assert.throws(() => r.act!('Ayşe', { kind: 'profile', city: 'Ankara', family: 'anne' }, start))
})

test('lane changes are adjacent, integer, cooldown-limited and server-authoritative', () => {
  const r = room()
  r.expire(start)
  for (const lane of [8, -1, 1.5, '0', NaN]) {
    assert.throws(() => r.act!('Ayşe', { kind: 'lane', lane }, start))
  }
  r.act!('Ayşe', { kind: 'lane', lane: 0 }, start)
  assert.throws(() => r.act!('Ayşe', { kind: 'lane', lane: 1 }, start + laneCooldown - 1))
  assert.throws(() => r.act!('Ayşe', { kind: 'lane', lane: 2 }, start + laneCooldown))
  r.act!('Ayşe', { kind: 'lane', lane: 1 }, start + laneCooldown)
  assert.equal(self(r).lane, 1)
})

test('gifts are picked up automatically at car contact, independently for each matching car', () => {
  const r = room()
  r.join('Ömer', 0)
  r.expire(start)
  const e = items[0]
  const contact = e.at + eventWindow / 2
  assert.throws(() => r.act!('Ayşe', { kind: 'collect', item: 100 }, start))
  steer(r, e.lane, e.at - 1_000)
  steer(r, e.lane, e.at - 1_000, 'Ömer')
  assert.throws(() => r.act!('Ayşe', { kind: 'collect', item: e.id }, start + e.at))
  r.expire(start + contact - 1)
  assert.deepEqual(self(r).trunk, [], 'the gift has not reached the car before the midpoint')
  r.expire(start + contact)
  assert.deepEqual(self(r).trunk, [e.present])
  assert.deepEqual(r.snapshot(start).players.find(p => p.name === 'Ömer')!.trunk, [e.present])
  r.act!('Ayşe', { kind: 'collect', item: e.id }, start + contact)
  assert.deepEqual(self(r).trunk, [e.present], 'a legacy collect acknowledgement cannot duplicate cargo')
  r.expire(start + contact + 250)
  assert.deepEqual(self(r).trunk, [e.present])
})

test('steering away skips gifts and steering back or tapping after contact cannot recover them', () => {
  const r = room()
  r.expire(start)
  const e = items[0]
  const contact = e.at + eventWindow / 2
  steer(r, e.lane, e.at - 1_000)
  steer(r, (e.lane + 1) % 3, contact - laneCooldown)
  r.expire(start + contact)
  assert.deepEqual(self(r).trunk, [])
  assert.ok(!self(r).seen.includes(e.id))
  steer(r, e.lane, contact + laneCooldown)
  assert.throws(() => r.act!('Ayşe', { kind: 'collect', item: e.id }, start + contact + laneCooldown))
  r.expire(start + e.at + eventWindow)
  assert.deepEqual(self(r).trunk, [])
})

test('full trunks show authoritative object notices without consuming gifts or retrying past contact', () => {
  const r = room()
  for (let i = 0; i < 6; i++) collect(r, i)
  assert.equal(trunkSlots(self(r)), 12)
  assert.throws(() => r.act!('Ayşe', { kind: 'drop', index: 0 }, start + items[5].at + eventWindow / 2), /mola/i)
  collect(r, 6)
  assert.equal(trunkSlots(self(r)), 12)
  const contact = items[6].at + eventWindow / 2
  assert.ok(!self(r).seen.includes(items[6].id))
  assert.deepEqual(self(r).notice, {
    item: items[6].id, message: 'Oyuncak bagaja sığmadı · Molada yer aç', at: contact,
  })
  assert.ok(stopAt(contact))
  for (const index of [-1, 1.5, 100]) {
    assert.throws(() => r.act!('Ayşe', { kind: 'drop', index }, start + contact))
  }
  r.act!('Ayşe', { kind: 'drop', index: 2 }, start + contact + 250)
  assert.throws(() => r.act!('Ayşe', { kind: 'collect', item: items[6].id }, start + contact + 250))
  r.expire(start + contact + 500)
  assert.equal(trunkSlots(self(r)), 8)
  assert.ok(!self(r).seen.includes(items[6].id))
  const rack = room()
  rack.act!('Ayşe', { kind: 'boost', item: 'rack' }, 0)
  for (let i = 0; i < 7; i++) collect(rack, i)
  assert.equal(trunkCapacity(self(rack)), 16)
  assert.equal(trunkSlots(self(rack)), 14)
  collect(rack, 7)
  assert.equal(trunkSlots(self(rack)), 14)
  assert.ok(!self(rack).seen.includes(items[7].id))
})

test('bots obey the same occupied-lane contact and full-trunk pickup rule as humans', () => {
  const state = room().snapshot(start)
  const event = items[0]
  const contact = event.at + eventWindow / 2
  for (const trunk of [[], [4, 4, 4]]) {
    const human = player('Ayşe')
    human.lane = event.lane
    human.trunk = [...trunk]
    const bot = { ...structuredClone(human), name: 'Bilgisayar 4', bot: true }
    rules.tick(human, contact, contact - 250, state)
    rules.tick(bot, contact, contact - 250, state)
    assert.deepEqual(bot.trunk, human.trunk)
    assert.deepEqual(bot.seen, human.seen)
    assert.deepEqual(bot.notice, human.notice)
    assert.equal(human.trunk.length, trunk.length ? 3 : 1)
  }
})

test('roadworks collide automatically once for the occupied lane and can be avoided', () => {
  const r = room()
  r.join('Ömer', 0)
  const hazard = roadEvents.find(e => e.kind === 'roadworks')!
  const hit = start + hazard.at + eventWindow / 2
  steer(r, hazard.lane, hazard.at - 1_000)
  steer(r, (hazard.lane + 1) % 3, hazard.at - 1_000, 'Ömer')
  r.expire(hit)
  assert.equal(self(r).penalties, 3_000)
  assert.equal(r.snapshot(hit).players.find(p => p.name === 'Ömer')!.penalties, 0)
  r.expire(hit + 1_000)
  assert.equal(self(r).penalties, 3_000)
})

test('cargo weight, tea savings and each score component follow the formula', () => {
  const p = player('Ayşe')
  p.trunk = [4, 4, 2, 0, 1]
  assert.equal(trunkSlots(p), 12)
  assert.equal(driveTime(p), 158_000)
  p.boosts = ['rack', 'tea']
  p.penalties = 3_000
  assert.equal(driveTime(p), 151_000)
  p.arrivedAt = driveTime(p)
  assert.deepEqual(scoreBreakdown(p), { presents: 156, wishes: 90, arrival: 99 })
  p.trunk = [0, 0, 0]
  assert.equal(scoreBreakdown(p).wishes, 30)
  assert.equal(arrivalPoints(140_000), 100)
  assert.equal(arrivalPoints(158_000), 92)
  assert.equal(arrivalPoints(240_000), 20)
  p.penalties = 500_000
  assert.equal(driveTime(p), 240_000)
})

test('cars finish at their own computed time and freeze; timeout welcomes everyone', () => {
  const r = room()
  r.expire(start + 200_000)
  const p = self(r)
  assert.equal(r.snapshot(start + 200_000).phase, 'playing')
  assert.equal(p.arrivedAt, driveTime(p))
  assert.ok(p.arrivedAt < 200_000)
  assert.equal(p.score, p.parts.presents + p.parts.wishes + p.parts.arrival)
  assert.throws(() => r.act!('Ayşe', { kind: 'lane', lane: 0 }, start + 200_000), /vard/i)
  r.expire(start + 240_000)
  const state = r.snapshot(start + 240_000)
  assert.equal(state.phase, 'results')
  assert.ok(state.players.every(p => p.arrivedAt > 0))
  const delayed = player('Geç kalan')
  delayed.penalties = 500_000
  rules.tick(delayed, 240_000, 239_750, state)
  assert.equal(delayed.arrivedAt, 240_000)
  assert.equal(delayed.parts.arrival, 20)
})

test('bots drive and collect deterministically without boosts regardless of tick batching', () => {
  const coarse = room()
  const fine = room()
  coarse.expire(start + 110_000)
  for (let at = start; at <= start + 110_000; at += 250) fine.expire(at)
  assert.deepEqual(coarse.snapshot(start + 110_000), fine.snapshot(start + 110_000))
  assert.ok(self(coarse).notice, 'batching also preserves full-trunk notices')
  const bots = coarse.snapshot(start + 110_000).players.filter(p => p.bot)
  assert.ok(bots.every(p => p.trunk.length > 0))
  assert.ok(bots.some(p => p.lane !== 1))
  assert.ok(bots.every(p => p.boosts.length === 0 && p.spent === 0))
})

test('browser helpers share server event windows and bounded elapsed/progress values', () => {
  const r = room()
  assert.equal(elapsedTime(r.snapshot(0)), 0)
  r.expire(start)
  const state = r.snapshot(start + 8_000)
  assert.equal(elapsedTime(state), 8_000)
  assert.equal(elapsedTime({ ...state, now: start + 999_000 }), 240_000)
  assert.equal(progress(self(r), -1), 0)
  assert.equal(progress(self(r), 999_000), 1)
  assert.ok(activeEvents(items[0].at).some(e => e.id === items[0].id))
  assert.ok(!activeEvents(items[0].at + eventWindow).some(e => e.id === items[0].id))
  assert.deepEqual(route.map(p => p.name), ['Münih', 'Viyana', 'Belgrad', 'Sofya', 'Kapıkule', 'Memleket'])
  assert.deepEqual(wishes, [0, 2, 4])
  assert.equal(presents[4].points, 56)
})

test('projected standings converge exactly at every server arrival and name the final winner', () => {
  assert.equal(typeof competition.projectedScore, 'function')
  const r = room()
  r.join('Ömer', 0)
  let arrivals = 0
  for (let elapsed = 0; elapsed <= 240_000; elapsed += 250) {
    r.expire(start + elapsed)
    const state = r.snapshot(start + elapsed)
    for (const p of state.players) {
      const parts = scoreBreakdown(p)
      assert.equal(competition.projectedScore(p),
        parts.presents + parts.wishes + arrivalPoints(p.arrivedAt || driveTime(p)))
      if (p.arrivedAt) { assert.equal(competition.projectedScore(p), p.score); arrivals++ }
    }
    if (state.players.every(p => p.arrivedAt)) {
      const final = state.phase === 'results' ? state.players : [...state.players].sort(rules.rank)
      assert.deepEqual(competition.standings(state.players).map(p => p.name), final.map(p => p.name))
    }
  }
  assert.ok(arrivals > 0)
})

test('live ties use projected arrival time then the same Turkish-name tie-break as final results', () => {
  const drivers = ['Şule', 'Ömer', 'İpek', 'Ayşe'].map(name => player(name))
  drivers[0].boosts = ['tea']
  const live = competition.standings(drivers)
  const final = drivers.map(p => {
    const arrived = { ...p, arrivedAt: driveTime(p) }
    return { ...arrived, score: competition.projectedScore(arrived) }
  }).sort(rules.rank)
  assert.deepEqual(live.map(p => p.name), final.map(p => p.name))
  assert.equal(live[0].name, 'Şule')
})

test('twenty-car depth is signed by projected standing, including ties, without decorative drift', () => {
  const drivers = Array.from({ length: 20 }, (_, i) => player(`Yolcu ${String(i).padStart(2, '0')}`))
  drivers[0].trunk = [4]
  const field = competition.standings(drivers), focus = field[10]
  assert.equal(competition.standingDepth(focus, focus, field), 18)
  for (const [rank, p] of field.entries()) {
    const z = competition.standingDepth(p, focus, field)
    assert.ok(z >= -7 && z <= 30)
    if (rank < 10) assert.ok(z < 18)
    if (rank > 10) assert.ok(z > 18)
  }
  const behind = field[11]
  behind.trunk = [4, 4]
  assert.ok(competition.standingDepth(behind, focus, competition.standings(drivers)) < 18)
})

test('rival narration prioritises own overtakes, recognises neighbour wishes/hazards and rate-limits', () => {
  const before = ['Ayşe', 'Ömer', 'Şule'].map(name => player(name))
  const after = structuredClone(before)
  after[1].trunk = [4]
  after[1].seen = [roadEvents.find(e => e.kind === 'present' && e.present === 4)!.id]
  const changes = competition.rivalChanges(before, after, 'Ayşe')
  assert.equal(changes[0].kind, 'overtaken')
  assert.match(changes[0].text, /Ömer/)
  assert.equal(competition.rivalChanges(after, before, 'Ayşe')[0].kind, 'overtake')
  assert.ok(changes.some(e => e.kind === 'wish'))
  const damaged = structuredClone(after)
  damaged[1].penalties = 3000
  assert.ok(competition.rivalChanges(after, damaged, 'Ayşe').some(e => e.kind === 'roadworks'))
  const feed = competition.rivalFeed()
  assert.equal(feed.update(before, 'Ayşe', 0), undefined)
  assert.equal(feed.update(after, 'Ayşe', 100)?.kind, 'overtaken')
  assert.equal(feed.update(damaged, 'Ayşe', 500), undefined)
  assert.equal(feed.update(damaged, 'Ayşe', 6100, true), undefined, 'own feedback/coaching owns the channel')
  assert.equal(feed.update(damaged, 'Ayşe', 6200)?.kind, 'roadworks')
  assert.equal(feed.update(damaged, 'Ayşe', 12_300), undefined, 'stale messages expire')
})

test('finish uses actual arrival order, then an uncovered welcome, not score order', () => {
  const fast = player('Erken'), winner = player('Hediyeli'), late = player('Son')
  fast.arrivedAt = 150_000
  winner.trunk = [4, 4, 2]
  winner.arrivedAt = 154_000
  const drivers = [winner, fast, late]
  assert.equal(competition.finishPhase(winner, drivers, 154_000), 'finish')
  late.arrivedAt = 160_000
  assert.deepEqual(competition.arrivalOrder(drivers).map(p => p.name), ['Erken', 'Hediyeli', 'Son'])
  assert.equal(competition.finishPhase(winner, drivers, 162_999), 'finish')
  assert.equal(competition.finishPhase(winner, drivers, 163_000), 'welcome')
  assert.notEqual(competition.standings(drivers)[0].name, competition.arrivalOrder(drivers)[0].name)
})

test('queued overtakes cannot advertise an obsolete place after another pass', () => {
  const before = ['Ayşe', 'Ömer', 'Şule'].map(name => player(name))
  const first = structuredClone(before)
  first[1].trunk = [4]
  const later = structuredClone(first)
  later[2].trunk = [4, 4]
  const feed = competition.rivalFeed()
  feed.update(before, 'Ayşe', 0)
  feed.update(first, 'Ayşe', 100, true)
  const event = feed.update(later, 'Ayşe', 200)
  assert.equal(competition.standings(later).findIndex(p => p.name === 'Ayşe'), 2)
  assert.equal(event?.kind, 'overtaken')
  assert.match(event.text, /Ömer/)
  assert.doesNotMatch(event.text, /\d+\.\/\d+/, 'only the live standings sign owns the current place')
  const passing = competition.rivalFeed()
  passing.update(before, 'Ömer', 0)
  passing.update(first, 'Ömer', 100, true)
  const pass = passing.update(later, 'Ömer', 200)
  assert.equal(competition.standings(later).findIndex(p => p.name === 'Ömer'), 1)
  assert.equal(pass?.kind, 'overtake')
  assert.match(pass.text, /Ayşe/)
  assert.doesNotMatch(pass.text, /\d+\.\/\d+/)
})
