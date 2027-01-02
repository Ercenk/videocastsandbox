import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { RecordStore, initializeRecords } from '../server/records.ts'
import { recordPeriods, type ListedResult } from '../src/seasonal-records.ts'
import { seasonalGames, skilledActions } from './seasonal-scripts.ts'
import { Playtest } from '../server/play.ts'
import { RoomDirectory } from '../server/sessions.ts'
import type { SeasonalState } from '../src/seasonal.ts'

const monday = Date.parse('2027-01-04T00:00:00+03:00')
const entry = (name = 'Ayşe', score = 100): ListedResult => ({
  game: 'sila-yolu', name, score, elapsed: 150_000, boosted: false, finished: monday + 1000,
})
function fixture() {
  const directory = mkdtempSync(join(process.cwd(), '.records-test-'))
  const path = join(directory, 'records.json')
  initializeRecords(path)
  return { path, clean: () => rmSync(directory, { recursive: true, force: true }) }
}

test('saved names are structural data independent of current and legacy join word lists', t => {
  t.mock.method(Date, 'now', () => monday + 1000)
  const f = fixture()
  try {
    const original = JSON.stringify({ version: 1, entries: [entry('fck'), entry('bitch'), entry('Bayram Kaya')] })
    writeFileSync(f.path, original)
    const store = new RecordStore(f.path)
    try {
      assert.equal(store.view('sila-yolu', monday + 1000).available, true)
      assert.equal(readFileSync(f.path, 'utf8'), original)
      assert.equal(store.record([entry('Adam.Kara'), entry('Yusuf Uçkan'), entry('s1ktir')], monday + 1000), true)
      const reopened = new RecordStore(f.path)
      try { assert.equal(reopened.view('sila-yolu', monday + 1000).daily.unboosted.total, 6) }
      finally { reopened.stop() }
    } finally { store.stop() }
  } finally { f.clean() }
})

test('host removal leaves finished records unchanged and the other participant in results', t => {
  t.mock.method(Date, 'now', () => monday + 1000)
  const f = fixture(), store = new RecordStore(f.path)
  try {
    const party = new Playtest(seasonalGames.iftar)
    party.room.setRecords!(store)
    for (const [id, name] of [['a', 'Ayşe'], ['b', 'Ömer']]) {
      party.receive(id, JSON.stringify({ type: 'join', name, text: 'katıl', listing: true }), monday + 1000)
    }
    party.room.expire(monday + 11_000)
    const ends = party.room.snapshot(monday + 11_000).ends
    party.room.expire(ends)
    const original = readFileSync(f.path, 'utf8')
    assert.equal(JSON.parse(original).entries.length, 2)
    party.remove('a', ends + 1)
    assert.equal(readFileSync(f.path, 'utf8'), original)
    assert.equal(party.self('b'), 'Ömer')
    assert.equal(party.room.snapshot(ends + 1).phase, 'results')
  } finally { store.stop(); f.clean() }
})

test('initialization is idempotent and preserves existing valid and corrupt files byte-for-byte', () => {
  const f = fixture()
  try {
    const fresh = join(f.path, '..', 'fresh.json')
    assert.equal(initializeRecords(fresh), 'created')
    const original = readFileSync(fresh)
    assert.equal(initializeRecords(fresh), 'existing')
    assert.deepEqual(readFileSync(fresh), original)
    const corrupt = Buffer.from([0, 255, 123, 98, 114, 111, 107, 101, 110])
    writeFileSync(fresh, corrupt)
    assert.equal(initializeRecords(fresh), 'existing')
    assert.deepEqual(readFileSync(fresh), corrupt)
    assert.throws(() => initializeRecords(join(fresh, 'missing.json')), /ENOTDIR|ENOENT/)
    assert.throws(() => initializeRecords(join(f.path, '..')), /EEXIST|EISDIR/)
  } finally { f.clean() }
})

test('operator init command distinguishes creation, existing unchanged data and actual failure', () => {
  const f = fixture()
  const run = (path: string) => spawnSync(process.execPath, [join(process.cwd(), 'server', 'records.ts'), 'init', path], { encoding: 'utf8' })
  try {
    const fresh = join(f.path, '..', 'command.json')
    const created = run(fresh)
    assert.equal(created.status, 0, created.stderr)
    assert.match(created.stdout, /created/i)
    const original = readFileSync(fresh)
    const existing = run(fresh)
    assert.equal(existing.status, 0, existing.stderr)
    assert.match(existing.stdout, /existing.*unchanged.*health.*not checked/i)
    assert.deepEqual(readFileSync(fresh), original)
    writeFileSync(fresh, '{broken')
    const corrupt = run(fresh)
    assert.equal(corrupt.status, 0, corrupt.stderr)
    assert.match(corrupt.stdout, /existing.*unchanged.*health.*not checked/i)
    assert.equal(readFileSync(fresh, 'utf8'), '{broken')
    const failed = run(join(fresh, 'missing.json'))
    assert.equal(failed.status, 1)
    assert.match(failed.stderr, /initialization failed/i)
    assert.doesNotMatch(failed.stdout, /created|existing/i)
    assert.equal(readFileSync(fresh, 'utf8'), '{broken')
  } finally { f.clean() }
})

test('Türkiye periods switch exactly at midnight and Monday, independently of the machine timezone', () => {
  const before = recordPeriods(monday - 1), after = recordPeriods(monday)
  assert.equal(before.day, '2027-01-03')
  assert.equal(before.week, '2026-12-28')
  assert.equal(after.day, '2027-01-04')
  assert.equal(after.week, '2027-01-04')
  assert.equal(after.dayEnds, monday + 86_400_000)
  assert.equal(after.weekEnds, monday + 7 * 86_400_000)
})

test('weekly expiry deletes old rows without viewers or active rooms', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: monday - 1000 })
  const f = fixture(), store = new RecordStore(f.path, 1)
  try {
    assert.equal(store.record([{ ...entry(), finished: monday - 1000 }], monday - 1000), true)
    assert.equal(JSON.parse(readFileSync(f.path, 'utf8')).entries.length, 1)
    assert.equal(store.record([{ ...entry('Cem'), finished: monday - 1000 }], monday - 1000), false)
    t.mock.timers.tick(1001)
    assert.equal(JSON.parse(readFileSync(f.path, 'utf8')).entries.length, 0)
  } finally { store.stop(); f.clean() }
})

test('startup deletes expired weekly rows even before any player views a board', t => {
  t.mock.timers.enable({ apis: ['Date'], now: monday + 1000 })
  const f = fixture()
  try {
    writeFileSync(f.path, JSON.stringify({ version: 1, entries: [{ ...entry(), finished: monday - 1 }] }))
    const store = new RecordStore(f.path)
    store.stop()
    assert.equal(JSON.parse(readFileSync(f.path, 'utf8')).entries.length, 0)
  } finally { f.clean() }
})

test('finished records persist with one best per unverified name/day/category and exact time tie-break', () => {
  const f = fixture()
  try {
    const store = new RecordStore(f.path)
    store.record([entry(), entry('Ömer'), { ...entry('Ayşe', 90), elapsed: 140_000 }], monday + 2000)
    store.record([{ ...entry('ayşe'), elapsed: 149_000 }, { ...entry('Ayşe', 200), boosted: true }], monday + 2000)
    const reopened = new RecordStore(f.path).view('sila-yolu', monday + 2000, ['ayşe'])
    assert(reopened.available)
    assert.equal(reopened.daily.unboosted.total, 2)
    assert.equal(reopened.daily.unboosted.rows[0].name, 'ayşe')
    assert.equal(reopened.daily.boosted.rows[0].score, 200)
    const saved = JSON.parse(readFileSync(f.path, 'utf8'))
    assert.equal(saved.entries.length, 3)
    for (const value of saved.entries) assert.deepEqual(Object.keys(value).sort(),
      ['boosted', 'elapsed', 'finished', 'game', 'name', 'score'].sort())
  } finally { f.clean() }
})

test('daily and weekly boards retain actual Bayram/İftar comparators including fractional scores', () => {
  const f = fixture()
  try {
    const store = new RecordStore(f.path)
    store.record([
      { ...entry('Ayşe', 8), game: 'bayram-ziyareti', sweets: 30, elapsed: 100_000 },
      { ...entry('Ömer', 8), game: 'bayram-ziyareti', sweets: 31, elapsed: 110_000 },
      { ...entry('Ayşe', 7.5), game: 'iftar-sofrasi', elapsed: null },
      { ...entry('Ömer', 7.5), game: 'iftar-sofrasi', elapsed: 120_000 },
    ], monday + 2000)
    assert.equal(store.view('bayram-ziyareti', monday + 2000).weekly.unboosted.rows[0].name, 'Ömer')
    assert.equal(store.view('iftar-sofrasi', monday + 2000).daily.unboosted.rows[0].name, 'Ömer')
    store.record([{ ...entry('Ayşe', 120), finished: monday + 86_400_000 }], monday + 86_400_001)
    assert.equal(store.view('sila-yolu', monday + 86_400_001).daily.unboosted.total, 1)
    assert.equal(store.view('sila-yolu', monday + 86_400_001).weekly.unboosted.rows[0].score, 120)
    assert.equal(store.view('sila-yolu', monday + 7 * 86_400_000).weekly.unboosted.total, 0)
    assert.equal(JSON.parse(readFileSync(f.path, 'utf8')).entries.length, 0)
  } finally { f.clean() }
})

test('missing, corrupt and oversized stores remain explicitly unavailable without stopping games or overwriting data', () => {
  const f = fixture()
  try {
    const missing = new RecordStore(join(f.path, 'missing'))
    assert.equal(missing.view('sila-yolu', monday).available, false)
    assert.equal(missing.record([entry()], monday + 2000), false)
    writeFileSync(f.path, '{broken')
    const corrupt = new RecordStore(f.path)
    assert.equal(corrupt.view('sila-yolu', monday).available, false)
    assert.equal(corrupt.record([entry()], monday + 2000), false)
    assert.equal(readFileSync(f.path, 'utf8'), '{broken')
    writeFileSync(f.path, ' '.repeat(1_048_577))
    assert.equal(new RecordStore(f.path).view('sila-yolu', monday).available, false)
  } finally { f.clean() }
})

test('bounded stores reject invalid name structure and unsupported fields, preserve data and allow operator deletion', () => {
  const f = fixture()
  try {
    const store = new RecordStore(f.path, 2)
    assert.equal(store.record([entry('Ömer'), entry('Ayşe')], monday + 2000), true)
    assert.equal(store.record([entry('Cem')], monday + 2000), false)
    assert.equal(store.view('sila-yolu', monday + 2000).available, false, 'a failed write is not disguised by the next snapshot')
    assert.equal(new RecordStore(f.path).view('sila-yolu', monday + 2000).daily.unboosted.total, 2)
    const safe = new RecordStore(f.path)
    assert.equal(safe.record([entry('<invalid>')], monday + 2000), false)
    assert.equal(safe.record([{ ...entry(), email: 'private@example.test' } as ListedResult], monday + 2000), false)
    assert.equal(new RecordStore(f.path).remove('sila-yolu', 'Ömer'), true)
    assert.equal(new RecordStore(f.path).view('sila-yolu', monday + 2000).daily.unboosted.total, 1)
    assert.equal(store.view('sila-yolu', monday + 2000).available, true, 'an explicit operator repair changes the file and restores availability')
    const original = readFileSync(f.path, 'utf8')
    assert.equal(initializeRecords(f.path), 'existing')
    assert.equal(readFileSync(f.path, 'utf8'), original)
  } finally { f.clean() }
})

test('join consent is optional, strictly boolean, scoped to the sender and never changes scoring', () => {
  const play = new Playtest(seasonalGames.sila)
  const command = (name: string, listing?: unknown) => JSON.stringify({ type: 'join', name, text: 'katıl',
    ...(listing !== undefined ? { listing } : {}) })
  const word = seasonalGames.sila.meta.join.word
  const join = (name: string, listing?: unknown) => command(name, listing).replace('"katıl"', JSON.stringify(word))
  play.receive('a', join('Ayşe', true), monday)
  play.receive('b', join('Ömer'), monday)
  assert.equal(play.room.snapshot(monday).players.find(p => p.name === 'Ayşe')!.listing, true)
  assert.equal(play.room.snapshot(monday).players.find(p => p.name === 'Ömer')!.listing, false)
  assert.throws(() => play.receive('c', join('Cem', 'true'), monday), /Geçersiz/)
  const starts = monday + 10_000
  play.room.expire(starts)
  assert.throws(() => play.receive('b', JSON.stringify({ type: 'action', action: { kind: 'listing', enabled: true } }), starts + 1), /Tur sırasında/)
  assert.equal(play.receive('a', JSON.stringify({ type: 'action', action: { kind: 'listing', enabled: false } }), starts + 1), true)
  assert.equal(play.room.snapshot(starts + 1).players.find(p => p.name === 'Ayşe')!.listing, false)
  assert.equal(play.room.snapshot(starts + 1).players.find(p => p.name === 'Ayşe')!.score, 0)
})

test('withdrawal removes only exact receipts written for the actual owner, and repeated off is idempotent', t => {
  t.mock.timers.enable({ apis: ['Date'], now: monday + 2000 })
  const f = fixture(), store = new RecordStore(f.path)
  const owner = {}, other = {}
  try {
    assert.equal(store.recordOwned([
      { owner, result: entry() },
      { owner: other, result: { ...entry('Ayşe', 200), boosted: true } },
      { owner: other, result: { ...entry('Ayşe', 110), finished: monday + 86_400_000 } },
    ], monday + 86_400_001), true)
    for (const row of JSON.parse(readFileSync(f.path, 'utf8')).entries) {
      assert.deepEqual(Object.keys(row).sort(), ['boosted', 'elapsed', 'finished', 'game', 'name', 'score'].sort())
    }
    assert.deepEqual(store.withdrawOwned(owner, 'sila-yolu', 'Ayşe'), { available: true, removed: 1, unmatched: true })
    const saved = JSON.parse(readFileSync(f.path, 'utf8')).entries
    assert.equal(saved.length, 2)
    assert.equal(saved[0].boosted, true)
    assert.equal(saved[1].score, 110)
    assert.deepEqual(store.withdrawOwned(owner, 'sila-yolu', 'Ayşe'), { available: true, removed: 0, unmatched: true })
    assert.equal(store.withdrawOwned(other, 'sila-yolu', 'Ayşe').removed, 2)
    assert.deepEqual(store.withdrawOwned(other, 'sila-yolu', 'Ayşe'), { available: true, removed: 0, unmatched: false })
  } finally { store.stop(); f.clean() }
})

test('ties and replaced receipts never grant another same-name participant ownership', t => {
  t.mock.timers.enable({ apis: ['Date'], now: monday + 2000 })
  const f = fixture(), store = new RecordStore(f.path), owner = {}, other = {}
  try {
    store.recordOwned([{ owner, result: entry() }], monday + 2000)
    store.recordOwned([{ owner: other, result: entry() }], monday + 2000)
    assert.equal(store.withdrawOwned(other, 'sila-yolu', 'Ayşe').removed, 0)
    store.recordOwned([{ owner: other, result: entry('Ayşe', 120) }], monday + 2000)
    assert.equal(store.withdrawOwned(owner, 'sila-yolu', 'Ayşe').removed, 0)
    assert.equal(store.withdrawOwned(other, 'sila-yolu', 'Ayşe').removed, 1)
    store.record([entry()], monday + 2000)
    assert.equal(store.withdrawOwned(owner, 'sila-yolu', 'Ayşe').removed, 0, 'discarded proof cannot authenticate an identical later row')
  } finally { store.stop(); f.clean() }
})

test('restarts lose proof, unavailable storage is explicit, and owned writes reject invalid name structure', t => {
  t.mock.timers.enable({ apis: ['Date'], now: monday + 2000 })
  const f = fixture(), store = new RecordStore(f.path), owner = {}
  try {
    store.recordOwned([{ owner, result: entry() }], monday + 2000)
    const reopened = new RecordStore(f.path)
    try {
      assert.deepEqual(reopened.withdrawOwned(owner, 'sila-yolu', 'Ayşe'), { available: true, removed: 0, unmatched: true })
      assert.equal(reopened.view('sila-yolu', monday + 2000).daily.unboosted.total, 1)
      assert.equal(reopened.recordOwned([{ owner, result: entry('a'.repeat(19)) }], monday + 2000), false)
    } finally { reopened.stop() }
    writeFileSync(f.path, '{broken')
    assert.deepEqual(store.withdrawOwned(owner, 'sila-yolu', 'Ayşe'), { available: false, removed: 0, unmatched: false })
    assert.equal(readFileSync(f.path, 'utf8'), '{broken')
  } finally { store.stop(); f.clean() }
})

test('receipt matching includes every approved field and reload cannot authenticate a changed row', t => {
  t.mock.timers.enable({ apis: ['Date'], now: monday + 2000 })
  const f = fixture(), store = new RecordStore(f.path), owner = {}
  try {
    const result: ListedResult = { ...entry('Ayşe', 8), game: 'bayram-ziyareti', sweets: 30 }
    store.recordOwned([{ owner, result }], monday + 2000)
    writeFileSync(f.path, JSON.stringify({ version: 1, entries: [{ ...result, sweets: 31 }] }))
    assert.deepEqual(store.withdrawOwned(owner, result.game, result.name), { available: true, removed: 0, unmatched: true })
    store.remove(result.game, result.name)
    store.record([result], monday + 2000)
    assert.equal(store.withdrawOwned(owner, result.game, result.name).removed, 0)
  } finally { store.stop(); f.clean() }
})

test('failed atomic owned writes grant no receipts and cannot delete an independently restored result', t => {
  t.mock.timers.enable({ apis: ['Date'], now: monday + 2000 })
  const f = fixture(), store = new RecordStore(f.path, 1), owner = {}
  try {
    assert.equal(store.recordOwned([{ owner, result: entry() }, { owner, result: entry('Ömer') }], monday + 2000), false)
    writeFileSync(f.path, JSON.stringify({ version: 1, entries: [entry()] }))
    assert.deepEqual(store.withdrawOwned(owner, 'sila-yolu', 'Ayşe'), { available: true, removed: 0, unmatched: true })
  } finally { store.stop(); f.clean() }
})

test('transfer creates a new participant and does not carry unverifiable deletion proof', t => {
  t.mock.timers.enable({ apis: ['Date'], now: monday + 2000 })
  const f = fixture(), store = new RecordStore(f.path)
  const source = seasonalGames.sila.createRoom('hosted'), target = seasonalGames.sila.createRoom('hosted')
  try {
    source.setRecords!(store); target.setRecords!(store)
    source.join('Ömer', monday)
    source.expire(monday + 10_000)
    source.join('Ayşe', monday + 10_001)
    const owner = source.participant!('Ayşe')!
    store.recordOwned([{ owner, result: entry() }], monday + 10_001)
    source.transfer!('Ayşe', target, monday + 10_002)
    assert.notEqual(target.participant!('Ayşe'), owner)
    assert.equal(target.act!('Ayşe', { kind: 'listing', enabled: false }, monday + 10_003), true)
    assert.match(target.snapshot(monday + 10_003).players.find(p => p.name === 'Ayşe')!.notice!.message, /doğrulanamayan.*silinmedi/)
    assert.equal(store.view('sila-yolu', monday + 10_003).daily.unboosted.total, 1)
  } finally { store.stop(); f.clean() }
})

test('room off withdraws finished results across reconnect and rematch without listing disabled humans', t => {
  t.mock.timers.enable({ apis: ['Date'], now: monday + 2000 })
  const f = fixture(), store = new RecordStore(f.path), room = seasonalGames.sila.createRoom('hosted')
  try {
    room.setRecords!(store)
    room.join('Ayşe', monday)
    room.join('Ömer', monday)
    room.act!('Ayşe', { kind: 'listing', enabled: true }, monday + 1)
    room.expire(monday + 10_000)
    const ends = room.snapshot(monday + 10_000).ends
    room.expire(ends)
    assert.equal(store.view('sila-yolu', ends).daily.unboosted.total, 1)
    const participant = room.participant!('Ayşe')
    room.connection!('Ayşe', false, ends + 1)
    room.connection!('Ayşe', true, ends + 2)
    room.act!('Ayşe', { kind: 'again' }, ends + 3)
    room.expire(ends + 15_003)
    assert.equal(room.participant!('Ayşe'), participant)
    assert.equal(room.act!('Ayşe', { kind: 'listing', enabled: false }, ends + 15_004), true)
    assert.match(room.snapshot(ends + 15_004).players.find(p => p.name === 'Ayşe')!.notice!.message, /1.*silindi/)
    assert.equal(room.act!('Ayşe', { kind: 'listing', enabled: false }, ends + 15_005), true)
    assert.match(room.snapshot(ends + 15_005).players.find(p => p.name === 'Ayşe')!.notice!.message, /Listeden çıktın/)
    assert.equal(store.view('sila-yolu', ends + 15_005).weekly.unboosted.total, 0)
    room.expire(room.snapshot(ends + 15_005).ends)
    assert.equal(store.view('sila-yolu', ends + 300_000).weekly.unboosted.total, 0)
  } finally { store.stop(); f.clean() }
})

test('room off preserves unmatched older rows and reports that they cannot be authenticated', t => {
  t.mock.timers.enable({ apis: ['Date'], now: monday + 2000 })
  const f = fixture(), store = new RecordStore(f.path), room = seasonalGames.sila.createRoom('hosted')
  try {
    store.record([entry()], monday + 2000)
    room.setRecords!(store)
    room.join('Ayşe', monday)
    assert.equal(room.act!('Ayşe', { kind: 'listing', enabled: false }, monday + 2000), true)
    assert.match(room.snapshot(monday + 2000).players.find(p => p.name === 'Ayşe')!.notice!.message, /doğrulanamayan.*silinmedi/i)
    assert.equal(room.snapshot(monday + 2000).players.find(p => p.name === 'Ayşe')!.listing, false)
    assert.equal(store.view('sila-yolu', monday + 2000).daily.unboosted.total, 1)
    room.expire(monday + 10_000)
    assert.equal(room.snapshot(monday + 10_000).phase, 'playing')
  } finally { store.stop(); f.clean() }
})

test('unavailable withdrawal reports failure but switches listing off and leaves the round playable', () => {
  const store = new RecordStore(), room = seasonalGames.sila.createRoom('hosted')
  try {
    room.setRecords!(store)
    room.join('Ayşe', monday)
    room.act!('Ayşe', { kind: 'listing', enabled: true }, monday + 1)
    room.expire(monday + 10_000)
    assert.equal(room.act!('Ayşe', { kind: 'listing', enabled: false }, monday + 10_001), true)
    assert.match(room.snapshot(monday + 10_001).players.find(p => p.name === 'Ayşe')!.notice!.message, /kullanılamıyor.*silinemedi/i)
    assert.equal(room.snapshot(monday + 10_001).players.find(p => p.name === 'Ayşe')!.listing, false)
    assert.doesNotThrow(() => room.act!('Ayşe', { kind: 'lane', lane: 0 }, monday + 11_000))
  } finally { store.stop() }
})

test('connected listing-off immediately broadcasts false choice, updated boards and truthful participant notice', t => {
  t.mock.timers.enable({ apis: ['Date'], now: monday + 2000 })
  const f = fixture(), store = new RecordStore(f.path)
  const directory = new RoomDirectory(new Map([['sila-yolu', seasonalGames.sila]]), 96, store)
  const received: SeasonalState[] = []
  try {
    const connection = directory.connect('sila-yolu', 'aaaaaaaaaaaaaaaa', 'a', state => {
      if (state.type === 'state') received.push(state as SeasonalState)
    }, monday)
    connection.receive(JSON.stringify({ type: 'join', name: 'Ayşe', text: seasonalGames.sila.meta.join.word, listing: true }), monday)
    const room = connection.current.party.room
    room.expire(monday + 10_000)
    const ends = (room.snapshot(monday + 10_000) as SeasonalState).ends
    room.expire(ends)
    connection.current.broadcast(ends)
    assert.equal(received.at(-1)!.records!.daily.unboosted.total, 1)
    received.length = 0
    assert.equal(connection.receive('{"type":"action","action":{"kind":"listing","enabled":false}}', ends + 1), true)
    assert.equal(received.length, 1, 'off itself broadcasts, without a later event or timer')
    const state = received[0], person = state.players.find(p => p.name === 'Ayşe')!
    assert.equal(person.listing, false)
    assert.equal(state.records!.daily.unboosted.total, 0)
    assert.equal(state.records!.weekly.unboosted.total, 0)
    assert.match(person.notice!.message, /1.*silindi/)
    assert.equal(person.notice!.at, ends + 1)
    received.length = 0
    assert.equal(connection.receive('{"type":"action","action":{"kind":"listing","enabled":false}}', ends + 2), true)
    assert.equal(received.length, 1)
    assert.match(received[0].players.find(p => p.name === 'Ayşe')!.notice!.message, /Listeden çıktın/)
    assert.doesNotMatch(received[0].players.find(p => p.name === 'Ayşe')!.notice!.message, /kayıt silindi/)
  } finally { directory.stop(); store.stop(); f.clean() }
})

test('only opted-in finished humans are recorded once; rematches retain choice and opt-out stops subsequent listing', () => {
  for (const game of Object.values(seasonalGames)) {
    const room = game.createRoom('hosted')
    const saved: ListedResult[] = []
    const store = { record: (entries: readonly ListedResult[]) => { saved.push(...entries); return true },
      view: (game: ListedResult['game'], now: number) => new RecordStore().view(game, now) }
    assert.equal(typeof room.setRecords, 'function', 'seasonal lifecycle must expose the records port')
    room.setRecords!(store)
    room.join('Ayşe', monday)
    room.join('Ömer', monday)
    room.act!('Ayşe', { kind: 'listing', enabled: true }, monday + 1)
    const starts = monday + 10_000
    room.expire(starts)
    const state = room.snapshot(starts)
    for (let elapsed = 250; elapsed < state.ends - starts; elapsed += 250) {
      const now = starts + elapsed
      room.expire(now)
      const person = room.snapshot(now).players.find(p => p.name === 'Ayşe')!
      for (const action of skilledActions(state.kind, person, elapsed)) room.act!('Ayşe', action, now)
    }
    room.expire(state.ends)
    room.snapshot(state.ends + 1)
    room.snapshot(state.ends + 2)
    assert.equal(saved.length, 1)
    assert.equal(saved[0].name, 'Ayşe')
    assert.equal(saved[0].finished, state.ends)
    assert.equal(saved[0].boosted, false)
    assert.equal(room.act!('Ayşe', { kind: 'listing', enabled: false }, state.ends + 3), true)
    room.act!('Ayşe', { kind: 'again' }, state.ends + 4)
    room.expire(state.ends + 15_000)
    const next = room.snapshot(state.ends + 15_000)
    assert.equal(next.players.find(p => p.name === 'Ayşe')!.listing, false)
    room.expire(next.ends)
    assert.equal(saved.length, 1)
  }
})
