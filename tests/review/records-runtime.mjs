import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { RecordStore, initializeRecords } from '/app/server/records.ts'
import { Playtest } from '/app/server/play.ts'

const path = '/data/records.json', mode = process.argv[2]
const expected = Number(process.env.RECORD_FIXTURE_COUNT)
const name = process.env.RECORD_FIXTURE_NAME
const slugs = ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi']
Date.now = () => Date.parse('2027-01-04T12:00:00+03:00')
const store = new RecordStore(path)
try {
  if (mode === 'legacy-play') {
    assert.equal(store.view('sila-yolu', Date.now()).available, false)
    const original = readFileSync(path)
    for (const slug of ['pool', ...slugs]) {
      const { default: game } = await import(`/app/games/${slug}/server.ts`)
      const party = new Playtest(game), base = Date.now() - 260_000
      if (game.meta.direct) party.room.setRecords(store)
      party.receive('fixture', JSON.stringify({ type: 'join', name: 'Deneme', text: game.meta.join.word }), base)
      assert.equal(party.self('fixture'), 'Deneme')
      if (game.meta.direct) {
        party.room.expire(base + 10_000)
        const action = slug === 'bayram-ziyareti' ? { kind: 'visit', home: 0 }
          : slug === 'sila-yolu' ? { kind: 'lane', lane: 0 } : { kind: 'cook', dish: 0, stove: 0 }
        assert.equal(party.receive('fixture', JSON.stringify({ type: 'action', action }), base + 10_001), true)
        party.room.expire(Date.now())
        assert.equal(party.room.snapshot(Date.now()).phase, 'results')
      } else assert.equal(party.receive('fixture', JSON.stringify({ type: 'comment', text: 'Merhaba' }), base + 1), true)
    }
    assert.deepEqual(readFileSync(path), original)
    assert.deepEqual(readdirSync('/data'), ['records.json'])
    console.log('Legacy image: all four games accept play; three rounds finish; unavailable records remain byte-identical.')
  } else if (mode === 'write') {
    for (const slug of slugs) {
      const { default: game } = await import(`/app/games/${slug}/server.ts`)
      const room = game.createRoom('hosted'), base = Date.now() - 260_000
      room.setRecords(store)
      room.join(name, base)
      room.act(name, { kind: 'listing', enabled: true }, base + 1)
      room.expire(base + 10_000)
      room.expire(Date.now())
      assert.equal(room.snapshot(Date.now()).phase, 'results')
    }
    assert.deepEqual(readdirSync('/data'), ['records.json'])
  } else {
    assert.equal(mode, 'check')
    const original = readFileSync(path, 'utf8')
    assert.equal(initializeRecords(path), 'existing')
    assert.equal(readFileSync(path, 'utf8'), original)
  }
  assert.equal(JSON.parse(readFileSync(path, 'utf8')).entries.length, expected)
  for (const slug of mode === 'legacy-play' ? [] : slugs) {
    const board = store.view(slug, Date.now())
    assert.equal(board.available, true)
    assert.equal(board.weekly.unboosted.total, expected / 3)
    assert.equal(board.weekly.boosted.total, 0)
  }
} finally {
  store.stop()
}
