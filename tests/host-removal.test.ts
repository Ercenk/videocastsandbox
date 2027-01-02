import assert from 'node:assert/strict'
import test from 'node:test'
import pool from '../games/pool/server.ts'
import bayram from '../games/bayram-ziyareti/server.ts'
import iftar from '../games/iftar-sofrasi/server.ts'
import sila from '../games/sila-yolu/server.ts'
import { Playtest } from '../server/play.ts'
import { RoomDirectory } from '../server/sessions.ts'
import type { SeasonalState } from '../src/seasonal.ts'

test('Pool removal releases reserved name and seat without deleting other progress', () => {
  const party = new Playtest(pool)
  for (const [id, name] of [['a', 'Fikret'], ['b', 'Cagri']]) {
    party.attach(id, 0)
    party.receive(id, JSON.stringify({ type: 'join', name, text: 'join' }), 0)
  }
  const coins = pool.meta.gifts[0].coins
  party.receive('b', JSON.stringify({ type: 'gift', coins, streakId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }), 1000)
  assert.equal(typeof party.remove, 'function')
  party.remove('a', 2000)
  assert.equal(party.self('a'), null)
  assert.equal(party.room.has('Fikret'), false)
  assert.equal(party.room.snapshot(2000).guests[0].coins, coins)
  party.receive('c', JSON.stringify({ type: 'join', name: 'Fikret', text: 'join' }), 3000)
  assert.equal(party.room.size, 2)
})

for (const [slug, game] of [['bayram-ziyareti', bayram], ['iftar-sofrasi', iftar], ['sila-yolu', sila]] as const) {
  test(`${slug} removal mid-round frees quota, preserves other round/results and clears every room`, t => {
    t.mock.method(Date, 'now', () => 0)
    const directory = new RoomDirectory(new Map([[slug, game]]))
    try {
      const a = directory.connect(slug, '', 'a', () => {}, 0)
      const otherTab = directory.connect(slug, '', 'a', () => {}, 0)
      const b = directory.connect(slug, '', 'b', () => {}, 0)
      a.receive(JSON.stringify({ type: 'join', name: 'Fikret', text: 'katıl' }), 0)
      b.receive(JSON.stringify({ type: 'join', name: 'Çağrı', text: 'katıl' }), 0)
      a.current.party.room.expire(10_000)
      const before = a.current.party.room.snapshot(10_000) as SeasonalState
      const privateTab = directory.connect(slug, 'aaaaaaaaaaaaaaaa', 'a', () => {}, 10_000)
      privateTab.receive(JSON.stringify({ type: 'join', name: 'Fikret', text: 'katıl' }), 10_000)
      assert.equal(typeof directory.remove, 'function')
      directory.remove(slug, 'a', 11_000)
      for (const tab of [a, otherTab, privateTab]) assert.equal(tab.current.party.self('a'), null)
      const after = b.current.party.room.snapshot(11_000) as SeasonalState
      assert.equal(after.phase, 'playing')
      assert.equal(after.ends, before.ends)
      assert.equal(after.round, before.round)
      assert.equal(b.current.party.self('b'), 'Çağrı')
      assert.equal(directory.availability(11_000).games[0].taken, 1)
      b.current.party.room.expire(before.ends)
      assert.equal((b.current.party.room.snapshot(before.ends) as SeasonalState).phase, 'results')
      a.close(11_000); otherTab.close(11_000); privateTab.close(11_000)
      const rejoin = directory.connect(slug, '', 'a', () => {}, 12_000)
      assert.equal(rejoin.current.party.self('a'), null)
      rejoin.receive(JSON.stringify({ type: 'join', name: 'Fikret', text: 'katıl' }), 12_000)
      assert.equal(rejoin.current.party.self('a'), 'Fikret')
    } finally { directory.stop() }
  })
}
