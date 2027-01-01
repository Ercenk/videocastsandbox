import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { portraitViewports } from './mobile-layout.mjs'

// Source-only, disposable Vite servers; no dist rebuild or live room mutation.
const artifacts = process.env.POOL_LAYOUT_ARTIFACTS
if (artifacts) await mkdir(artifacts, { recursive: true })
const baseline = execFileSync('git', ['show', '1e124d2:src/style.css'], { encoding: 'utf8' })
const servers = []
let browser
const failures = [], evidence = [], errors = []
const state = {
  type: 'state', now: Date.now(), count: 10,
  guests: Array.from({ length: 10 }, (_, i) => ({
    name: i === 0 ? 'long_public_handle' : `guest${i}`,
    joinedAt: 0, coins: i * 100, vipUntil: 0, splashUntil: 0,
  })),
  hosts: [{ name: 'long_public_handle', coins: 12345 }],
  queue: [], dj: null,
  feed: [{ id: 'layout', name: 'long_public_handle', text: 'A readable pool comment', action: 'comment', coins: 0 }],
}

async function server(mode) {
  const app = await createServer({
    mode, server: { host: '127.0.0.1', port: 0, strictPort: true },
    plugins: [{
      name: 'pool-layout-routes',
      configureServer(app) {
        app.middlewares.use((req, _res, next) => {
          if (/^\/pool(?:\/play|\/studio)?$/.test(req.url)) req.url = '/index.html'
          next()
        })
      },
    }],
  })
  await app.listen()
  servers.push(app)
  return `http://127.0.0.1:${app.httpServer.address().port}`
}

async function view(origin, path, viewport, self = false) {
  const page = await browser.newPage({ viewport })
  page.on('pageerror', error => errors.push(error.message))
  await page.routeWebSocket('**/pool/party*', socket => {
    const reply = () => socket.send(JSON.stringify({ ...state, ...(self ? { self: 'long_public_handle' } : {}) }))
    reply()
    socket.onMessage(reply)
  })
  await page.route('**/availability', route => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ games: [{ slug: 'pool', quota: 80, taken: 10 }] }),
  }))
  await page.goto(origin + path)
  await page.locator('#wall li').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  return page
}

async function screenshot(page, name) {
  return page.screenshot({
    ...(artifacts ? { path: join(artifacts, `${name}.png`) } : {}),
    animations: 'disabled',
  })
}

async function snapshot(page) {
  return page.evaluate(() => {
    const result = {}
    for (const selector of ['body', 'main', '#scene', '#venue', '#people', '#names', '#wall', '#wall h2', '#wall li', '#booth', '#invitation', 'header', 'aside', '.live-bar', '#chat', '#sheet']) {
      result[selector] = [...document.querySelectorAll(selector)].map(node => {
        const rect = node.getBoundingClientRect(), style = getComputedStyle(node)
        return {
          rect: [rect.x, rect.y, rect.width, rect.height],
          display: style.display, font: style.font, mask: style.maskImage,
          background: style.background, border: style.border, transform: style.transform,
          canvas: node instanceof HTMLCanvasElement ? [node.width, node.height] : null,
        }
      })
    }
    return result
  })
}

async function compareBaseline(page, name) {
  const stylesheet = page.locator('style[data-vite-dev-id$="/src/style.css"]')
  assert.equal(await stylesheet.count(), 1)
  const current = await stylesheet.textContent()
  await stylesheet.evaluate((node, css) => { node.textContent = css }, baseline)
  const before = await snapshot(page)
  await screenshot(page, `${name}-before`)
  await stylesheet.evaluate((node, css) => { node.textContent = css }, current)
  const after = await snapshot(page)
  await screenshot(page, `${name}-after`)
  assert.deepEqual(after, before, `${name}: released layout changed`)
  evidence.push({ name, unchanged: true, before, after })
}

async function check(page, phase, viewport) {
  const issues = await page.evaluate(({ phase, viewport }) => {
    const issues = []
    const rect = selector => document.querySelector(selector).getBoundingClientRect()
    const inside = box => box.left >= -1 && box.top >= -1 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1
    const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
    for (const selector of ['main', '#scene']) {
      const box = rect(selector)
      if (Math.abs(box.x) > 1 || Math.abs(box.y) > 1 || Math.abs(box.width - viewport.width) > 1 || Math.abs(box.height - viewport.height) > 1) issues.push(`${selector} not full bleed: ${JSON.stringify(box.toJSON())}`)
    }
    if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) issues.push('document overflow')
    const root = phase === 'gifts' ? document.querySelector('#sheet') : document
    const controls = [...root.querySelectorAll('button, input, a.pool-home')].filter(node => node.getClientRects().length && !node.closest('[hidden]'))
    for (const node of controls) {
      const box = node.getBoundingClientRect()
      if (!inside(box) || box.width < 43.9 || box.height < 43.9) issues.push(`unusable control ${node.id || node.getAttribute('aria-label')}: ${JSON.stringify(box.toJSON())}`)
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      if (hit !== node && !node.contains(hit)) issues.push(`occluded control ${node.id || node.getAttribute('aria-label')}`)
    }
    if (phase !== 'gifts') {
      const hud = [...document.querySelector('.live-bar').children]
      for (const node of hud) if (!inside(node.getBoundingClientRect())) issues.push('header outside viewport')
      for (let i = 0; i < hud.length; i++) for (let j = i + 1; j < hud.length; j++) {
        if (overlap(hud[i].getBoundingClientRect(), hud[j].getBoundingClientRect())) issues.push('header items overlap')
      }
    }
    if (phase === 'joined') {
      const composer = rect('#chat')
      for (const node of document.querySelectorAll('#names > div:not([hidden])')) {
        if (!inside(node.getBoundingClientRect()) || overlap(node.getBoundingClientRect(), composer)) issues.push(`name clipped or composer-obscured: ${node.textContent}`)
        if (parseFloat(getComputedStyle(node).fontSize) < 11.9) issues.push(`name too small: ${getComputedStyle(node).fontSize}`)
      }
      const wall = rect('#wall')
      if (!inside(wall) || overlap(wall, rect('.live-bar')) || overlap(wall, composer)) issues.push('wall obstructed')
      for (const node of document.querySelectorAll('#wall li, #wall li strong')) {
        if (parseFloat(getComputedStyle(node).fontSize) < 11.9) issues.push('wall text too small')
      }
    }
    return issues
  }, { phase, viewport })
  evidence.push({ phase, viewport, issues })
  failures.push(...issues.map(issue => `${viewport.width}x${viewport.height} ${phase}: ${issue}`))
}

try {
  for (const path of ['src/main.ts', 'src/play.html', 'games/pool/client.ts', 'games/pool/stage.ts', 'games/pool/stage.css', 'games/pool/venue.ts', 'games/pool/people.ts']) {
    let source = (await readFile(path, 'utf8')).replaceAll('\r\n', '\n')
    if (path === 'src/main.ts') {
      const home = "  const home = document.createElement('a')\n  home.href = '/'; home.className = 'pool-home'; home.setAttribute('aria-label', 'Oyunlara dön')\n  home.append(createElement(House))\n  $('.live-bar').append(home)\n"
      assert.ok(source.includes("function playtest() {\n  document.body.className = 'play'\n  $('main').insertAdjacentHTML('beforeend', playHTML)\n" + home), 'home belongs only to the hosted play UI')
      source = source.replace('Volume2, House, createIcons', 'Volume2, createIcons').replace(home, '')
      const places = `  const places = placeIndicator(true)
  $('#join').prepend(places)
  let awaitingPlace = false
  const availability = watchAvailability(values => {
    const value = values?.find(value => value.slug === slug)
    showAvailablePlaces(places, value)
    if (awaitingPlace && value && value.taken < value.quota && !$('#join').hidden && socket?.readyState === WebSocket.OPEN) {
      $<HTMLFormElement>('#join').requestSubmit()
    }
  })
  quotaRefused = () => { awaitingPlace = true; void availability.refresh() }
`
      assert.ok(source.includes('  phrase.maxLength = join.word.length\n' + places), 'available spaces belong only to the hosted join UI')
      source = source.replace("import { placeIndicator, showAvailablePlaces, watchAvailability } from './availability-client.ts'\n", '')
        .replace('let quotaRefused: (() => void) | undefined\n', '').replace(places, '')
        .replace('    awaitingPlace = false\n', '')
        .replace("      if (play && 'code' in message && message.code === 'quota-full') quotaRefused?.()\n", '')
    }
    assert.equal(
      source,
      execFileSync('git', ['show', `1e124d2:${path}`], { encoding: 'utf8' }).replaceAll('\r\n', '\n'),
      `${path}: released capture module changed`,
    )
    evidence.push({ path, releasedSourceUnchanged: true })
  }
  const hosted = await server('hosted'), studio = await server('development')
  browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
  for (const viewport of portraitViewports) {
    const name = `${viewport.width}x${viewport.height}`
    const page = await view(hosted, '/pool/play', viewport)
    await page.getByText('70 yer boş', { exact: true }).waitFor()
    await screenshot(page, `${name}-join`)
    await check(page, 'join', viewport)
    await page.close()
    const joined = await view(hosted, '/pool/play', viewport, true)
    await screenshot(joined, `${name}-joined`)
    await check(joined, 'joined', viewport)
    await joined.getByRole('button', { name: 'Open simulated gifts' }).click()
    await screenshot(joined, `${name}-gifts`)
    await check(joined, 'gifts', viewport)
    assert.equal(await joined.locator('#gifts button').count(), 4)
    await joined.getByRole('button', { name: 'Close simulated gifts' }).click()
    await joined.getByLabel('Comment', { exact: true }).fill('Still usable')
    await joined.getByRole('button', { name: 'Send comment' }).click()
    await joined.close()
  }
  for (const [name, origin, path, viewport, self] of [
    ['capture-1080x1920', hosted, '/pool', { width: 1080, height: 1920 }, false],
    ['desktop-play-1440x960', hosted, '/pool/play', { width: 1440, height: 960 }, true],
    ['studio-1366x870', studio, '/pool/studio', { width: 1366, height: 870 }, false],
  ]) {
    const page = await view(origin, path, viewport, self)
    await compareBaseline(page, name)
    if (name.startsWith('capture')) {
      assert.deepEqual(await page.locator('#scene').boundingBox(), { x: 0, y: 0, width: 1080, height: 1920 })
      assert.equal(await page.locator('button, input').count(), 0)
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(failures, [], failures.join('\n'))
  console.log('Passed: nine Pool portrait sizes × join/joined/gifts; composer, names, wall; released capture/desktop/studio geometry unchanged.')
} finally {
  if (artifacts) await writeFile(join(artifacts, 'geometry.json'), JSON.stringify({ baseline: '1e124d2', failures, errors, evidence }, null, 2))
  await browser?.close()
  await Promise.all(servers.map(app => app.close()))
}
