import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as endings from '../src/seasonal-ending.ts'
import { seasonalPlayer } from '../src/seasonal.ts'

test('ending mood uses the authoritative last thirty seconds, never a lobby or completed timer', () => {
  assert.equal(typeof endings.endingMoment, 'function')
  assert.equal(endings.endingMoment('playing', 149_999, 180_000), false)
  assert.equal(endings.endingMoment('playing', 150_000, 180_000), true)
  assert.equal(endings.endingMoment('playing', 180_000, 180_000), false)
  assert.equal(endings.endingMoment('waiting', 150_000, 180_000), false)
  assert.equal(endings.endingMoment('results', 180_000, 180_000), false)
})

test('the brief reveal waits for homecoming, opens last to first, and skips immediately', () => {
  assert.equal(typeof endings.revealState, 'function')
  assert.deepEqual(endings.revealState('iftar', 12, 4_199), { active: false, revealed: 0 })
  assert.deepEqual(endings.revealState('iftar', 12, 4_200), { active: true, revealed: 1 })
  assert.deepEqual(endings.revealState('iftar', 12, 5_400), { active: true, revealed: 7 })
  assert.deepEqual(endings.revealState('iftar', 12, 6_600), { active: false, revealed: 12 })
  assert.deepEqual(endings.revealState('sila', 20, 3_000, true), { active: false, revealed: 20 })
  assert.deepEqual(endings.revealState('bayram', 6, 0, false, true), { active: false, revealed: 6 })
})

test('round reports use the actual next-rival metric and the completed round, including ties', () => {
  assert.equal(typeof endings.roundReport, 'function')
  const me = seasonalPlayer('Ömer'), rival = seasonalPlayer('İpek')
  me.visits = [0]; me.sweets = 3; me.last = 20_000
  rival.visits = [0, 1]; rival.sweets = 2; rival.last = 35_000
  let report = endings.roundReport('bayram', [me, rival], me.name)
  assert.ok(report)
  assert.equal(report.gap, 'İpek · 1 ziyaret önde')
  assert.match(report.tip, /15 kapı/)
  rival.visits = [0]; rival.sweets = 4
  assert.equal(endings.roundReport('bayram', [me, rival], me.name)?.gap, 'İpek · 1 şeker önde')
  rival.sweets = 3; rival.last = 18_000
  assert.match(endings.roundReport('bayram', [me, rival], me.name)?.gap ?? '', /2 sn/)
  me.courses = [1, 1, 0, 1]
  report = endings.roundReport('iftar', [me], me.name)
  assert.ok(report)
  assert.match(report.tip, /Tatlı/)
  me.courses = [1, 1, 1, 1]
  assert.match(endings.roundReport('iftar', [me], me.name)?.tip ?? '', /2 boş/)
  me.penalties = 6_000
  assert.match(endings.roundReport('sila', [me], me.name)?.tip ?? '', /6 sn/)
  assert.equal(endings.roundReport('bayram', [seasonalPlayer('Ayşe'), seasonalPlayer('Ömer')], 'Ayşe')?.gap, 'Ziyaretler ve şekerler eşit')
  assert.equal(endings.roundReport('iftar', [me], 'İzleyici'), undefined)
})
