import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { roadEvents, route, driveTime } from '../games/sila-yolu/shared.ts'
import { dishes, guests } from '../games/iftar-sofrasi/shared.ts'
import { competitionView } from '../src/seasonal-competition.ts'
import { portraitCheckpoint, keyboardJoinCheckpoint, roundResizeCheckpoint, syntheticTextCheckpoints, collectPortraitCheck, assertPortraitChecks } from './mobile-layout.mjs'

// Disposable loopback-only clock control belongs to this test process, never the application.
const port = process.env.SEASONAL_TEST_PORT || '5197'
const clockPort = Number(port) - 1
const base = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['--input-type=module', '-e', `
  import { preview } from 'vite';
  import { createServer } from 'node:http';
  import { attachParty } from './server/transport.ts';
  let offset = 0, frozen;
  const realNow = Date.now;
  Date.now = () => frozen ?? realNow() + offset;
  const app = await preview({preview:{host:'127.0.0.1',port:${port},strictPort:true}});
  createServer((req,res) => {
    if (req.method === 'POST' && req.url.startsWith('/__clock?ms=')) {
      const ms = Number(new URL(req.url,'http://localhost').searchParams.get('ms'));
      if (frozen === undefined) offset += ms;
      else frozen += ms;
      res.end(String(Date.now()));
    } else if (req.method === 'POST' && req.url.startsWith('/__pause?on=')) {
      if (new URL(req.url,'http://localhost').searchParams.get('on') === '1') frozen ??= Date.now();
      else if (frozen !== undefined) { offset = frozen - realNow(); frozen = undefined; }
      res.end();
    } else res.writeHead(404).end();
  }).listen(${clockPort},'127.0.0.1');
  attachParty(app.httpServer);
  console.log('ready');
`], { stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw new Error('Test server exited') })])
  browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
  const errors = []
  const artifacts = process.env.ARTIFACT_DIR
  if (artifacts) await mkdir(artifacts, { recursive: true })
  const clock = async ms => {
    const response = await fetch(`http://127.0.0.1:${clockPort}/__clock?ms=${ms}`, { method: 'POST' })
    assert.equal(response.status, 200)
    return Number(await response.text())
  }
  const pause = async on => {
    const response = await fetch(`http://127.0.0.1:${clockPort}/__pause?on=${on ? 1 : 0}`, { method: 'POST' })
    assert.equal(response.status, 200)
  }
  if (artifacts) {
    const pool = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await pool.goto(`${base}/pool/studio`)
    await pool.locator('#fill').click()
    await pool.goto(`${base}/pool`)
    await pool.waitForTimeout(1000)
    await pool.screenshot({ path: join(artifacts, 'pool-reference.png') })
    await pool.close()
  }
  const games = process.env.GAMES?.split(',') ?? ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi']
  for (const slug of games) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    const otherContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    const other = await otherContext.newPage()
    const capture = await context.newPage()
    for (const p of [page, other, capture]) {
      p.on('pageerror', e => errors.push(e.message))
      await p.addInitScript(() => {
        for (const slug of ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi']) {
          localStorage.setItem(`practice-v1:${slug}`, 'complete')
          localStorage.setItem(`guided-round-v1:${slug}`, 'complete')
        }
        window.NativeWebSocket = window.WebSocket
        window.gameCommands = []
        window.WebSocket = class extends WebSocket {
          constructor(...args) {
            super(...args); window.gameSocket = this
            this.addEventListener('message', e => {
              const s = JSON.parse(e.data)
              if (s.type === 'state') window.gameState = s
            })
          }
          send(data) { window.gameCommands.push(JSON.parse(data)); super.send(data) }
        }
      })
    }
    await page.goto(`${base}/${slug}/play`)
    await other.goto(`${base}/${slug}/play`)
    await page.locator('.world-canvas').waitFor({ timeout: 5000 })
    const scripts = await page.evaluate(() => performance.getEntriesByType('resource').map(entry => new URL(entry.name).pathname))
    assert.equal(scripts.filter(path => /\/client-[^/]+\.js$/.test(path)).length, 1, 'only the selected game client is fetched')
    assert.ok(scripts.some(path => /\/three\.module-[^/]+\.js$/.test(path)), 'the selected scene loads its shared Three chunk')
    let holdLobby = false
    const checkpoint = async phase => {
      if (process.env.PORTRAIT_MATRIX === '1' && !holdLobby) await pause(true)
      try { await collectPortraitCheck(() => portraitCheckpoint(page, { slug, phase, artifacts })) }
      finally { if (process.env.PORTRAIT_MATRIX === '1' && !holdLobby) await pause(false) }
    }
    const noScroll = async (target, phase) => {
      assert.equal(await target.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth), true, `${slug} ${phase}: full scene without page scroll`)
      if (slug === 'bayram-ziyareti' && target === page && ['playing', 'doorway', 'results'].includes(phase)) {
        assert.equal(await page.locator('.world-sound').isVisible(), true, `sound control remains available during ${phase}`)
      }
      if (target === page && ['join', 'lobby', 'doorway', 'playing', 'last-thirty', 'results', 'sharing', 'maximum-capacity results'].includes(phase)) {
        await checkpoint(phase === 'maximum-capacity results' ? 'maximum-capacity-results' : phase)
      }
    }
    const nameInk = async phase => {
      const clipped = await page.locator('.world-label:visible, .seasonal-results li:visible, .sila-ribbon-name:visible').evaluateAll(nodes => {
        const ctx = document.createElement('canvas').getContext('2d')
        return nodes.filter(node => /Ayşe|Ömer|Bilgisayar/.test(node.textContent)).filter(node => {
          const style = getComputedStyle(node)
          ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
          const ink = ctx.measureText('İÖÜĞŞ')
          return node.getBoundingClientRect().height + .5 < ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent + 2
        }).map(node => node.className)
      })
      await collectPortraitCheck(async () => assert.deepEqual(clipped, [], `${slug} ${phase}: Turkish name accents have ink clearance`))
    }
    const resultRows = () => page.locator('.seasonal-results li:visible').evaluateAll(nodes => nodes.map(node => {
      const bounds = node.getBoundingClientRect()
      let left = Math.max(0, bounds.left), right = Math.min(innerWidth, bounds.right)
      let top = Math.max(0, bounds.top), bottom = Math.min(innerHeight, bounds.bottom)
      for (let parent = node.parentElement; parent; parent = parent.parentElement) {
        if (parent === document.documentElement) continue
        const style = getComputedStyle(parent), clip = parent.getBoundingClientRect()
        if (/auto|scroll|hidden|clip/.test(style.overflowX)) {
          left = Math.max(left, clip.left); right = Math.min(right, clip.right)
        }
        if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
          top = Math.max(top, clip.top); bottom = Math.min(bottom, clip.bottom)
        }
      }
      return {
        name: node.textContent, self: node.classList.contains('is-self'),
        full: left <= bounds.left + .5 && right >= bounds.right - .5 && top <= bounds.top + .5 && bottom >= bounds.bottom - .5,
        contentFull: [...node.querySelectorAll('[role=img], .sila-ribbon-name, .sila-ribbon-points')].every(part => {
          const ink = part.getBoundingClientRect()
          return ink.left >= bounds.left - .5 && ink.right <= bounds.right + .5 && ink.top >= bounds.top - .5 && ink.bottom <= bounds.bottom + .5
        }),
      }
    }))
    const iftarParts = async () => {
      if (slug !== 'iftar-sofrasi') return
      const expected = await page.evaluate(() => window.gameState.players.map(p => p.parts))
      for (const row of await page.locator('.seasonal-results li:visible').all()) {
        const values = expected[Number(await row.getAttribute('data-rank')) - 1]
        for (const [label, key] of [['Yemek', 'dishes'], ['Takım', 'sets'], ['Konuk', 'guests'], ['Sevilen yemek', 'favourites']]) {
          const part = row.getByRole('img', { name: new RegExp(`^${label}:`) })
          assert.equal(await part.count(), 1, `each İftar result row shows ${label} separately`)
          assert.equal(await part.isVisible(), true, `${label} is visible without a tooltip`)
          assert.equal(await part.innerText(), String(values[key]), `${label} shows the authoritative component value`)
          assert.equal(await part.getAttribute('aria-label'), `${label}: ${values[key]} puan`)
        }
      }
    }
    const elapsed = () => page.evaluate(() => window.gameState.now - window.gameState.starts)
    const advanceTo = async at => {
      const now = await clock(0)
      const starts = await page.evaluate(() => window.gameState.starts)
      await clock(Math.max(0, starts + at - now))
      await page.waitForFunction(at => window.gameState.now - window.gameState.starts >= at, at)
    }
    const tapMoving = async target => {
      await target.waitFor({ state: 'visible' })
      const bounds = await target.boundingBox()
      assert.ok(bounds && bounds.x >= 0 && bounds.y >= 0)
      await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
    }
    await noScroll(page, 'join')
    await collectPortraitCheck(() => keyboardJoinCheckpoint(page, { slug, artifacts }))
    if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-join.png`) })
    await page.getByLabel('Adın', { exact: true }).fill('Ayşe')
    if (slug === 'sila-yolu') {
      await page.getByLabel('Memleketin', { exact: true }).fill('İzmir')
      await page.getByLabel('Seni kim karşılasın?', { exact: true }).selectOption('komşular')
    }
    await pause(true); holdLobby = true
    await page.locator('.seasonal-join button[type=submit]').click()
    if (process.env.PORTRAIT_MATRIX === '1') {
      await page.waitForFunction(() => window.gameCommands.some(command => command.type === 'join' && command.name === 'Ayşe'), null, { timeout: 1500 })
        .catch(() => assert.fail(`${slug}: the first join tap after filling the focused name must send a join command (no second tap)`))
    }
    await page.waitForFunction(() => window.gameState?.self === 'Ayşe').catch(async error => {
      console.error(`Join diagnostics: ${JSON.stringify(await page.evaluate(() => ({
        state: window.gameState, commands: window.gameCommands,
        error: document.querySelector('.seasonal-error')?.textContent,
        invalid: [...document.querySelectorAll('.seasonal-join :invalid')].map(node => ({ name: node.name, message: node.validationMessage })),
      })))}`)
      throw error
    })
    const otherViewport = other.viewportSize()
    try {
      if (process.env.PORTRAIT_MATRIX === '1') await other.setViewportSize({ width: 390, height: 330 })
      await other.getByLabel('Adın', { exact: true }).fill('Ömer İÜĞŞ')
      if (process.env.PORTRAIT_MATRIX === '1') await other.locator('.seasonal-join button[type=submit]').scrollIntoViewIfNeeded()
      await other.locator('.seasonal-join button[type=submit]').click()
      if (process.env.PORTRAIT_MATRIX === '1') {
        await other.waitForFunction(() => window.gameCommands.some(command => command.type === 'join' && command.name === 'Ömer İÜĞŞ'), null, { timeout: 1500 })
          .catch(() => assert.fail(`${slug}: the first join tap with the keyboard-height viewport (390x330) must send a join command`))
      }
    } finally {
      if (process.env.PORTRAIT_MATRIX === '1') await other.setViewportSize(otherViewport)
    }
    await other.waitForFunction(() => window.gameState?.self === 'Ömer İÜĞŞ')
    const countContrast = await page.locator('.player-counter b').evaluate(node => {
      const rgb = color => color.match(/[\d.]+/g).slice(0, 3).map(Number)
      const luminance = values => values.map(value => {
        const v = value / 255
        return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4
      }).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0)
      const foreground = luminance(rgb(getComputedStyle(node).color))
      const background = luminance(rgb(getComputedStyle(node.parentElement).backgroundColor))
      return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05)
    })
    assert.ok(countContrast >= 4.5, `${slug}: player count contrast ${countContrast.toFixed(2)}:1 must reach 4.5:1`)
    await page.getByRole('button', { name: 'Diğer', exact: true }).click()
    await page.getByRole('button', { name: 'Deneme', exact: true }).click()
    await page.getByRole('button', { name: /1 deneme jetonu/ }).first().click()
    await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe').boosts.length === 1)
    await page.getByRole('button', { name: 'Destekleri kapat', exact: true }).click()
    await noScroll(page, 'lobby')
    if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-lobby.png`) })
    await pause(true)
    await capture.goto(`${base}/${slug}`)
    await capture.emulateMedia({ reducedMotion: 'reduce' })
    await capture.setViewportSize({ width: 1080, height: 1920 })
    await capture.waitForFunction(() => window.gameState?.count === 2).catch(async error => {
      console.error('Capture-lobby protocol state:', await capture.evaluate(() => ({ count: window.gameState?.count, phase: window.gameState?.phase })))
      throw error
    })
    assert.equal(await capture.locator('input:visible, button:visible:enabled').count(), 0)
    await noScroll(capture, 'capture lobby')
    await pause(false)
    holdLobby = false
    await page.reload()
    await page.waitForFunction(() => window.gameState?.self === 'Ayşe')
    await clock(10_100)
    await page.waitForFunction(() => window.gameState?.phase === 'playing')
    assert.equal(await page.locator('.bot-level').innerText(), 'Rakipler: Acemi')
    await capture.locator('.bot-level').waitFor({ state: 'visible' })
    assert.equal(await capture.locator('.bot-level').innerText(), 'Rakipler: Acemi')
    if (slug !== 'sila-yolu') {
      await page.locator('.competition-sign').waitFor({ state: 'visible' })
      await capture.locator('.competition-sign').waitFor({ state: 'visible' })
      assert.equal(await page.locator('.competition-sign').getAttribute('data-focus'), 'Ayşe')
    }
    await page.bringToFront()
    await collectPortraitCheck(() => roundResizeCheckpoint(page, { slug, artifacts }))
    await checkpoint(slug === 'iftar-sofrasi' ? 'boosted-playing' : 'playing-start')
    if (process.env.PORTRAIT_MATRIX === '1') await pause(true)
    try { await syntheticTextCheckpoints(page, { slug, artifacts }) }
    finally { if (process.env.PORTRAIT_MATRIX === '1') await pause(false) }
    if (process.env.PORTRAIT_TEXT_FIXTURES_ONLY === '1') {
      assert.equal(process.env.PORTRAIT_MATRIX, '1', 'text-fixture mode requires the portrait matrix')
      await context.close(); await otherContext.close()
      continue
    }
    assert.equal(await page.locator('.boost-options:visible').count(), 0)
    assert.equal(await page.locator('.seasonal-join:visible').count(), 0)
    if (slug === 'bayram-ziyareti') {
      const before = await page.evaluate(() => window.gameCommands.length)
      await page.locator('.house.closed').first().click()
      assert.match(await page.locator('.object-feedback').innerText(), /Bu ev henüz açılmadı/)
      assert.equal(await page.evaluate(() => window.gameCommands.length), before, 'closed house explains locally without sending an invalid action')
      await page.locator('.house').first().click()
      await clock(3100)
      await page.getByRole('button', { name: 'Elini öperek selamla', exact: true }).waitFor()
      await page.waitForTimeout(500)
      await noScroll(page, 'doorway')
      if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-doorway.png`) })
      await page.getByRole('button', { name: 'Elini öperek selamla', exact: true }).click()
      await clock(4000)
      await page.getByRole('button', { name: 'Elini öperek selamla', exact: true }).click()
      await clock(3100)
      await page.getByRole('button', { name: 'Ziyareti tamamla', exact: true }).click()
      await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe').visits.length === 1)
      assert.equal(await page.locator('.house.visited').count(), 1)
    }
    if (slug === 'iftar-sofrasi') {
      await page.getByRole('button', { name: /Mercimek çorbası · 10 sn/ }).click()
      await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe').stoves[0])
      await page.locator('.dish-target').nth(1).click()
      await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe').stoves[1])
      await page.locator('.dish-target').nth(2).click()
      await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe').stoves[2])
      await clock(4100)
      await page.waitForFunction(() => {
        const pot = window.gameState.players.find(p => p.name === 'Ayşe').stoves[0]
        return pot && window.gameState.now - window.gameState.starts >= pot.ready - 6000
      })
      await page.waitForTimeout(100)
      if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-cooking.png`) })
      const early = await page.evaluate(() => window.gameCommands.length)
      await page.locator('.stove[data-stove="0"]').click()
      assert.match(await page.locator('.object-feedback').innerText(), /henüz pişiyor/)
      assert.equal(await page.evaluate(() => window.gameCommands.length), early, 'early pot explains its wait without an invalid serve')
      await clock(6100)
      await page.locator('.stove[data-stove="0"][data-state=ready]').click()
      await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe').dishes.length === 1)
      for (const dish of [2, 4, 6]) {
        if (dish === 6) {
          await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe').courses.slice(0, 3).every(n => n === 1))
          const before = await page.evaluate(() => window.gameCommands.length)
          await tapMoving(page.locator('.guest-target:visible').first())
          assert.match(await page.locator('.object-feedback').innerText(), /için henüz yer yok/)
          assert.equal(await page.locator('.course-cell.needs-course[data-course="3"]').count(), 1)
          assert.equal(await page.locator('.course-cell.needs-course').count(), 1)
          assert.equal(await page.evaluate(() => window.gameCommands.length), before, 'missing course explains/pulses without an invalid seat')
        }
        await page.locator('.stove[data-stove="0"]').click()
        await page.locator('.dish-target').nth(dish).click()
        await clock(dishes[dish].seconds * 1000 + 100)
        await page.locator('.stove[data-stove="0"][data-state=ready]').click()
      }
      await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe').dishes.length === 4)
      const current = await elapsed()
      const guest = guests.find(g => g.at > current + 2000)
      assert.ok(guest, 'a later guest is available after preparing the four-course set')
      await advanceTo(guest.at + 100)
      await tapMoving(page.locator('.guest-target:visible:enabled').first())
      await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe').guests.length === 1)
    }
    if (slug === 'sila-yolu') {
      await page.getByRole('button', { name: 'Sol şerit', exact: true }).click()
      await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe').lane === 0)
      const current = await elapsed()
      const gift = roadEvents.find(e => e.kind === 'present' && e.at > current + 2000)
      assert.ok(gift, 'a future gift remains available')
      let lane = 0
      while (lane !== gift.lane) {
        lane += Math.sign(gift.lane - lane)
        await page.getByRole('button', { name: ['Sol şerit', 'Orta şerit', 'Sağ şerit'][lane], exact: true }).click()
        await page.waitForTimeout(350)
      }
      await advanceTo(gift.at + 1100)
      await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe').trunk.length === 1)
      if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-trunk.png`) })
      const stop = route.find(s => s.at > gift.at + 2000)
      assert.ok(stop)
      await advanceTo(stop.at + 100)
      const beforeDrop = await page.evaluate(() => window.gameState.players.find(p => p.name === 'Ayşe').trunk.length)
      await checkpoint('playing-presents')
      await page.locator('.sila-trunk-target:visible:enabled').first().click()
      await page.waitForFunction(before => window.gameState.players.find(p => p.name === 'Ayşe').trunk.length === before - 1, beforeDrop)
      if (await page.evaluate(() => window.gameState.players.find(p => p.name === 'Ayşe').lane !== 1)) {
        await page.getByRole('button', { name: 'Orta şerit', exact: true }).click()
      }
      await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe').lane === 1)
      let full = false
      for (const event of roadEvents.filter(e => e.kind === 'present' && e.lane === 1 && e.at > stop.at + 2000)) {
        await advanceTo(event.at + 1100)
        const notice = await page.evaluate(() => window.gameState.players.find(p => p.name === 'Ayşe').notice)
        if (!notice?.message.includes('bagaja sığmadı')) continue
        await page.locator('.object-feedback').filter({ hasText: 'bagaja sığmadı' }).waitFor()
        assert.match(await page.locator('.object-feedback[role="status"]').innerText(), /bagaja sığmadı/)
        assert.equal(notice.item, event.id)
        full = true; break
      }
      assert.equal(full, true, 'automatic pickup explains why an oversized present did not fit')
    }
    await page.bringToFront()
    const fps = await page.evaluate(() => new Promise(resolve => {
      const start = performance.now()
      let frames = 0
      function frame(now) {
        frames++
        if (now - start >= 2000) resolve(Math.round(frames * 1000 / (now - start)))
        else requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    }))
    console.log(`Local ${slug}: ${fps} animation frames/s at 390x844 (desktop browser, not device evidence).`)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    if (slug !== 'sila-yolu') {
      await pause(true)
      try {
        const state = await page.evaluate(() => window.gameState)
        const expected = competitionView(state.kind, state.players, 'Ayşe')
        assert.equal(Number(await page.locator('.competition-sign').getAttribute('data-place')), expected.rank)
        if (slug === 'bayram-ziyareti' && !expected.neutral) {
          assert.equal(await page.locator('.player-name[data-leader=true]').getAttribute('data-player'), expected.field[0].name, 'the physical crown belongs to the real live leader')
        }
        if (slug === 'iftar-sofrasi') {
          await page.locator('.rival-table-label:visible').first().waitFor()
          const tables = await page.locator('.rival-table-label:visible').evaluateAll(nodes => nodes.map(node => ({ ...node.dataset })))
          assert.ok(tables.length > 0 && tables.length <= 3, 'show real nearby rivals without a name-tag pileup')
          for (const table of tables) {
            const rival = state.players.find(p => p.name === table.player)
            assert.ok(rival && rival.name !== 'Ayşe')
            assert.equal(Number(table.guests), rival.guests.length, 'visible seated figures must equal the actual guest count')
            assert.equal(Number(table.score), rival.score)
            assert.deepEqual(JSON.parse(table.dishes), [0, 1, 2, 3].map(course => rival.dishes.findLast(dish => dishes[dish].course === course) ?? -1).filter(dish => dish >= 0),
              'visible table dishes must be actual served courses, never decorative invented progress')
          }
        }
      } finally { await pause(false) }
    }
    await noScroll(page, 'playing')
    await nameInk('playing')
    await noScroll(capture, 'capture playing')
    assert.equal(await capture.locator('input:visible, button:visible:enabled').count(), 0)
    assert.equal(await capture.locator('button.world-target:visible').count(), 0, 'capture must not show control overlays')
    assert.equal(await page.locator('button.world-target:visible:enabled').evaluateAll(targets => targets.every(target => {
      const bounds = target.getBoundingClientRect()
      return bounds.width >= 44 && bounds.height >= 44
    })), true)
    if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-playing.png`), fullPage: true })
    if (artifacts) await capture.screenshot({ path: join(artifacts, `${slug}-capture.png`) })
    if (slug === 'sila-yolu') {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      assert.equal(await page.evaluate(() => document.hidden), false)
      await advanceTo(149_000)
      await page.waitForFunction(() => window.gameState.now - window.gameState.starts >= 149_000)
      const arrival = driveTime(await page.evaluate(() => window.gameState.players.find(p => p.name === 'Ayşe')))
      await advanceTo(arrival + 50)
      await page.waitForFunction(() => window.gameState?.phase === 'playing' && window.gameState.players.find(p => p.name === 'Ayşe').arrivedAt > 0)
      await page.locator('.sila-finish').waitFor({ state: 'visible' })
      assert.equal(await page.locator('.sila-cargo').isVisible(), false, 'cargo must not obscure the finish banner')
      assert.equal(await page.locator('.sila-welcome').isVisible(), false, 'actual arrivals precede the family welcome')
      await advanceTo(200_000)
      await page.getByRole('heading', { name: 'Hoş geldin, Ayşe!' }).waitFor()
      await noScroll(page, 'welcome')
      await noScroll(capture, 'capture welcome')
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const reducedFrame = await page.locator('.world-canvas').evaluate(canvas => canvas.toDataURL())
      await page.waitForTimeout(350)
      assert.equal(await page.locator('.world-canvas').evaluate(canvas => canvas.toDataURL()) === reducedFrame, true, 'reduced-motion homecoming must not animate decorative movement')
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.waitForTimeout(2900)
      if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-welcome.png`) })
    }
    await advanceTo((slug === 'sila-yolu' ? 240_000 : 180_000) - 29_000)
    await page.waitForFunction(() => document.querySelector('.seasonal-app').classList.contains('is-final-thirty'))
    assert.match(await page.locator('.ending-announcement').textContent(), /Son 30 saniye/)
    await noScroll(page, 'last-thirty')
    await clock(250_000)
    await page.waitForFunction(() => window.gameState?.phase === 'results')
    await other.waitForFunction(() => window.gameState?.phase === 'results')
    await pause(true)
    assert.equal(await page.locator('.seasonal-app').evaluate(app => app.classList.contains('is-final-thirty')), false)
    assert.equal(await page.locator('.seasonal-results li').count(), slug === 'sila-yolu' ? 8 : 6)
    if (slug === 'bayram-ziyareti') {
      await page.getByRole('button', { name: 'Sıralamayı geç', exact: true }).click()
      await page.waitForFunction(() => !document.querySelector('.seasonal-app').classList.contains('is-revealing'))
    }
    if (slug === 'sila-yolu') {
      const state = await page.evaluate(() => window.gameState)
      const winner = competitionView(state.kind, state.players, 'Ayşe').field[0].name
      await page.getByRole('heading', { name: `Tebrikler, ${winner}!`, exact: true }).waitFor()
      await noScroll(page, 'welcome')
      if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-welcome.png`) })
      await page.waitForTimeout(3400)
      await page.getByRole('button', { name: 'Sıralamayı geç', exact: true }).click()
      await page.locator('.round-next').waitFor({ state: 'visible', timeout: 1500 })
      await nameInk('results')
      for (const part of ['Hediye', 'Dilek', 'Varış']) {
        assert.equal(await page.locator('.sila-ribbon-parts').first().getByRole('img', { name: new RegExp(`^${part}:`) }).count(), 1)
      }
    }
    if (slug === 'iftar-sofrasi') {
      assert.equal(await page.locator('.seasonal-results').isVisible(), false, 'the banquet is introduced without a score overlay')
      await page.getByRole('heading', { name: 'Sofra hazır, komşum!', exact: true }).waitFor()
      assert.equal(await page.locator('.street-name:visible').count(), 0, 'lanterns lead the banquet before participant names are revealed')
      await page.waitForFunction(() => [...document.querySelectorAll('.street-place.street-name')]
        .filter(node => !node.hidden && node.getBoundingClientRect().width > 0).length === 6)
      assert.equal(await page.locator('.street-place.street-name:visible').count(), 6, 'all six actual participants are named after the earned-diner reveal')
      await page.getByRole('button', { name: 'Sıralamayı geç', exact: true }).click()
      await page.waitForFunction(() => document.querySelector('.seasonal-app')?.dataset.revealComplete === 'true')
      assert.equal(await page.locator('.results-reveal').isVisible(), false)
      assert.equal(await page.locator('.seasonal-app').evaluate(app => app.classList.contains('is-revealing')), false)
      await capture.bringToFront()
      await capture.waitForFunction(() => window.gameState?.phase === 'results')
      await capture.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const banquetFrame = await capture.locator('.world-canvas').evaluate(canvas => canvas.toDataURL())
      await capture.waitForTimeout(350)
      const difference = await capture.evaluate(async previous => {
        const canvas = document.querySelector('.world-canvas')
        const images = await Promise.all([previous, canvas.toDataURL()].map(src => new Promise(resolve => {
          const image = new Image(); image.onload = () => resolve(image); image.src = src
        })))
        const copy = document.createElement('canvas'); copy.width = canvas.width; copy.height = canvas.height
        const ctx = copy.getContext('2d')
        const pixels = images.map(image => {
          ctx.clearRect(0, 0, copy.width, copy.height); ctx.drawImage(image, 0, 0)
          return ctx.getImageData(0, 0, copy.width, copy.height).data
        })
        let changed = 0, maxDelta = 0
        for (let i = 0; i < pixels[0].length; i += 4) {
          let delta = 0
          for (let c = 0; c < 4; c++) delta = Math.max(delta, Math.abs(pixels[0][i + c] - pixels[1][i + c]))
          if (delta) { changed++; maxDelta = Math.max(maxDelta, delta) }
        }
        return { fraction: changed / (copy.width * copy.height), maxDelta }
      }, banquetFrame)
      // Permit tiny translucent-edge readback variation, not scene movement.
      assert.ok(difference.fraction <= .001 && difference.maxDelta <= 8, `reduced-motion banquet must remain still: ${JSON.stringify(difference)}`)
      if (artifacts) await capture.screenshot({ path: join(artifacts, `${slug}-banquet-capture.png`) })
      await page.bringToFront()
      await page.waitForTimeout(2600)
      await noScroll(page, 'banquet')
      if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-banquet.png`) })
      await page.getByText(/Sokağın toplamı:/).waitFor()
      assert.match(await page.locator('.seasonal-results li').first().getAttribute('aria-description'), /Yemek.*Takım.*Konuk.*Sevilen yemek/)
    }
    await nameInk('results')
    await iftarParts()
    assert.equal(await page.locator('.round-report').isVisible(), true, 'every game actually shows its truthful gap and round-derived tip')
    assert.match(await page.locator('.round-report').textContent(), /önde|geride|eşit|erken|geç|oyuncusun/)
    assert.equal(await page.locator('.round-progress').isVisible(), true, 'the device record and next goal are visible')
    assert.match(await page.locator('.round-progress > span').nth(0).getAttribute('aria-label'), /Rekorun:/)
    assert.match(await page.locator('.round-progress > span').nth(1).getAttribute('aria-label'), /Hedef:/)
    assert.match(await page.locator('.round-progress > span').nth(2).getAttribute('aria-label'), /Seri: Sen \d+, Ömer İÜĞŞ \d+/)
    const storedProgress = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith('seasonal-best-v1:') || key.startsWith('seasonal-series-v1:'))))
    await page.reload()
    await page.waitForFunction(() => document.querySelector('.seasonal-app')?.dataset.revealComplete === 'true')
    await page.locator('.round-progress').waitFor({ state: 'visible' })
    assert.deepEqual(await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith('seasonal-best-v1:') || key.startsWith('seasonal-series-v1:')))), storedProgress, 'reloading results does not add another series win')
    assert.equal(await page.locator('.results-ranking').isVisible(), false, 'default results leave the winner scene unobstructed')
    assert.equal((await resultRows()).length, 1, 'default results show only the own result')
    await noScroll(page, 'results')
    if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-results-scene.png`) })
    await page.getByRole('button', { name: 'Puanları gör', exact: true }).click()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal((await resultRows()).length, await page.evaluate(() => window.gameState.players.length), 'a tap reveals every result, not just the revealed subset')
    await collectPortraitCheck(async () => assert.deepEqual((await resultRows()).filter(row => !row.full || !row.contentFull), [], `${slug}: every opened default-roster row and its score components are fully visible`))
    await iftarParts()
    assert.ok((await page.locator('.seasonal-results').innerText()).includes('Ömer İÜĞŞ'), 'the entered Turkish name is preserved in results')
    await noScroll(page, 'results')
    await noScroll(capture, 'capture results')
    if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-results.png`) })
    if (artifacts) {
      await capture.bringToFront()
      await capture.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      await capture.screenshot({ path: join(artifacts, `${slug}-results-capture.png`) })
      await page.bringToFront()
    }
    await page.getByRole('button', { name: 'Diğer', exact: true }).click()
    await page.getByRole('button', { name: 'Davet et', exact: true }).click()
    await page.evaluate(() => { Object.defineProperty(navigator.clipboard, 'writeText', { value: async text => { window.copiedChallenge = text }, configurable: true }) })
    await page.getByRole('button', { name: 'Rekorumu geç', exact: true }).click()
    assert.match(await page.evaluate(() => window.copiedChallenge), /Rekorumu geç:.*\/play/)
    await page.getByRole('button', { name: 'Rövanş iste', exact: true }).click()
    assert.match(await page.evaluate(() => window.copiedChallenge), /Rövanşa var mısın\?.*\/play/)
    await noScroll(page, 'sharing')
    if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-sharing.png`) })
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Sonucu resim olarak kaydet' }).click()
    assert.match((await download).suggestedFilename(), /-sonuc.png$/)
    await context.route('https://wa.me/**', route => route.fulfill({ body: 'Paylaşım denemesi' }))
    const popup = page.waitForEvent('popup')
    await page.getByRole('button', { name: 'WhatsApp ile paylaş', exact: true }).click()
    const shared = await popup
    await shared.waitForURL(/wa\.me/)
    assert.ok(new URL(shared.url()).searchParams.get('text').includes(`/${slug}/play`))
    await shared.close()
    await page.locator('.seasonal-sharing .modal-close').click()
    await page.getByRole('button', { name: 'Hemen başla', exact: true }).click()
    await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe').ready)
    assert.equal(await page.evaluate(() => window.gameState.phase), 'results', 'one ready person must not cut another person’s results short')
    await other.getByRole('button', { name: 'Hemen başla', exact: true }).click()
    await page.waitForFunction(() => window.gameState?.phase === 'playing' && window.gameState.round === 2)
    assert.equal(await page.getByRole('button', { name: 'Deneme', exact: true }).isVisible(), false)
    await clock(250_000)
    await page.waitForFunction(() => window.gameState?.phase === 'results' && window.gameState.round === 2)
    assert.equal(await page.evaluate(() => window.gameState.next), 0, 'a completely idle round must not keep enrolling people')
    assert.equal(await page.getByRole('button', { name: 'Aradasın', exact: true }).isDisabled(), true)
    await page.locator('.round-progress').waitFor({ state: 'visible' })
    const preservedBest = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith('seasonal-best-v1:'))))
    assert.deepEqual(preservedBest, Object.fromEntries(Object.entries(storedProgress).filter(([key]) => key.startsWith('seasonal-best-v1:'))), 'an idle loss does not replace the real best used by record challenges')
    await pause(false)
    await page.getByRole('button', { name: 'Diğer', exact: true }).click()
    await page.getByRole('button', { name: 'Özel oda oluştur', exact: true }).click()
    await page.waitForURL(/[?&]room=[a-f0-9]{16}/)
    await page.getByLabel('Adın', { exact: true }).waitFor()
    await noScroll(page, 'private-room join')
    const capacity = slug === 'sila-yolu' ? 20 : 12
    await page.evaluate(async names => {
      window.capacityPeers = await Promise.all(names.map(name => new Promise((resolve, reject) => {
        const url = new URL(location.pathname.replace(/\/play$/, '/party'), location.origin)
        url.protocol = 'ws:'
        url.searchParams.set('room', new URLSearchParams(location.search).get('room'))
        url.searchParams.set('play', '')
        url.searchParams.set('session', crypto.randomUUID())
        const socket = new window.NativeWebSocket(url)
        socket.onopen = () => socket.send(JSON.stringify({ type: 'join', name, text: 'katıl' }))
        socket.onerror = () => reject(new Error('Capacity-test participant failed to connect'))
        socket.onmessage = event => {
          const state = JSON.parse(event.data)
          if (state.type === 'error') reject(new Error(state.message))
          if (state.self === name) resolve(socket)
        }
      })))
    }, ['Ada', 'Bora', 'Cem', 'Deniz', 'Ece', 'Efe', 'Elif', 'Emir', 'Esra', 'Hale', 'İpek', 'Lale', 'Mert', 'Naz', 'Oya', 'Pelin', 'Selin', 'Umut', 'Yağmur'].slice(0, capacity - 1))
    await page.getByLabel('Adın', { exact: true }).fill('Zühal İÖÜĞŞ')
    await page.locator('.seasonal-join button[type=submit]').click()
    await page.waitForFunction(count => window.gameState?.self === 'Zühal İÖÜĞŞ' && window.gameState.count === count, capacity)
    await clock(10_100)
    await page.waitForFunction(() => window.gameState?.phase === 'playing')
    await clock(250_000)
    await page.waitForFunction(() => window.gameState?.phase === 'results')
    await page.locator('.seasonal-results').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.querySelector('.seasonal-app').dataset.revealComplete === 'true')
    assert.equal(await page.locator('.invitation').isVisible(), false, 'the invitation greeting must not cover the results heading')
    assert.equal((await resultRows()).length, 1, 'even a full room keeps the default scene clear')
    await checkpoint('maximum-capacity-results-scene')
    await page.getByRole('button', { name: 'Puanları gör', exact: true }).click()
    assert.equal(await page.locator('.seasonal-results li').count(), capacity)
    assert.equal(await page.evaluate(() => window.gameState.players.at(-1).name), 'Zühal İÖÜĞŞ', 'the capacity test puts the own player last, not conveniently near the top')
    assert.equal((await resultRows()).find(row => row.self)?.full, true, `${slug}: own last-place row is fully visible at maximum capacity`)
    assert.equal((await resultRows()).find(row => row.self)?.contentFull, true, `${slug}: all own score components fit inside the maximum-capacity row`)
    const scrollable = page.locator('.seasonal-results ol').filter({ hasNot: page.locator('li.is-self') }).first()
    const hasOverflow = await scrollable.evaluate(node => node.scrollHeight > node.clientHeight + 1)
    if (hasOverflow) {
      assert.equal(await page.getByText('Diğer oyuncular için kaydır', { exact: true }).isVisible(), true)
      await scrollable.evaluate(node => { node.scrollTop = node.scrollHeight })
      assert.ok(await scrollable.evaluate(node => node.scrollTop > 0), 'the remaining rankings actually scroll')
      assert.equal((await resultRows()).find(row => row.self)?.full, true, 'own row remains fully visible while the other rankings scroll')
      await scrollable.evaluate(node => { node.scrollTop = 0 })
    }
    await iftarParts()
    await nameInk('maximum-capacity results')
    await noScroll(page, 'maximum-capacity results')
    if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-results-max.png`) })
    const fallback = await context.newPage()
    await fallback.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
        return kind.startsWith('webgl') ? null : getContext.call(this, kind, ...args)
      }
    })
    await fallback.goto(`${base}/${slug}/play`)
    await fallback.getByRole('heading', { name: '3B görünüm açılamadı', exact: true }).waitFor()
    assert.equal(await fallback.locator('.seasonal-join button[type=submit]').isDisabled(), true)
    await noScroll(fallback, 'WebGL unavailable')
    await context.close(); await otherContext.close()
  }
  assert.deepEqual(errors, [])
  assertPortraitChecks()
  console.log(process.env.PORTRAIT_TEXT_FIXTURES_ONLY === '1'
    ? `Passed: ${games.length} synthetic presentation text-fixture set(s), preceded by real joins and round start; not full gameplay evidence.`
    : `Passed: ${games.length} multiplayer scene flow(s), reload, bots, object actions, read-only capture, reduced motion, results, PNG sharing, rematch, WebGL fallback and phase no-scroll assertions.`)
} finally {
  await browser?.close()
  server.kill()
}
