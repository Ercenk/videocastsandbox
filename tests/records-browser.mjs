import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { RecordStore, initializeRecords } from '../server/records.ts'
import { listedGames } from '../src/seasonal-records.ts'
import { assertMobileLayout, portraitViewports } from './mobile-layout.mjs'

const directory = await mkdtemp(join(tmpdir(), 'seasonal-record-browser-'))
const file = join(directory, 'records.json')
initializeRecords(file)
const seeded = new RecordStore(file), finished = Date.now()
for (const game of listedGames) {
  const base = game === 'bayram-ziyareti' ? 8 : 300
  const entries = ['Ali', 'Bora', 'Cem', 'Ayşe'].map((name, index) => ({
    game, name, score: base + (3 - index), elapsed: 150_000,
    ...(game === 'bayram-ziyareti' ? { sweets: 30 } : {}), boosted: false, finished,
  }))
  entries.push({ ...entries[0], name: 'Deniz', boosted: true })
  assert.equal(seeded.record(entries, finished), true)
}
seeded.stop()
const port = 5307, clockPort = port - 1
const server = spawn(process.execPath, ['--input-type=module', '-e', `
  import { preview } from 'vite';
  import { createServer } from 'node:http';
  import { attachParty } from './server/transport.ts';
  let now = Date.now(); Date.now = () => now;
  const app = await preview({preview:{host:'127.0.0.1',port:${port},strictPort:true}});
  createServer((req,res) => {
    if (req.method === 'POST' && req.url.startsWith('/clock?ms=')) {
      now += Number(new URL(req.url, 'http://localhost').searchParams.get('ms'));
      res.end(String(now));
    } else res.writeHead(404).end();
  }).listen(${clockPort},'127.0.0.1');
  attachParty(app.httpServer); console.log('ready');
`], { env: { ...process.env, SUNDOWN_RECORDS_FILE: file }, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw new Error('Record test server exited') })])
  browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
  const artifacts = process.env.ARTIFACT_DIR
  if (artifacts) await mkdir(artifacts, { recursive: true })
  const errors = []
  for (const slug of listedGames) {
    const context = await browser.newContext({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await context.addInitScript(slug => {
      localStorage.setItem(`practice-v1:${slug}`, 'complete')
      localStorage.setItem(`guided-round-v1:${slug}`, 'complete')
      window.WebSocket = class extends WebSocket {
        constructor(...args) {
          super(...args)
          window.gameSocket = this
          this.addEventListener('message', event => {
            const state = JSON.parse(event.data)
            if (state.type === 'state') window.gameState = state
          })
        }
        send(data) { (window.sentCommands ??= []).push(data); super.send(data) }
      }
    }, slug)
    await page.goto(`http://127.0.0.1:${port}/${slug}/play`)
    await page.waitForFunction(() => window.gameState?.records?.available)
    const consent = page.getByRole('button', { name: 'Listede gösterme', exact: true })
    assert.equal(await consent.isVisible(), true, 'default listing is disclosed with an equally visible one-tap off')
    assert.match(await page.locator('.seasonal-join .listing-disclosure').innerText(), /adın|Adın/)
    await consent.click()
    assert.match(await page.locator('.seasonal-join .listing-disclosure').innerText(), /listelenmeyecek/)
    await page.reload()
    await page.getByRole('button', { name: 'Listede göster', exact: true }).click()
    await page.getByRole('button', { name: 'Rekorlar', exact: true }).click()
    await page.getByRole('dialog', { name: 'Günlük ve haftalık rekorlar' }).waitFor()
    assert.equal(await page.locator('.top-list-winner').count(), 3)
    assert.equal(await page.locator('.top-list-winner [data-crown]').count(), 1)
    assert.ok(await page.locator('.top-list-score svg').count() >= 3, 'score units are pictured, not bare number pairs')
    assert.match(await page.locator('.top-list-reset').innerText(), /Türkiye/)
    await page.getByRole('button', { name: 'Destekli', exact: true }).click()
    assert.equal(await page.locator('.top-list-winner').count(), 1)
    assert.match(await page.locator('.top-list-podium').innerText(), /Deniz/)
    await page.getByRole('button', { name: 'Rekor listesini kapat', exact: true }).click()
    await page.getByLabel('Adın', { exact: true }).fill('Ayşe')
    await page.locator('.seasonal-join button[type=submit]').click()
    await page.waitForFunction(() => window.gameState?.self === 'Ayşe')
    assert.equal(await page.evaluate(() => window.gameState.players.find(p => p.name === 'Ayşe').listing), true)
    await page.evaluate(slug => localStorage.removeItem(`listing-notice-v1:${slug}`), slug)
    await page.reload()
    await page.getByRole('dialog', { name: 'Rekor listesi bilgisi' }).waitFor()
    await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe')?.listing === false)
    await page.getByRole('button', { name: 'Tamam, oyuna dön', exact: true }).click()
    await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe')?.listing === true)
    const secondTab = await context.newPage()
    await secondTab.goto(`http://127.0.0.1:${port}/${slug}/play?room=0123456789abcdef`)
    await secondTab.getByLabel('Adın', { exact: true }).fill('Ayşe')
    await secondTab.locator('.seasonal-join button[type=submit]').click()
    await secondTab.waitForFunction(() => window.gameState?.self === 'Ayşe')
    await secondTab.getByRole('button', { name: 'Rekorlar', exact: true }).click()
    await page.getByRole('button', { name: 'Diğer', exact: true }).click()
    await page.getByRole('button', { name: 'Deneme', exact: true }).click()
    await page.getByRole('button', { name: 'Sonraki sonuçlarımı listeleme', exact: true }).click()
    assert.equal(await page.evaluate(slug => localStorage.getItem(`listing-choice-v1:${slug}`), slug), 'off', 'settings opt-out also updates the remembered choice')
    await secondTab.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe')?.listing === false, undefined, { timeout: 3000 })
    await secondTab.getByRole('button', { name: 'Listede göster', exact: true }).waitFor({ timeout: 3000 })
    await secondTab.evaluate(() => { window.previousSocket = window.gameSocket; window.sentCommands = []; window.gameSocket.close() })
    await secondTab.waitForFunction(() => window.gameSocket !== window.previousSocket && window.gameSocket.readyState === WebSocket.OPEN)
    await secondTab.waitForTimeout(200)
    assert.equal(await secondTab.evaluate(() => window.sentCommands.some(data => data.includes('"kind":"listing"') && data.includes('"enabled":true'))), false, 'an already-open tab never re-enables the device opt-out on reconnect')
    await page.getByRole('button', { name: 'Destekleri kapat', exact: true }).click()
    await secondTab.close()
    await page.getByRole('button', { name: 'Rekorlar', exact: true }).click()
    await page.getByRole('button', { name: 'Listede göster', exact: true }).click()
    await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe')?.listing === true)
    await page.getByRole('button', { name: 'Listede gösterme', exact: true }).click()
    await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe')?.listing === false)
    await page.waitForFunction(() => document.querySelector('.top-list-listing-status').textContent.length > 0)
    assert.match(await page.locator('.top-list-listing-status').innerText(), /liste|silin|doğrula/)
    await page.getByRole('button', { name: 'Listede göster', exact: true }).click()
    await page.waitForFunction(() => window.gameState.players.find(p => p.name === 'Ayşe')?.listing === true)
    assert.equal(await page.getByRole('button', { name: 'Destekli', exact: true }).getAttribute('aria-pressed'), 'false', 'a new page starts in the unboosted category')
    await page.getByRole('button', { name: 'Desteksiz', exact: true }).click()
    assert.match(await page.locator('.top-list-summary').innerText(), /4\.\/4.*Cem.*1 (ziyaret|puan) fark/)
    for (const viewport of portraitViewports) {
      await page.setViewportSize(viewport)
      await page.waitForTimeout(180)
      await assertMobileLayout(page, { slug, phase: 'top-list-lobby' })
      const pin = await page.evaluate(() => ({
        row: document.querySelector('.top-list-own').getBoundingClientRect().toJSON(),
        panel: document.querySelector('.seasonal-top-list').getBoundingClientRect().toJSON(),
      }))
      assert.ok(pin.row.height >= 44 && pin.row.top >= pin.panel.top && pin.row.bottom <= pin.panel.bottom, 'the entire own row stays pinned inside the list')
      assert.match(await page.locator('.top-list-own').innerText(), /Ayşe/)
      if (artifacts && [320, 375, 430].includes(viewport.width)) {
        await page.screenshot({ path: join(artifacts, `${slug}-top-list-${viewport.width}x${viewport.height}.png`) })
      }
    }
    await page.getByRole('button', { name: 'Bu hafta', exact: true }).click()
    assert.match(await page.locator('.top-list-summary').innerText(), /4\.\/4/)
    await page.getByRole('button', { name: 'Rekor listesini kapat', exact: true }).click()
    await fetch(`http://127.0.0.1:${clockPort}/clock?ms=10100`, { method: 'POST' })
    await page.waitForFunction(() => window.gameState.phase === 'playing')
    assert.equal(await page.locator('.seasonal-top-list').isVisible(), false, 'lists never obscure a live round')
    await fetch(`http://127.0.0.1:${clockPort}/clock?ms=${slug === 'sila-yolu' ? 250_000 : 190_000}`, { method: 'POST' })
    await page.waitForFunction(() => window.gameState.phase === 'results')
    await page.waitForFunction(() => document.querySelector('.seasonal-app').dataset.revealComplete === 'true')
    await page.locator('.seasonal-results').waitFor({ state: 'visible' })
    for (const viewport of portraitViewports) {
      await page.setViewportSize(viewport)
      await page.waitForTimeout(180)
      assert.equal(await page.locator('.results-ranking').isVisible(), false)
      assert.equal(await page.locator('.seasonal-results li:visible').count(), 1)
      await assertMobileLayout(page, { slug, phase: 'results-scene' })
      assert.equal(await page.getByRole('button', { name: 'Rekorlar', exact: true }).count(), 1, 'results have one records entry point')
      assert.equal(await page.getByRole('button', { name: 'Deneme', exact: true }).count(), 0)
      assert.equal(await page.getByRole('button', { name: 'Davet et', exact: true }).count(), 0)
      assert.equal(await page.getByRole('button', { name: 'Diğer', exact: true }).count(), 1)
      if (slug === 'bayram-ziyareti') {
        assert.equal(await page.locator('.player-name[data-podium-rank]').count(), 3, 'the three actual winners remain visibly named in the scene')
        const scene = await page.evaluate(() => ({
          top: document.querySelector('.results-own').getBoundingClientRect().bottom,
          bottom: document.querySelector('.results-view-actions').getBoundingClientRect().top,
          winners: [...document.querySelectorAll('.player-name[data-podium-rank]')].map(node => ({
            top: node.getBoundingClientRect().top, bottom: node.getBoundingClientRect().bottom,
            visible: getComputedStyle(node).visibility !== 'hidden',
          })),
        }))
        if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-podium-check-${viewport.width}x${viewport.height}.png`) })
        assert.ok(scene.winners.every(row => row.visible && row.top >= scene.top + 4 && row.bottom < scene.bottom - 44), `the podium names and figures fit above the bottom controls, not behind them: ${JSON.stringify(scene)}`)
      }
      if (slug === 'sila-yolu') {
        assert.equal(await page.locator('.sila-home-city:visible').count(), 1, 'the hometown anchors the visible family welcome')
        const scene = await page.evaluate(() => ({
          top: document.querySelector('.results-own').getBoundingClientRect().bottom,
          bottom: document.querySelector('.results-view-actions').getBoundingClientRect().top,
          caption: document.querySelector('.sila-home-city').getBoundingClientRect().toJSON(),
        }))
        assert.ok(scene.caption.top >= scene.top + 4 && scene.caption.bottom < scene.bottom - 80, `the family head and body fit between the result and controls: ${JSON.stringify(scene)}`)
      }
      if (artifacts && [320, 375, 430].includes(viewport.width)) {
        await page.screenshot({ path: join(artifacts, `${slug}-winner-scene-${viewport.width}x${viewport.height}.png`) })
      }
      await page.getByRole('button', { name: 'Puanları gör', exact: true }).click()
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      if (await page.locator('.seasonal-results li:visible').count() !== (slug === 'sila-yolu' ? 8 : 6)) {
        console.log(await page.evaluate(() => ({
          app: document.querySelector('.seasonal-app').className,
          reveal: document.querySelector('.seasonal-app').dataset.revealComplete,
          children: [...document.querySelector('.seasonal-results').children].map(node => ({
            tag: node.tagName, class: node.className, hidden: node.hidden, style: node.getAttribute('style'),
            height: node.getBoundingClientRect().height, visibility: getComputedStyle(node).visibility, display: getComputedStyle(node).display,
          })),
          rows: [...document.querySelectorAll('.seasonal-results li')].map(node => ({ class: node.className, rank: node.dataset.rank, height: node.getBoundingClientRect().height, visibility: getComputedStyle(node).visibility })),
        })))
      }
      await assertMobileLayout(page, { slug, phase: 'results-table' })
      assert.equal(await page.locator('.seasonal-results li:visible').count(), slug === 'sila-yolu' ? 8 : 6)
      if (slug === 'iftar-sofrasi') {
        for (const row of await page.locator('.results-ranking li').all()) {
          assert.equal(await row.getByRole('img').count(), 4, 'all four cooking components remain visible')
          assert.doesNotMatch(await row.innerText(), /Bilgisaya…/)
        }
      }
      if (artifacts && [320, 375, 430].includes(viewport.width)) {
        await page.screenshot({ path: join(artifacts, `${slug}-result-table-${viewport.width}x${viewport.height}.png`) })
      }
      await page.getByRole('button', { name: 'Sahneye dön', exact: true }).click()
    }
    await page.getByRole('button', { name: 'Rekorlar', exact: true }).click()
    await assertMobileLayout(page, { slug, phase: 'top-list-results' })
    await page.getByRole('button', { name: 'Rekor listesini kapat', exact: true }).click()
    await context.close()
  }
  const saved = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(saved.entries.length, 15, 'one best per name and category, even after real authoritative zero-input finishes')
  for (const row of saved.entries) assert.deepEqual(Object.keys(row).sort(), [
    'boosted', 'elapsed', 'finished', 'game', 'name', 'score',
    ...(row.game === 'bayram-ziyareti' ? ['sweets'] : []),
  ].sort())
  assert.deepEqual(errors, [])
  console.log('Passed: opt-in admission, real stored daily/weekly categories and gaps, nine-size graphical lists, scene-first results and all component tables for three games.')
} finally {
  await browser?.close()
  server.kill()
  await rm(directory, { recursive: true, force: true })
}
