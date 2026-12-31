import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { capacity } from '../src/protocol.ts'
import { Playtest } from '../server/play.ts'

const join = (name: string) => JSON.stringify({ type: 'join', name, text: 'join' })
const gift = (coins: number) => JSON.stringify({ type: 'gift', coins, streakId: randomUUID() })

test('a full room cannot assign a new handle or block existing players', () => {
  const play = new Playtest()
  for (let i = 0; i < capacity; i++) play.receive(`id${i}`, join(`guest${i}`), 0)
  assert.throws(() => play.receive('outside', join('late'), 0), /full/i)
  assert.equal(play.self('outside'), null)
  assert.equal(play.receive('id1', gift(3), 0), true)
  assert.equal(play.room.snapshot(0).guests.length, capacity)
})

test('the DJ queue bounds pending turns without awarding rejected coins or consuming streaks', () => {
  const play = new Playtest()
  play.receive('a', join('Mint'), 0)
  for (let i = 0; i < 4; i++) play.receive('a', gift(100), 0)
  const retry = gift(100)
  assert.throws(() => play.receive('a', retry, 0), /queue/i)
  assert.equal(play.room.snapshot(0).guests[0].coins, 400)
  play.room.expire(15_000)
  assert.ok(play.receive('a', retry, 15_000))
  assert.equal(play.room.snapshot(15_000).queue.length, 3)
})

test('burst allowance recovers, but completed streak history stays bounded for the run', () => {
  const play = new Playtest()
  play.receive('a', join('Mint'), 0)
  for (let i = 0; i < 1024; i++) play.receive('a', gift(50), i * 1000)
  assert.throws(() => play.receive('a', gift(50), 2_000_000), /gift limit/i)
  assert.equal(play.room.snapshot(2_000_000).guests[0].coins, 1024 * 50)
})
