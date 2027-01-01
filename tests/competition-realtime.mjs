import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { chromium } from 'playwright-core'
import { skilledActions } from './seasonal-scripts.ts'
import { competitionView } from '../src/seasonal-competition.ts'
import { dishes } from '../games/iftar-sofrasi/shared.ts'

// This connects to the advertised preview. No fake clock, test server or production controls.
const base = process.env.REALTIME_URL || 'http://127.0.0.1:5173'
const artifacts = process.env.ARTIFACT_DIR
assert.ok(artifacts, 'set ARTIFACT_DIR to retain the real-time evidence')
await mkdir(artifacts, { recursive: true })
assert.equal((await fetch(base)).status, 200)
const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
const errors = [], report = { base, started: new Date().toISOString(), games: {} }
const contexts = []
try {
  for (let i = 0; i < 2; i++) contexts.push(await browser.newContext({
    viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true,
  }))
  const games = []
  for (const [kind, slug] of [['bayram', 'bayram-ziyareti'], ['sila', 'sila-yolu'], ['iftar', 'iftar-sofrasi']]) {
    const room = randomBytes(8).toString('hex'), players = []
    for (const [i, name] of ['Ayşe', 'Ömer'].entries()) {
      const page = await contexts[i].newPage()
      page.on('pageerror', e => errors.push(`${slug}: ${e.message}`))
      await page.addInitScript(() => {
        for (const slug of ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi']) {
          localStorage.setItem(`practice-v1:${slug}`, 'complete')
          localStorage.setItem(`guided-round-v1:${slug}`, 'complete')
        }
        window.gameErrors = []
        window.WebSocket = class extends WebSocket {
          constructor(url, ...args) {
            super(url, ...args)
            if (!new URL(url, location.href).pathname.endsWith('/party')) return
            window.gameSocket = this
            this.addEventListener('message', event => {
              const value = JSON.parse(event.data)
              if (value.type === 'state') window.gameState = value
              else if (value.type === 'error') window.gameErrors.push(value.message)
            })
          }
        }
      })
      await page.goto(`${base}/${slug}/play?room=${room}`)
      await page.waitForFunction(() => window.gameSocket?.readyState === WebSocket.OPEN && window.gameState?.type === 'state')
      await page.getByLabel('Adın', { exact: true }).fill(name)
      await page.locator('.seasonal-join button[type=submit]').click()
      try { await page.waitForFunction(name => window.gameState?.self === name, name) }
      catch (cause) {
        const detail = await page.evaluate(() => ({ state: window.gameState, errors: window.gameErrors,
          connection: document.querySelector('.connection')?.textContent, error: document.querySelector('.seasonal-error')?.textContent }))
        await page.screenshot({ path: join(artifacts, `${slug}-join-failure-${i}.png`) })
        throw new Error(`${slug}/${name} failed to join: ${JSON.stringify(detail)}`, { cause })
      }
      players.push({ page, name, sentAt: -1, paused: false })
    }
    const record = report.games[slug] = { room, rounds: [], consistentPlaces: 0 }
    games.push({ kind, slug, players, record, levels: new Map(), starts: new Map(), results: new Set(), lastPlaces: new Map(), mid: new Set(), finished: false })
  }
  const wallStart = Date.now()
  while (games.some(game => !game.finished)) {
    assert.ok(Date.now() - wallStart < 600_000, 'two real-time rounds must complete within ten minutes')
    for (const game of games.filter(game => !game.finished)) {
      const snapshots = []
      for (const player of game.players) {
        const { state, place, errors: refused } = await player.page.evaluate(() => ({
          state: window.gameState,
          place: Number(document.querySelector('.competition-sign, .sila-sign')?.getAttribute('data-place')),
          errors: window.gameErrors,
        }))
        assert.deepEqual(refused, [], `${game.slug}/${player.name}: every scripted transport action is accepted`)
        snapshots.push({ state, place })
        if (state.phase !== 'playing') continue
        game.starts.set(state.round, state.starts)
        const levels = game.levels.get(state.round) ?? new Set()
        levels.add(state.botLevel); game.levels.set(state.round, levels)
        assert.equal(levels.size, 1, 'a real round never changes its bot level')
        const expected = competitionView(game.kind, state.players, player.name)
        assert.equal(place, expected.rank, `${game.slug}/${player.name}: scene place equals the authoritative comparator`)
        game.lastPlaces.set(`${state.round}:${player.name}`, expected.rank)
        if (state.now === player.sentAt) continue
        player.sentAt = state.now
        const p = structuredClone(state.players.find(p => p.name === player.name))
        const elapsed = state.now - state.starts
        const actions = skilledActions(game.kind, p, elapsed).filter(action =>
          action.kind !== 'cook' || elapsed + dishes[action.dish].seconds * 1000 <= 149_000)
        if (actions.length) await player.page.evaluate(actions => {
          for (const action of actions) window.gameSocket.send(JSON.stringify({ type: 'action', action }))
        }, actions)
      }
      const [a, b] = snapshots.map(value => value.state)
      assert.equal(a.room, b.room, 'independent profiles stay in the same private rehearsal room')
      if (a.now === b.now && a.phase === 'playing' && b.phase === 'playing') game.record.consistentPlaces++
      if (a.phase === 'playing' && a.now - a.starts > 60_000 && !game.mid.has(a.round)) {
        game.mid.add(a.round)
        await game.players[0].page.screenshot({ path: join(artifacts, `${game.slug}-round-${a.round}-playing.png`) })
      }
      if (a.phase === 'results' && b.phase === 'results' && a.round === b.round && !game.results.has(a.round)) {
        game.results.add(a.round)
        assert.deepEqual(a.players, b.players, `${game.slug}: both profiles receive the same complete final ranking`)
        for (const player of game.players) {
          const rank = a.players.findIndex(p => p.name === player.name) + 1
          assert.equal(game.lastPlaces.get(`${a.round}:${player.name}`), rank, 'the last live place is the final place')
        }
        const start = game.starts.get(a.round)
        assert.ok(start && a.resultsAt - start >= (game.kind === 'sila' ? 240_000 : 180_000), 'the actual server round is unaccelerated')
        const humans = a.players.filter(p => !p.bot)
        assert.ok(humans.every(p => p.acted))
        assert.ok(humans.every(p => game.kind === 'bayram' ? p.visits.length > 0 : game.kind === 'sila' ? p.trunk.length > 0 : p.guests.length > 0))
        game.record.rounds.push({ round: a.round, duration: a.resultsAt - start, botLevel: a.botLevel,
          players: a.players.map(p => ({ name: p.name, bot: p.bot, score: p.score, visits: p.visits.length, sweets: p.sweets, gifts: p.trunk.length, guests: p.guests.length })) })
        console.log(`${game.slug}: real round ${a.round}, ${a.resultsAt - start}ms, ${a.botLevel}, ${humans.map(p => `${p.name} ${p.score}`).join(' / ')}`)
      }
      if (a.phase === 'results' && a.round === 2) {
        for (const player of game.players) if (!player.paused) {
          await player.page.getByRole('button', { name: 'Ara ver', exact: true }).click()
          player.paused = true
        }
        await game.players[0].page.waitForFunction(() => document.querySelector('.seasonal-app')?.dataset.revealComplete === 'true')
        for (const [width, height] of [[320, 568], [375, 667], [430, 932]]) {
          await game.players[0].page.setViewportSize({ width, height })
          await game.players[0].page.screenshot({ path: join(artifacts, `${game.slug}-round-2-results-${width}x${height}.png`) })
        }
        assert.equal((await game.players[0].page.evaluate(() => window.gameState)).next, 0, 'both breaks stop automatic enrollment')
        assert.ok(game.record.consistentPlaces > 10)
        game.finished = true
      }
    }
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  assert.deepEqual(errors, [])
  report.finished = new Date().toISOString()
  await writeFile(join(artifacts, 'realtime-results.json'), JSON.stringify(report, null, 2))
  console.log('Passed: two consecutive unaccelerated rounds per game on the current preview, two independent profiles, live/final places, fixed skills, auto-continue and voluntary break.')
} finally {
  await browser.close()
}
