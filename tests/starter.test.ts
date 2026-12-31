import assert from 'node:assert/strict'
import test from 'node:test'
import starter from '../templates/starter/server.ts'

test('the meter counts finished pulses, shares progress and dims without losing points', () => {
  const room = starter.createRoom('studio')
  const gift = { type: 'gift', name: 'Glow', coins: 12, final: true, streakId: 'one' } as const
  assert.equal(room.receive({ ...gift, final: false }, 1), false)
  assert.equal(room.size, 0)
  room.receive(gift, 10)
  assert.equal(room.receive({ ...gift, name: 'GLOW' }, 12), false)
  room.receive({ ...gift, name: 'Ray', coins: 3 }, 20)
  assert.equal(room.nextDeadline(), 1020)
  assert.equal(room.expire(1010), false)
  assert.equal(room.expire(1020), true)
  const state = room.snapshot(1020)
  assert.equal(state.litUntil, 0)
  assert.equal(state.total, 6)
  assert.deepEqual(state.scores, { Glow: 5, Ray: 1 })
})
