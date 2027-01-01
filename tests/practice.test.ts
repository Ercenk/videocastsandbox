import test from 'node:test'
import assert from 'node:assert/strict'
import { createPractice, nextGuidance } from '../src/practice.ts'
import { roadEvents } from '../games/sila-yolu/shared.ts'
import { guests } from '../games/iftar-sofrasi/shared.ts'

test('Bayram practice requires the actual two greetings and sweet tray without a shared round', () => {
  const practice = createPractice('bayram', 0)
  assert.equal(practice.state.round, 0)
  assert.equal(practice.act({ kind: 'complete' }, 0), false)
  assert.equal(practice.act({ kind: 'visit', home: 0 }, 0), true)
  practice.tick(1000)
  assert.equal(practice.act({ kind: 'greet', gesture: 'tap' }, 1000), true)
  assert.equal(practice.act({ kind: 'greet', gesture: 'tap' }, 2000), false)
  practice.tick(5000)
  assert.equal(practice.act({ kind: 'greet', gesture: 'tap' }, 5000), true)
  assert.equal(practice.act({ kind: 'complete' }, 5000), false)
  practice.tick(8000)
  assert.equal(practice.act({ kind: 'complete' }, 8000), true)
  assert.equal(practice.done, true)
  assert.equal(practice.state.players[0].visits.length, 1)
  assert.deepEqual(practice.state.totals, {})
})

test('Sıla practice shows a drive-through gift before teaching avoidance of roadworks', () => {
  const practice = createPractice('sila', 0)
  const gift = roadEvents.filter(event => event.kind === 'present').find(event => event.lane !== 1)!
  const hazard = roadEvents.find(event => event.kind === 'roadworks' && event.lane === gift.lane && event.at > gift.at)!
  assert.equal(practice.state.now, gift.at, 'the gift is already visible while the player reads')
  assert.equal(practice.act({ kind: 'collect', item: gift.id }, 0), false)
  assert.equal(practice.act({ kind: 'lane', lane: gift.lane }, 0), true)
  practice.tick(500)
  assert.deepEqual(practice.state.players[0].trunk, [], 'approach remains visible before contact')
  practice.tick(2000)
  assert.equal(practice.done, false)
  assert.deepEqual(practice.state.players[0].trunk, [gift.present])
  practice.tick(3000)
  assert.equal(practice.state.now, hazard.at)
  assert.match(practice.guidance()!.text, /Yol çalışması/)
  practice.tick(60_000)
  assert.equal(practice.state.now, hazard.at, 'roadworks wait while the player reads')
  assert.equal(practice.act({ kind: 'lane', lane: 1 }, 60_000), true)
  practice.tick(62_000)
  assert.equal(practice.done, true)
  assert.equal(practice.state.players[0].penalties, 0)
})

test('İftar practice teaches all four courses, serving and a seated guest, with no expiring reading window', () => {
  const practice = createPractice('iftar', 0)
  let now = 0
  for (const [dish, seconds] of [[0, 10], [2, 15], [4, 20], [6, 30]]) {
    assert.equal(practice.act({ kind: 'cook', dish, stove: 0 }, now), true)
    practice.tick(now += seconds * 200)
    assert.equal(practice.act({ kind: 'serve', stove: 0 }, now), true)
  }
  assert.deepEqual(practice.state.players[0].courses, [1, 1, 1, 1])
  practice.tick(now += 60_000)
  const elapsed = practice.state.now - practice.state.starts
  const index = guests.findIndex(g => elapsed >= g.at && elapsed < g.until)
  assert.ok(index >= 0)
  assert.match(nextGuidance(practice.state, 'Sen')!.selector, /guest-target/)
  assert.equal(practice.act({ kind: 'seat', guest: index }, now), true)
  assert.equal(practice.done, true)
  assert.equal(practice.state.players[0].guests.length, 1)
})

test('practice reading pauses before the first greeting and guidance never asks for an early second input', () => {
  const practice = createPractice('bayram', 0)
  practice.act({ kind: 'visit', home: 0 }, 0)
  practice.tick(60_000)
  assert.equal(practice.state.now, 1000)
  practice.act({ kind: 'greet', gesture: 'tap' }, 60_000)
  assert.equal(nextGuidance(practice.state, 'Sen')?.wait, true)
  practice.tick(64_000)
  assert.equal(nextGuidance(practice.state, 'Sen')?.wait, false)
  assert.equal(practice.act({ kind: 'greet', gesture: 'up' }, 64_000), false)
  assert.equal(practice.act({ kind: 'greet', gesture: 'tap' }, 64_000), true)
})

test('cooking guidance balances cooked and currently cooking courses and prioritizes ready pots', () => {
  const practice = createPractice('iftar', 0)
  practice.act({ kind: 'cook', dish: 0, stove: 0 }, 0)
  assert.match(nextGuidance(practice.state, 'Sen')!.selector, /data-dish="2"/)
  practice.act({ kind: 'cook', dish: 2, stove: 1 }, 0)
  assert.equal(nextGuidance(practice.state, 'Sen')?.wait, true)
  practice.tick(2000)
  assert.match(nextGuidance(practice.state, 'Sen')!.selector, /data-stove="0"/)
})
