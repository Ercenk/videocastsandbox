import assert from 'node:assert/strict'
import { test } from 'node:test'
import { seasonalPlayer } from '../src/seasonal.ts'
import { competitionEvents, competitionView, standingGap } from '../src/seasonal-competition.ts'
import { rules as bayram } from '../games/bayram-ziyareti/server.ts'
import iftar from '../games/iftar-sofrasi/server.ts'
import { compareStanding as compareSila } from '../games/sila-yolu/shared.ts'

test('live Bayram places and visit/sweet gaps use the exact final comparator without changing the input', () => {
  const players = ['Ayşe', 'Ömer', 'Şule', 'İpek'].map(name => seasonalPlayer(name))
  players[0].visits = [0]; players[0].sweets = 3; players[0].last = 30_000
  players[1].visits = [0, 1]; players[1].sweets = 2; players[1].last = 35_000
  players[2].visits = [0]; players[2].sweets = 4; players[2].last = 40_000
  players[3].visits = [0]; players[3].sweets = 3; players[3].last = 25_000
  const view = competitionView('bayram', players, 'Ayşe')
  assert.deepEqual(view.field.map(p => p.name), [...players].sort(bayram.rank).map(p => p.name))
  assert.equal(view.rank, 4)
  assert.equal(view.ahead?.name, 'İpek')
  assert.deepEqual(standingGap('bayram', players[1], players[0]), { value: 1, unit: 'ziyaret' })
  assert.deepEqual(standingGap('bayram', players[2], players[0]), { value: 1, unit: 'şeker' })
  assert.deepEqual(players.map(p => p.name), ['Ayşe', 'Ömer', 'Şule', 'İpek'])
})

test('live İftar places retain the final guest-time and stable exact-tie order at full capacity', () => {
  const room = iftar.createRoom('studio')
  const players = Array.from({ length: 12 }, (_, i) => seasonalPlayer(`Komşu ${i + 1}`))
  players[8].score = players[4].score = 125
  players[8].last = 65_000; players[4].last = 70_000
  const view = competitionView('iftar', players, players[4].name)
  assert.equal(view.rank, 2)
  assert.equal(view.ahead?.name, players[8].name)
  assert.equal(view.behind?.name, players[0].name)
  assert.deepEqual(standingGap('iftar', players[8], players[4]), { value: 0, unit: 'puan' })
  // Produce the same figures through real actions for a final-room ordering check.
  room.join('Ayşe', 0); room.join('Ömer', 0); room.expire(10_000)
  room.act!('Ömer', { kind: 'cook', dish: 0, stove: 0 }, 10_000)
  room.act!('Ayşe', { kind: 'cook', dish: 0, stove: 0 }, 10_000)
  room.act!('Ömer', { kind: 'serve', stove: 0 }, 20_000)
  room.act!('Ayşe', { kind: 'serve', stove: 0 }, 20_000)
  const live = competitionView('iftar', room.snapshot(20_000).players, 'Ayşe')
  room.expire(190_000)
  const final = competitionView('iftar', room.snapshot(190_000).players, 'Ayşe')
  assert.deepEqual(final.field.map(p => p.name), room.snapshot(190_000).players.map(p => p.name))
  assert.equal(live.field.filter(p => !p.bot)[0].name, final.field.filter(p => !p.bot)[0].name)
})

test('all games begin neutrally instead of advertising an arbitrary tied leader', () => {
  const players = ['Ömer', 'Ayşe'].map(name => seasonalPlayer(name))
  for (const kind of ['bayram', 'iftar', 'sila'] as const) {
    assert.equal(competitionView(kind, players, 'Ömer').neutral, true)
  }
  players[0].trunk = [4]
  const view = competitionView('sila', players, 'Ömer')
  assert.equal(view.neutral, false)
  assert.deepEqual(view.field, [...players].sort((a, b) => compareSila(a, b, true)))
})

test('Bayram and İftar narration prioritises real overtakes and only describes nearby completed actions', () => {
  const before = ['Ayşe', 'Ömer', 'Şule', 'İpek', 'Deniz', 'Ece'].map(name => seasonalPlayer(name))
  const after = structuredClone(before)
  after[1].visits = [0]; after[1].sweets = 3
  const visits = competitionEvents('bayram', before, after, 'Ayşe')
  assert.equal(visits[0].kind, 'overtaken')
  assert.match(visits[0].text, /Ömer/)
  assert.ok(visits.some(e => e.kind === 'visit' && e.text.includes('1 ziyaret')))
  assert.ok(visits.every(e => !/\d+\.\/\d+/.test(e.text)), 'queued messages must not carry a stale place')
  const served = structuredClone(before)
  served[1].courses = [1, 1, 1, 1]; served[1].score = 95
  assert.ok(competitionEvents('iftar', before, served, 'Ayşe').some(e => e.kind === 'set'))
  const seated = structuredClone(served)
  seated[1].guests = [0]; seated[1].score += 15
  assert.ok(competitionEvents('iftar', served, seated, 'Ayşe').some(e => e.kind === 'guest'))
  const far = structuredClone(before)
  far[5].dishes = [0]
  assert.equal(competitionEvents('iftar', before, far, 'Ayşe').length, 0)
})
