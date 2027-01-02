import assert from 'node:assert/strict'
import test from 'node:test'
import { parseHandle, parseComment } from '../server/input.ts'
import { parseSeasonalName, Playtest } from '../server/play.ts'
import type { GameDefinition } from '../src/protocol.ts'
import pool from '../games/pool/server.ts'
import bayram from '../games/bayram-ziyareti/server.ts'
import iftar from '../games/iftar-sofrasi/server.ts'
import sila from '../games/sila-yolu/server.ts'

test('shared short name filter catches case, accents, digits, separators, repeats and dropped vowels', () => {
  for (const name of ['fuck', 'FUCK', 'f.u_c.k', 'fuuck', 'fck', '5h1t', 'aptal', 's4l4k', 'sktr', 'sktir',
    'amk', 'a.m.k', 's1ktir', 'f_u_c_k', 'nigger']) {
    assert.throws(() => parseHandle(name), /another name/i, name)
    assert.throws(() => parseSeasonalName(name), /başka bir ad/i, name)
  }
  assert.throws(() => parseSeasonalName('f ü c k'), /başka bir ad/i)
  assert.throws(() => parseSeasonalName('Bu Salak'), /başka bir ad/i)
  assert.equal(parseComment('fuck'), 'fuck')
})

test('ordinary Turkish names and words remain accepted', () => {
  for (const name of ['Işık', 'Fikret', 'Çağrı', 'İpek', 'Şükrü', 'Özgür', 'ışık', 'arkadaş', 'Murat',
    'Emek', 'Yürek', 'soluk', 'Sahil', 'Şahit', 'Bayram Kaya', 'Bayram_K', 'BayramKoc',
    'Islam Koç', 'Adam.Kara', 'TamKadro', 'Akşamki', 'Yusuf Uçkan', 'Niger', 'Nigeria',
    'Bilgi Sayar', 'Bilgis Ayar']) {
    assert.equal(parseSeasonalName(name), name)
  }
  for (const name of ['Fikret', 'Cagri', 'Isik', 'murat', 'sunny_77', 'Ashley']) assert.equal(parseHandle(name), name)
  assert.throws(() => parseSeasonalName('Bilgisayar 1'), /başka bir ad/i)
  assert.throws(() => parseSeasonalName('bi l gi sa ya r'), /başka bir ad/i)
})

test('all four server joins apply the shared filter without filtering Pool comments', () => {
  for (const game of [pool, bayram, iftar, sila] as GameDefinition[]) {
    const party = new Playtest(game)
    const text = game.meta.join.word
    assert.throws(() => party.receive('bad', JSON.stringify({ type: 'join', name: 'fck', text }), 0))
    party.receive('good', JSON.stringify({ type: 'join', name: 'Fikret', text }), 0)
    assert.equal(party.self('good'), 'Fikret')
    if (!game.meta.direct) assert.equal(party.receive('good', JSON.stringify({ type: 'comment', text: 'fck' }), 1000), true)
  }
})
