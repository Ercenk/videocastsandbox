import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as seasonal from '../server/seasonal.ts'
import bayram, { rules as bayramRules } from '../games/bayram-ziyareti/server.ts'
import { rules as silaRules } from '../games/sila-yolu/server.ts'
import { rules as iftarRules } from '../games/iftar-sofrasi/server.ts'
import { seasonalGames, skilledActions, skilledRun } from './seasonal-scripts.ts'

test('recent anonymous room results choose deterministic, bounded round-start skill', () => {
  assert.equal(typeof seasonal.selectBotLevel, 'function')
  assert.equal(seasonal.selectBotLevel([], false), 'acemi')
  assert.equal(seasonal.selectBotLevel([.9, .8, 1], true), 'acemi', 'a newcomer receives a beatable first field')
  assert.equal(seasonal.selectBotLevel([.2, .3], false), 'acemi')
  assert.equal(seasonal.selectBotLevel([.5, .6], false), 'orta')
  assert.equal(seasonal.selectBotLevel([.8, .9], false), 'usta')
  assert.equal(seasonal.selectBotLevel([0, .8, .9, 1], false), 'usta', 'only the latest three room results matter')
})

test('the chosen field stays fixed throughout play and changes only at the next start', () => {
  const room = bayram.createRoom('studio')
  room.join('Ayşe', 0); room.expire(10_000)
  assert.equal(room.snapshot(10_000).botLevel, 'acemi')
  for (let elapsed = 250; elapsed < 180_000; elapsed += 250) {
    const now = 10_000 + elapsed
    room.expire(now)
    const p = room.snapshot(now).players.find(p => !p.bot)!
    for (const action of skilledActions('bayram', p, elapsed)) room.act!('Ayşe', action, now)
    assert.equal(room.snapshot(now).botLevel, 'acemi')
  }
  room.expire(190_000)
  room.act!('Ayşe', { kind: 'again' }, 190_001)
  assert.equal(room.snapshot(190_001).botLevel, 'usta')
  room.join('Ömer', 191_000)
  room.expire(370_001); room.act!('Ömer', { kind: 'again' }, 370_002)
  room.expire(385_001)
  assert.equal(room.snapshot(385_001).botLevel, 'acemi', 'a queued first-timer resets the next field, not the current one')
})

test('every fixed bot policy is repeatable and beatable by the same legal unboosted human schedule', () => {
  for (const kind of ['bayram', 'sila', 'iftar'] as const) {
    const rules = { bayram: bayramRules, sila: silaRules, iftar: iftarRules }[kind]
    const human = skilledRun(kind).players.find(p => !p.bot)!
    const means: number[] = []
    for (const level of ['acemi', 'orta', 'usta'] as const) {
      function run() {
        const room = seasonalGames[kind].createRoom('studio')
        room.join('Ayşe', 0); room.expire(10_000)
        const state = room.snapshot(10_000)
        state.botLevel = level
        const bots = state.players.filter(p => p.bot)
        for (let elapsed = 250; elapsed <= rules.duration; elapsed += 250) {
          for (const bot of bots) rules.tick(bot, elapsed, elapsed - 250, state)
          assert.equal(state.botLevel, level)
        }
        return bots
      }
      const bots = run()
      assert.deepEqual(run(), bots, `${kind}/${level}: identical conditions produce identical opponents`)
      assert.ok(bots.every(bot => rules.rank(human, bot) < 0), `${kind}/${level}: the legal human can win without a boost`)
      assert.ok(bots.every(bot => !bot.boosts.length), 'no hidden computer supports')
      means.push(bots.reduce((sum, p) => sum + p.score, 0) / bots.length)
    }
    assert.ok(means[0] < means[1] && means[1] < means[2], `${kind}: higher named skills actually improve the field: ${means}`)
  }
})
