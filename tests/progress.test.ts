import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as progress from '../src/seasonal-progress.ts'
import { seasonalPlayer, type SeasonalState } from '../src/seasonal.ts'
import iftar from '../games/iftar-sofrasi/server.ts'

function memory() {
  const data = new Map<string, string>()
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) }, data }
}
function result(starts = 10_000): SeasonalState {
  const players = [seasonalPlayer('Ayşe'), seasonalPlayer('Ömer')]
  players[0].visits = [0]; players[0].sweets = 3; players[0].last = 10_000
  return { type: 'state', kind: 'bayram', phase: 'results', starts, ends: starts + 180_000, now: starts + 180_000,
    resultsAt: starts + 180_000, next: 0, round: 1, room: 'sample-room', players, queue: [], count: 2, feed: [], street: 0, totals: {} }
}

test('device records persist without inventing a first improvement or repeating a series win', () => {
  assert.equal(typeof progress.createProgress, 'function')
  const storage = memory(), errors: string[] = []
  const store = progress.createProgress(storage, message => errors.push(message))
  const state = result()
  const first = store.record(state, 'Ayşe')
  assert.ok(first); assert.equal(first.first, true); assert.equal(first.improved, false)
  assert.deepEqual(first.series, [{ name: 'Ayşe', wins: 1 }, { name: 'Ömer', wins: 0 }])
  const reload = progress.createProgress(storage, message => errors.push(message))
  assert.deepEqual(reload.record(state, 'Ayşe')?.series, first.series)
  const next = result(210_000); next.players[0].visits = [0, 1]; next.players[0].sweets = 6
  const second = reload.record(next, 'Ayşe')
  assert.ok(second); assert.equal(second.improved, true); assert.equal(second.best.visits, 2)
  assert.equal(second.series[0].wins, 2)
  assert.equal(progress.createProgress(storage, message => errors.push(message)).record(state, 'Ayşe')?.series[0].wins, 2, 'an old tab cannot count an old round again')
  assert.deepEqual(errors, [])
  assert.equal(JSON.stringify([...storage.data]).includes('İstanbul'), false, 'do not persist profiles or complete protocol snapshots')
})

test('records isolate profiles, games and rooms; equal human results do not invent a series winner', () => {
  assert.equal(typeof progress.createProgress, 'function')
  const storage = memory(), store = progress.createProgress(storage, assert.fail)
  const state = result(); state.players[0].visits = []; state.players[0].sweets = state.players[0].last = 0
  assert.deepEqual(store.record(state, 'Ayşe')?.series.map(p => p.wins), [0, 0])
  const other = result(210_000); other.room = 'other-room'
  assert.equal(store.record(other, 'Ayşe')?.series[0].wins, 1)
  const independent = progress.createProgress(memory(), assert.fail)
  assert.equal(independent.record(other, 'Ayşe')?.first, true)
  assert.equal(store.record({ ...other, phase: 'playing' }, 'Ayşe'), undefined)
  assert.equal(store.record(other, 'İzleyici'), undefined)
  const iftar = result(410_000); iftar.kind = 'iftar'
  assert.equal(store.record(iftar, 'Ayşe')?.first, true)
})

test('next goals improve the real comparator and stop rather than advertising an unproved perfect score', () => {
  assert.equal(typeof progress.nextGoal, 'function')
  const mark = { score: 0, visits: 7, sweets: 21, last: 90_000, arrival: 0, boosts: [] as string[] }
  assert.equal(progress.nextGoal('bayram', mark), '8 ziyaret')
  assert.equal(progress.nextGoal('bayram', { ...mark, visits: 16, sweets: 54 }), '16 ziyaret · 55 şeker')
  assert.match(progress.nextGoal('bayram', { ...mark, visits: 16, sweets: 57, last: 172_000 }), /eşitle/)
  assert.equal(progress.nextGoal('sila', { ...mark, score: 325 }), '326 puan')
  assert.match(progress.nextGoal('sila', { ...mark, score: 338 }), /eşitle/)
  assert.equal(progress.nextGoal('sila', { ...mark, score: 338, boosts: ['rack'] }), '339 puan')
  assert.match(progress.nextGoal('iftar', { ...mark, score: 575 }), /eşitle/)
  assert.equal(progress.nextGoal('iftar', { ...mark, score: 560, boosts: ['stove'] }), '565 puan')
  assert.match(progress.nextGoal('iftar', { ...mark, score: 565, boosts: ['stove'] }), /eşitle/)
})

test('storage refusal and corrupt history are explicit, not success-shaped record fallbacks', () => {
  assert.equal(typeof progress.createProgress, 'function')
  const errors: string[] = []
  const denied = progress.createProgress({ getItem: () => { throw new Error('denied') }, setItem: assert.fail }, message => errors.push(message))
  assert.equal(denied.record(result(), 'Ayşe'), undefined)
  assert.equal(errors.length, 1); assert.match(errors[0], /kaydedilemiyor/)
  const storage = memory()
  storage.setItem('seasonal-best-v1:bayram', '{"mark":{"score":"not a number"}}')
  const corrupt = progress.createProgress(storage, message => errors.push(message))
  assert.equal(corrupt.record(result(), 'Ayşe'), undefined)
  assert.match(errors.at(-1)!, /okunamadı/)
  assert.equal(storage.getItem('seasonal-best-v1:bayram'), '{"mark":{"score":"not a number"}}', 'do not silently wipe an unreadable record')
  const full = progress.createProgress({ getItem: () => null, setItem: () => { throw new Error('full') } }, message => errors.push(message))
  assert.equal(full.record(result(), 'Ayşe'), undefined)
  assert.match(errors.at(-1)!, /kaydedilemiyor/)
})

test('all games retain the best real result, including their time tie-break, after a worse round', () => {
  for (const kind of ['bayram', 'iftar', 'sila'] as const) {
    const store = progress.createProgress(memory(), assert.fail)
    const first = result(); first.kind = kind
    first.players[0].score = 100; first.players[0].last = first.players[0].arrivedAt = 90_000
    store.record(first, 'Ayşe')
    const faster = structuredClone(first); faster.starts += 200_000
    faster.players[0].last = faster.players[0].arrivedAt = 89_000
    const improved = store.record(faster, 'Ayşe')
    assert.ok(improved); assert.equal(improved.improved, true, `${kind}: the real time tie-break is an improvement`)
    const worse = result(410_000); worse.kind = kind
    worse.players[0].score = 0; worse.players[0].visits = []; worse.players[0].sweets = 0
    const retained = store.record(worse, 'Ayşe')
    assert.ok(retained); assert.deepEqual(retained.best, improved.best)
    assert.equal(retained.improved, false, 'a worse round never gets a new-record celebration')
  }
})

test('a real cooled-dish half-point record reloads and remains a usable best', () => {
  const room = iftar.createRoom('studio')
  room.join('Ayşe', 0); room.expire(10_000)
  room.act!('Ayşe', { kind: 'cook', dish: 2, stove: 0 }, 10_000)
  room.act!('Ayşe', { kind: 'serve', stove: 0 }, 35_000)
  room.expire(190_000)
  const state = { ...room.snapshot(190_000), room: 'cooled-kitchen' }
  const storage = memory(), first = progress.createProgress(storage, assert.fail).record(state, 'Ayşe')
  assert.ok(first); assert.equal(first.best.score, 7.5)
  const restored = progress.createProgress(storage, assert.fail).record(state, 'Ayşe')
  assert.deepEqual(restored, first)
})
