import assert from 'node:assert/strict'
import test from 'node:test'
import bayram from '../games/bayram-ziyareti/server.ts'
import sila from '../games/sila-yolu/server.ts'
import iftar from '../games/iftar-sofrasi/server.ts'
import { skilledRun } from './seasonal-scripts.ts'

test('Bayram bots are repeatable, varied 7–13-visit neighbours, not perfect sixteen-door opponents', () => {
  function run(jump: boolean) {
    const room = bayram.createRoom('studio')
    room.join('Ayşe', 0); room.expire(10_000)
    if (jump) room.expire(190_000)
    else for (let now = 10_250; now <= 190_000; now += 250) room.expire(now)
    return room.snapshot(190_000).players.filter(p => p.bot).map(p => [p.visits.length, p.sweets])
  }
  const normal = run(false)
  assert.deepEqual(normal, run(true), 'clock catch-up must not change bot outcomes')
  assert.ok(normal.every(([visits]) => visits >= 7 && visits <= 13))
  assert.ok(new Set(normal.map(([visits]) => visits)).size >= 3)
  assert.ok(normal.some(([visits, sweets]) => sweets < visits * 3), 'some greetings should be less than perfect')
})

test('computer neighbours choose different first doors instead of crowding the same house', () => {
  const room = bayram.createRoom('studio')
  room.join('Ayşe', 0); room.expire(10_250)
  assert.ok(new Set(room.snapshot(10_250).players.filter(p => p.bot).map(p => p.home)).size >= 4)
})

test('computer drivers have varied non-optimal cargo plans, leaving room for human mistakes', () => {
  const room = sila.createRoom('studio')
  room.join('Ayşe', 0); room.expire(10_000); room.expire(250_000)
  const scores = room.snapshot(250_000).players.filter(p => p.bot).map(p => p.score)
  assert.ok(Math.max(...scores) <= 310)
  assert.ok(new Set(scores).size >= 4)
  assert.ok(Math.max(...scores) - Math.min(...scores) >= 35)
})

test('computer cooks prepare different sized menus rather than all chasing the same high score', () => {
  const room = iftar.createRoom('studio')
  room.join('Ayşe', 0); room.expire(10_000); room.expire(250_000)
  const scores = room.snapshot(250_000).players.filter(p => p.bot).map(p => p.score)
  assert.ok(Math.max(...scores) <= 400)
  assert.ok(new Set(scores).size >= 4)
  assert.ok(Math.max(...scores) - Math.min(...scores) >= 75)
})

test('a legal fourteen-door Bayram run beats every computer without a boost', () => {
  const state = skilledRun('bayram')
  assert.equal(state.players[0].name, 'Ayşe')
  assert.equal(state.players[0].visits.length, 14)
})

test('legal driving and cooking schedules beat computers and witness the advertised cooking goals', () => {
  for (const [kind, boost] of [['sila', false], ['iftar', false], ['iftar', true]] as const) {
    const state = skilledRun(kind, boost)
    assert.equal(state.players[0].name, 'Ayşe')
    if (kind === 'iftar') assert.equal(state.players[0].score, boost ? 565 : 450, 'advertised cooking goals have a legal positive-reaction witness')
  }
})

test('cooking and driving bots vary deterministically and stay below unsupported scoring bounds', () => {
  for (const [game, bound] of [[sila, 338], [iftar, 580]] as const) {
    const room = game.createRoom('studio')
    room.join('Ayşe', 0); room.expire(10_000); room.expire(250_000)
    const bots = room.snapshot(250_000).players.filter(p => p.bot)
    assert.ok(bots.every(p => p.score > 0 && p.score < bound))
    assert.ok(new Set(bots.map(p => p.score)).size >= 2)
  }
})
