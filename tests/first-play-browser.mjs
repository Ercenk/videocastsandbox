import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { portraitCheckpoint, keyboardJoinCheckpoint, collectPortraitCheck, assertPortraitChecks } from './mobile-layout.mjs'

// Deliberately uses the real running preview, with no clock overrides.
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:5173'
const artifacts = process.env.ARTIFACT_DIR
if (artifacts) await mkdir(artifacts, { recursive: true })
const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
const report = []
const errors = []
try {
  await Promise.all((process.env.GAMES?.split(',') ?? ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi']).map(async slug => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    const page = await context.newPage()
    const checkpoint = phase => collectPortraitCheck(() => portraitCheckpoint(page, { slug, phase, artifacts }))
    page.on('pageerror', error => errors.push(`${slug}: ${error.message}`))
    await page.addInitScript(() => {
      window.commands = []
      window.WebSocket = class extends WebSocket {
        constructor(...args) {
          super(...args); window.gameSocket = this
          this.addEventListener('message', event => {
            const state = JSON.parse(event.data)
            if (state.type === 'state') window.gameState = state
          })
        }
        send(data) {
          const command = JSON.parse(data)
          if (command.type === 'join' || command.type === 'action') window.commands.push(command)
          super.send(data)
        }
      }
    })
    await page.goto(`${base}/${slug}/play?room=${randomBytes(8).toString('hex')}`)
    await page.locator('.world-canvas').waitFor()
    const steps = new Set()
    let number = 0, lastTap = 0, stableStep = '', stableSince = 0
    async function guidedStep(practice) {
      const view = await page.evaluate(() => {
        const visible = node => !!node?.getClientRects().length && getComputedStyle(node).visibility !== 'hidden'
        const panel = document.querySelector('.coach-panel'), target = document.querySelector('[data-coach-target="true"]')
        if (!visible(panel) || !visible(target)) return
        const p = panel.getBoundingClientRect(), r = target.getBoundingClientRect()
        const copy = panel.querySelector('.coach-copy')
        const duplicates = '.object-feedback, .greeting-cue, .greeting-target-label, .greeting-tray-label, .greeting-steps, .doorway-line, .world-cue, .world-pop, .sila-pickup-feedback'
        const disjoint = (a, b) => a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom
        const cargo = document.querySelector('.sila-cargo')
        return {
          marker: panel.dataset.step, instruction: copy.textContent,
          noScroll: document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth,
          fits: p.left >= 0 && p.right <= innerWidth && p.top >= 0 && p.bottom <= innerHeight && panel.scrollWidth <= panel.clientWidth,
          slim: p.height <= innerHeight * .19,
          line: copy.getBoundingClientRect().height <= parseFloat(getComputedStyle(copy).lineHeight) * 1.1,
          friend: visible(panel.querySelector('.coach-friend svg')),
          duplicates: [...document.querySelectorAll(duplicates)].filter(visible).length,
          duplicateName: [...document.querySelectorAll('.world-label')].some(node => node.textContent === 'Sen · Sen'),
          goal: visible(panel.querySelector('.coach-goal')),
          horizonClear: p.bottom < innerHeight * .38,
          hudClear: [...document.querySelectorAll('.seasonal-hero, .sila-sign, .sila-cargo')].filter(visible).every(node => disjoint(p, node.getBoundingClientRect())),
          cargoClear: !cargo || [...document.querySelectorAll('.sila-lane-target')].every(node => disjoint(cargo.getBoundingClientRect(), node.getBoundingClientRect())),
          targetClear: disjoint(p, r), description: target.getAttribute('aria-describedby'),
          button: target.matches('button'), shadow: getComputedStyle(target).boxShadow, enabled: !target.disabled,
          touchSized: r.width >= 44 && r.height >= 44, x: r.x + r.width / 2, y: r.y + r.height / 2,
          hit: !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('[data-coach-target="true"]'),
        }
      })
      if (!view) return
      const marker = view.marker
      if (!marker || marker === 'complete') return
      const step = `${marker}:${view.instruction}`
      if (step !== stableStep) { stableStep = step; stableSince = Date.now(); return }
      if (Date.now() - stableSince < 200) return
      assert.equal(view.noScroll, true, `${slug}: practice/play has no page scroll`)
      assert.equal(view.fits, true, `${slug}: the complete instruction and controls fit the viewport`)
      assert.equal(view.slim, true, `${slug}: coaching is a slim bubble, not a page-sized card`)
      assert.equal(view.line, true, `${slug}: the instruction stays on one readable line`)
      assert.equal(view.friend, true, `${slug}: a friendly illustrated character gives the instruction`)
      assert.equal(view.duplicates, 0, `${slug}: the active coaching instruction has no duplicate messages`)
      assert.equal(view.duplicateName, false)
      assert.equal(view.hudClear, true, `${slug}: coaching leaves the timer and scene counters uncovered`)
      if (steps.size > 1) assert.equal(view.goal, false, `${slug}: practice goal appears only on step one; current=${step}`)
      if (slug === 'sila-yolu') {
        assert.equal(view.horizonClear, true, 'the road horizon stays uncovered')
        assert.equal(view.cargoClear, true, 'cargo never covers a steering target')
      }
      assert.equal(view.targetClear, true, `${slug}: the complete taught object remains uncovered`)
      assert.match(view.description, /coach-instruction/, `${slug}: the highlighted object has the same screen-reader instruction`)
      if (view.button) assert.notEqual(view.shadow, 'none', `${slug}: actual highlight and dimming survive scene redraws`)
      if (practice && !steps.has(step)) {
        steps.add(step)
        const path = `${slug}-practice-${String(++number).padStart(2, '0')}.png`
        await checkpoint(`practice-${String(number).padStart(2, '0')}-${marker}`)
        if (artifacts) await page.screenshot({ path: join(artifacts, path) })
        report.push({ slug, practiceStep: step, instruction: view.instruction, screenshot: path })
      }
      if (marker.endsWith(':wait') || Date.now() - lastTap < 650) return
      assert.equal(view.enabled, true, `${slug}: an actionable highlighted object is enabled`)
      assert.equal(view.touchSized, true, `${slug}: highlighted target is touch-sized`)
      assert.equal(view.hit, true, `${slug}: instruction does not cover its actual target`)
      const stillCurrent = await page.evaluate(([marker, text]) => {
        const panel = document.querySelector('.coach-panel')
        return !panel.hidden && panel.dataset.step === marker && panel.querySelector('.coach-copy').textContent === text
      }, [marker, view.instruction])
      if (!stillCurrent) return
      const currentTarget = await page.locator('[data-coach-target="true"]').boundingBox()
      if (!currentTarget) return
      await page.touchscreen.tap(currentTarget.x + currentTarget.width / 2, currentTarget.y + currentTarget.height / 2)
      lastTap = Date.now()
    }
    const practiceDeadline = Date.now() + 75_000
    while (!await page.getByRole('button', { name: 'Oyuna hazırım', exact: true }).isVisible()) {
      assert.ok(Date.now() < practiceDeadline, `${slug}: practice must be completable by following only highlighted objects; last: ${await page.locator('.coach-copy').innerText()}`)
      await guidedStep(true)
      await page.waitForTimeout(100)
    }
    assert.deepEqual(await page.evaluate(() => window.commands), [], `${slug}: practice never sends a real join or action`)
    assert.equal(await page.evaluate(() => window.gameState?.count), 0, `${slug}: practice consumes no shared seat or round`)
    await checkpoint('practice-complete')
    if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-practice-complete.png`) })
    await page.getByRole('button', { name: 'Oyuna hazırım', exact: true }).click()
    await checkpoint('join')
    await collectPortraitCheck(() => keyboardJoinCheckpoint(page, { slug, artifacts }))
    if (process.env.PRACTICE_ONLY === '1') {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.getByRole('button', { name: 'Nasıl oynanır? Alıştırmayı aç', exact: true }).click()
      assert.equal(await page.locator('.coach-pointer').evaluate(node => getComputedStyle(node).animationName), 'none', `${slug}: reduced-motion practice has a static pointer`)
      await page.getByRole('button', { name: 'Alıştırmayı atla', exact: true }).click()
      assert.equal(await page.locator('.seasonal-join').isVisible(), true, `${slug}: replay can be skipped without joining`)
      await page.reload()
      await page.locator('.seasonal-join').waitFor({ state: 'visible' })
      assert.equal(await page.locator('.coach-panel').isVisible(), false, `${slug}: completion/skip is remembered after reload`)
      await context.close()
      return
    }
    await page.getByLabel('Adın', { exact: true }).fill('İlk Oyuncu')
    await page.locator('.seasonal-join button[type=submit]').click()
    await page.waitForFunction(() => window.gameState?.self === 'İlk Oyuncu')
    await checkpoint('lobby')
    assert.equal(await page.locator('.round-goal').isVisible(), true, `${slug}: the goal is visible before a round`)
    const start = Date.now()
    const deadline = start + 265_000
    while (await page.evaluate(() => window.gameState?.phase !== 'results')) {
      assert.ok(Date.now() < deadline, `${slug}: unaccelerated round must finish`)
      await guidedStep(false)
      await page.waitForTimeout(100)
    }
    const outcome = await page.evaluate(() => {
      const p = window.gameState.players.find(player => player.name === 'İlk Oyuncu')
      return { visits: p.visits.length, presents: p.trunk.length, guests: p.guests.length, score: p.score,
        bots: window.gameState.players.filter(player => player.bot).map(player => ({ visits: player.visits.length, sweets: player.sweets, score: player.score })) }
    })
    assert.ok(outcome[slug === 'bayram-ziyareti' ? 'visits' : slug === 'sila-yolu' ? 'presents' : 'guests'] > 0, `${slug}: visible guidance must lead to a completed visit, auto gift or seated guest`)
    assert.equal(await page.evaluate(() => window.commands.some(command => command.action?.kind === 'collect')), false, `${slug}: driving never needs a gift tap`)
    await page.waitForTimeout(4600)
    await checkpoint('results')
    if (artifacts) await page.screenshot({ path: join(artifacts, `${slug}-first-round-results.png`) })
    const before = await page.evaluate(() => JSON.stringify(window.gameState.totals))
    await page.getByRole('button', { name: 'Nasıl oynanır? Alıştırmayı aç', exact: true }).click()
    await page.getByRole('button', { name: 'Alıştırmayı atla', exact: true }).click()
    await page.locator('.seasonal-results').waitFor({ state: 'visible' })
    assert.equal(await page.evaluate(() => JSON.stringify(window.gameState.totals)), before, `${slug}: replay cannot change scores`)
    report.push({ slug, unacceleratedSeconds: Math.round((Date.now() - start) / 1000), ...outcome })
    console.log(JSON.stringify(report.at(-1)))
    await context.close()
  }))
  assert.deepEqual(errors, [], 'no browser runtime errors')
  assertPortraitChecks()
  if (artifacts) await writeFile(join(artifacts, process.env.PRACTICE_ONLY === '1' ? 'practice-evidence.json' : 'first-play-evidence.json'), JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}
