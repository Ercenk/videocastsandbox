import assert from 'node:assert/strict'
import { join } from 'node:path'

export const portraitViewports = [
  [320, 568], [360, 560], [360, 640], [375, 553], [375, 667],
  [390, 664], [390, 844], [412, 732], [430, 932],
].map(([width, height]) => ({ width, height }))

const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
const screenshotSizes = new Set(['320x568', '375x667', '430x932'])
const layoutFailures = []

// Diagnostic runs may finish the existing rules flow while retaining every failed geometry check.
export async function collectPortraitCheck(check) {
  try { return await check() } catch (error) {
    if (process.env.PORTRAIT_COLLECT !== '1') throw error
    layoutFailures.push(error.message)
    console.error(`PORTRAIT FAILURE: ${error.message}`)
  }
}

export function assertPortraitChecks() {
  assert.deepEqual(layoutFailures, [], layoutFailures.join('\n\n'))
}

export async function assertMobileLayout(page, { slug, phase, safeArea = false, travelling = false }) {
  const issues = await page.evaluate(({ slug, phase, safeArea, travelling }) => {
    const issues = [], tolerance = 1
    const rect = node => node.getBoundingClientRect()
    const box = node => {
      const r = rect(node)
      return `[${[r.x, r.y, r.width, r.height].map(value => value.toFixed(1)).join(',')}]`
    }
    const describe = node => `${node.tagName.toLowerCase()}.${String(node.className?.baseVal ?? node.className).trim().replace(/\s+/g, '.')} "${(node.getAttribute('aria-label') || node.textContent || '').trim().slice(0, 70)}"`
    const rendered = node => {
      if (!node?.getClientRects().length || node.closest('[hidden], [inert]')) return false
      for (let parent = node; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent)
        if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return false
      }
      return rect(node).width > 0 && rect(node).height > 0
    }
    const clippedRect = node => {
      const bounds = rect(node)
      let left = Math.max(0, bounds.left), right = Math.min(innerWidth, bounds.right)
      let top = Math.max(0, bounds.top), bottom = Math.min(innerHeight, bounds.bottom)
      for (let parent = node.parentElement; parent; parent = parent.parentElement) {
        // Root overflow clips the viewport, not the zero-height root box of a fixed-body page.
        if (parent === document.documentElement) continue
        const style = getComputedStyle(parent), clip = rect(parent)
        if (/auto|scroll|hidden|clip/.test(style.overflowX)) { left = Math.max(left, clip.left); right = Math.min(right, clip.right) }
        if (/auto|scroll|hidden|clip/.test(style.overflowY)) { top = Math.max(top, clip.top); bottom = Math.min(bottom, clip.bottom) }
      }
      return { left, right, top, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) }
    }
    const inside = (a, b) => a.left >= b.left - tolerance && a.right <= b.right + tolerance && a.top >= b.top - tolerance && a.bottom <= b.bottom + tolerance
    const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > tolerance && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > tolerance
    const viewport = { left: 0, right: innerWidth, top: safeArea ? 24 : 0, bottom: innerHeight - (safeArea ? 20 : 0) }
    const scene = document.querySelector('#scene')
    if (!scene) issues.push('missing #scene')
    else {
      const r = rect(scene)
      if (Math.abs(r.left) > tolerance || Math.abs(r.top) > tolerance || Math.abs(r.width - innerWidth) > tolerance || Math.abs(r.height - innerHeight) > tolerance) {
        issues.push(`#scene not full-bleed: ${JSON.stringify({ x: r.x, y: r.y, width: r.width, height: r.height, viewport: [innerWidth, innerHeight] })}`)
      }
    }
    if (document.documentElement.scrollWidth > innerWidth + tolerance || document.documentElement.scrollHeight > innerHeight + tolerance ||
        document.body.scrollWidth > innerWidth + tolerance || document.body.scrollHeight > innerHeight + tolerance || scrollX || scrollY) issues.push('document scroll/overflow')
    const keyboard = phase === 'keyboard-join' || phase === 'keyboard-submit'
    const modal = (['sharing', 'join'].includes(phase) || keyboard)
      ? document.querySelector(phase === 'sharing' ? '.seasonal-sharing:not([hidden])' : '.seasonal-join:not([hidden])')
      : null
    const root = modal || document
    const controls = [...root.querySelectorAll('button, input:not([type=hidden]), select, textarea, a[href], [role=button], [tabindex]:not([tabindex="-1"])')]
      .filter(rendered)
      .filter(node => !travelling || !node.matches('.world-target.house:disabled'))
      .filter(node => !keyboard || (phase === 'keyboard-join' ? node === document.activeElement : node.matches('button[type=submit]')))
    for (const node of controls) {
      const r = rect(node)
      if (r.width < 44 - .1 || r.height < 44 - .1) issues.push(`target <44px ${box(node)}: ${describe(node)}`)
      if (!inside(r, viewport)) issues.push(`target outside viewport/safe area ${box(node)}: ${describe(node)}`)
      if (!inside(r, clippedRect(node))) issues.push(`target clipped by ancestor ${box(node)}: ${describe(node)}`)
      if (node.matches('.world-target') && !node.disabled && !modal) {
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        if (!hit || !(hit === node || node.contains(hit))) issues.push(`gameplay target occluded at center: ${describe(node)} by ${hit && describe(hit)}`)
      }
    }
    for (let i = 0; i < controls.length; i++) for (let j = i + 1; j < controls.length; j++) {
      const a = controls[i], b = controls[j]
      if (a.contains(b) || b.contains(a)) continue
      const ar = rect(a), br = rect(b)
      const dx = Math.max(0, ar.left - br.right, br.left - ar.right)
      const dy = Math.max(0, ar.top - br.bottom, br.top - ar.bottom)
      if (Math.hypot(dx, dy) < 4 - .1) issues.push(`targets <4px apart: ${describe(a)} ${box(a)} / ${describe(b)} ${box(b)}`)
    }
    if (!modal) {
      const hud = [...document.querySelectorAll('.seasonal-hero, .round-goal, .coach-panel, .object-feedback, .sila-sign, .competition-sign, .sila-cargo, .sila-finish, .sila-welcome, .iftar-welcome, .session-status')].filter(rendered)
      for (const target of controls.filter(node => node.matches('.world-target'))) for (const panel of hud) {
        if (!panel.contains(target) && overlaps(rect(target), rect(panel))) issues.push(`HUD/coach/feedback overlaps target: ${describe(panel)} ${box(panel)} / ${describe(target)} ${box(target)}`)
      }
    }
    const textOwners = new Map()
    const ownerSelector = [
      '.target-badge', '.world-label', '.stove-state', '.stove-expiry',
      '.sila-cargo', '.sila-progress', '.sila-place', '.sila-ahead', '.sila-behind', '.competition-sign', '.rival-table-label',
      '.player-counter', '.countdown', '.coach-copy', '.coach-badge', '.coach-goal',
      '.object-feedback', '.world-cue', '.world-pop', '.round-goal',
      '.sila-ribbon-name', '.sila-ribbon-points', '.sila-ribbon-parts > span',
      '.course-cell', 'h1', 'h2', 'h3', 'p', 'label', 'button', 'a', 'li',
    ].join(',')
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const text = walker.currentNode, node = text.parentElement
      if (!text.textContent.trim() || !rendered(node) || node.closest('script, style, svg[aria-hidden="true"]')) continue
      if (travelling && node.closest('.world-target.house:disabled')) continue
      const style = getComputedStyle(node), clipped = clippedRect(node)
      // Only genuinely clipped assistive text is excluded; visible aria-hidden labels still count.
      if (clipped.width <= 1 || clipped.height <= 1 || (style.clip !== 'auto' && rect(node).width <= 1 && rect(node).height <= 1)) continue
      const range = document.createRange(); range.selectNodeContents(text)
      if (![...range.getClientRects()].some(r => overlaps(r, clipped))) continue
      if (!modal || modal.contains(node)) {
        const owner = node.closest(ownerSelector) || node
        const group = textOwners.get(owner) || { owner, rectangles: [] }
        for (const r of range.getClientRects()) {
          const visible = {
            left: Math.max(r.left, clipped.left), right: Math.min(r.right, clipped.right),
            top: Math.max(r.top, clipped.top), bottom: Math.min(r.bottom, clipped.bottom),
          }
          if (visible.right - visible.left > 1 && visible.bottom - visible.top > 1) group.rectangles.push(visible)
        }
        textOwners.set(owner, group)
      }
      let scale = 1
      for (let parent = node; parent; parent = parent.parentElement) {
        const transform = getComputedStyle(parent).transform
        if (transform !== 'none') { const matrix = new DOMMatrixReadOnly(transform); scale *= Math.hypot(matrix.a, matrix.b) }
      }
      const size = parseFloat(style.fontSize) * scale
      const main = !!node.closest('.coach-copy, .round-goal, .doorway-line, .greeting-cue')
      if (size < (main ? 15.5 : 12) - .1) issues.push(`visible text ${size.toFixed(1)}px${main ? ' (main instruction needs ~16px)' : ''}: ${describe(node)}`)
      if (!inside(range.getBoundingClientRect(), { left: 0, right: innerWidth, top: 0, bottom: innerHeight }) &&
          !node.closest('.seasonal-results ol') && !(keyboard && node.closest('.seasonal-join'))) issues.push(`visible text outside viewport: ${describe(node)}`)
    }
    const groups = [...textOwners.values()]
    const medal = root.querySelector('.sila-finish-medal')
    if (rendered(medal)) {
      for (const text of medal.parentElement.childNodes) {
        if (text.nodeType !== Node.TEXT_NODE || !text.textContent.trim()) continue
        const range = document.createRange(); range.selectNodeContents(text)
        if (overlaps(rect(medal), range.getBoundingClientRect())) issues.push('results medal overlaps heading text')
      }
    }
    for (const node of root.querySelectorAll('.competition-position b, .competition-chip b, .competition-personal')) {
      if (!rendered(node)) continue
      const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => {
        const v = value / 255
        return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4
      }).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0)
      const foreground = luminance(getComputedStyle(node).color)
      const background = luminance(getComputedStyle(node.closest('.competition-chip, .competition-sign')).backgroundColor)
      const ratio = (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05)
      if (ratio < 4.5) issues.push(`live standing contrast ${ratio.toFixed(2)}:1: ${describe(node)}`)
    }
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      const a = groups[i], b = groups[j]
      if (a.owner.contains(b.owner) || b.owner.contains(a.owner)) continue
      if (a.rectangles.some(ar => b.rectangles.some(br => overlaps(ar, br)))) {
        issues.push(`independent text overlaps: ${describe(a.owner)} ${box(a.owner)} / ${describe(b.owner)} ${box(b.owner)}`)
      }
    }
    // Opaque pills, object tags and buttons can conceal another label even when their own ink misses it.
    const surfaces = [...root.querySelectorAll([
      '.sila-cargo', '.sila-progress', '.sila-place', '.sila-ahead', '.sila-behind',
      '.player-counter', '.countdown', '.coach-panel', '.object-feedback',
      '.sila-finish', '.player-name', '.seasonal-results button', '.round-next', '.session-status',
      '.competition-sign', '.rival-table-label', '.bot-level',
    ].join(','))].filter(rendered)
    for (const surface of surfaces) for (const group of groups) {
      if (surface.contains(group.owner) || group.owner.contains(surface)) continue
      if (group.rectangles.some(r => overlaps(clippedRect(surface), r))) issues.push(`text covered by independent UI: ${describe(surface)} ${box(surface)} / ${describe(group.owner)} ${box(group.owner)}`)
    }
    if (phase === 'sharing' && modal) {
      const style = getComputedStyle(modal), bounds = rect(modal)
      const contents = [...modal.children].filter(node => rendered(node) && (node.textContent.trim() || node.matches('input, select, textarea, button, svg')))
      const lastBottom = Math.max(bounds.top, ...contents.map(node => rect(node).bottom))
      const empty = bounds.bottom - lastBottom
      if (empty > Math.max(32, parseFloat(style.paddingBottom) + 8)) issues.push(`sharing panel has ${empty.toFixed(1)}px unused bottom space: ${box(modal)}`)
      const rgb = style.backgroundColor.match(/[\d.]+/g)?.slice(0, 3).map(Number) || [0, 0, 0]
      if (style.backgroundImage === 'none' && Math.max(...rgb) - Math.min(...rgb) < 12 && ![...modal.querySelectorAll('svg')].some(rendered)) issues.push('sharing panel lacks a themed surface or illustration')
    }
    const results = document.querySelector('.seasonal-results')
    if (rendered(results)) {
      const rows = [...results.querySelectorAll('li')].filter(rendered)
      const own = rows.find(row => row.classList.contains('is-self'))
      if (!own || !inside(rect(own), clippedRect(own))) issues.push(`own result row is not fully visible${own ? ` ${box(own)} clip=${JSON.stringify(clippedRect(own))}` : ''}`)
      for (const row of rows) {
        const clip = clippedRect(row), full = inside(rect(row), clip)
        if (!phase.startsWith('maximum-capacity-results') && clip.width > 1 && clip.height > 1 && !full) issues.push(`default result row partially clipped: ${describe(row)} ${box(row)} clip=${JSON.stringify(clip)}`)
      }
    }
    if (phase !== 'practice-complete' && ['practice', 'playing', 'doorway', 'boosted-playing'].some(value => phase.startsWith(value))) {
      if (slug === 'bayram-ziyareti') {
        const houses = [...document.querySelectorAll('.house')]
        if (houses.length !== 16) issues.push(`expected all 16 houses; got ${houses.length}`)
        if (phase !== 'doorway' && !travelling && houses.some(node => !node.disabled)
          && !document.querySelector('.hand-target:not([hidden])') && houses.some(node => !rendered(node))) issues.push('one or more selectable houses are hidden')
      }
      if (slug === 'iftar-sofrasi') {
        const dishes = [...document.querySelectorAll('.dish-target')].filter(rendered)
        if (dishes.length !== 8) issues.push(`expected all 8 dish targets; got ${dishes.length}`)
        if (phase === 'boosted-playing' && [...document.querySelectorAll('.stove')].filter(rendered).length !== 3) issues.push('boosted kitchen must show all 3 stoves')
      }
      if (slug === 'sila-yolu' && !phase.startsWith('practice-complete')) {
        const lanes = [...document.querySelectorAll('.sila-lane-target')].filter(rendered)
        if (lanes.length !== 3) issues.push(`expected 3 steering lanes; got ${lanes.length}`)
      }
    }
    return [...new Set(issues)]
  }, { slug, phase, safeArea, travelling })
  assert.deepEqual(issues, [], `${slug} ${phase} ${page.viewportSize().width}x${page.viewportSize().height} geometry:\n${issues.join('\n')}`)
  await assertTextContrast(page, `${slug} ${phase}`)
}

export async function assertTextContrast(page, phase) {
  const issues = await page.evaluate(() => {
    const issues = []
    let checked = 0
    const colour = value => {
      const values = value.match(/[\d.]+/g)?.map(Number)
      return values?.length >= 3 ? [...values.slice(0, 3), values[3] ?? 1] : null
    }
    const blend = (front, back) => front.slice(0, 3).map((value, i) => value * front[3] + back[i] * (1 - front[3]))
    const luminance = rgb => rgb.map(value => {
      const v = value / 255
      return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4
    }).reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0)
    const contrast = (a, b) => {
      const x = luminance(a), y = luminance(b)
      return (Math.max(x, y) + .05) / (Math.min(x, y) + .05)
    }
    const visible = node => {
      const r = node.getBoundingClientRect()
      if (r.width <= 1 || r.height <= 1 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return false
      for (let p = node; p; p = p.parentElement) {
        const s = getComputedStyle(p)
        if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0 || p.hidden) return false
        if (p !== node && p !== document.body && p !== document.documentElement && /hidden|clip|auto|scroll/.test(s.overflow)) {
          const clip = p.getBoundingClientRect()
          if (r.bottom <= clip.top || r.top >= clip.bottom || r.right <= clip.left || r.left >= clip.right) return false
        }
      }
      return true
    }
    const backgrounds = node => {
      const ancestors = []
      for (let p = node; p; p = p.parentElement) ancestors.unshift(p)
      let values = [[0, 0, 0], [255, 255, 255]]
      for (const p of ancestors) {
        const style = getComputedStyle(p)
        const gradient = style.backgroundImage.includes('gradient(')
          ? [...style.backgroundImage.matchAll(/rgba?\([^)]*\)/g)].map(match => colour(match[0])).filter(Boolean) : []
        const layers = gradient.length ? gradient : [colour(style.backgroundColor)].filter(Boolean)
        if (!layers.length) continue
        values = [...new Map(values.flatMap(back => layers.map(front => blend(front, back)))
          .map(rgb => [rgb.map(Math.round).join(','), rgb])).values()]
      }
      return values
    }
    const check = (node, text, placeholder = false) => {
      if (!visible(node) || node.closest('script,style')) return
      const style = getComputedStyle(node)
      const svg = node.closest('svg'), stroke = svg && colour(style.stroke)
      const foreground = colour(placeholder ? getComputedStyle(node, '::placeholder').color : svg ? style.fill : style.color)
      if (!foreground) return
      checked++
      const backs = stroke && parseFloat(style.strokeWidth) >= 1 ? [stroke] : backgrounds(node)
      const minimum = Math.min(...backs.map(back => contrast(blend(foreground, back), back)))
      const size = parseFloat(style.fontSize), bold = Number(style.fontWeight) >= 700
      const needed = size >= 24 || bold && size >= 18.66 ? 3 : 4.5
      if (minimum + .01 < needed) issues.push(`${node.tagName}.${node.className?.baseVal ?? node.className} "${text.trim().slice(0, 65)}": ${minimum.toFixed(2)}:1, needs ${needed}:1`)
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const text = walker.currentNode
      if (text.textContent.trim()) check(text.parentElement, text.textContent)
    }
    for (const field of document.querySelectorAll('input,textarea,select')) {
      check(field, field.value || field.placeholder || '', !field.value && !!field.placeholder)
    }
    return { issues: [...new Set(issues)], checked }
  })
  assert.ok(issues.checked > 0, `${phase}: contrast checked visible text, not an empty scan`)
  assert.deepEqual(issues.issues, [], `${phase} visible text contrast:\n${issues.issues.join('\n')}`)
}

export async function portraitCheckpoint(page, options) {
  if (process.env.PORTRAIT_MATRIX !== '1') return
  const original = page.viewportSize()
  const failures = []
  const requested = process.env.PORTRAIT_SIZES?.split(',')
  const sizes = requested ? portraitViewports.filter(({ width, height }) => requested.includes(`${width}x${height}`)) : portraitViewports
  if (requested) assert.equal(sizes.length, new Set(requested).size, 'PORTRAIT_SIZES must name supported portrait sizes')
  try {
    for (const viewport of sizes) {
      await page.setViewportSize(viewport)
      await settle(page)
      const size = `${viewport.width}x${viewport.height}`
      if (options.artifacts && screenshotSizes.has(size)) {
        const label = options.phase.replace(/[^a-z0-9-]+/gi, '-')
        await page.screenshot({ path: join(options.artifacts, `${options.slug}-${label}-${size}.png`) })
      }
      try { await assertMobileLayout(page, options) } catch (error) {
        failures.push(`${options.slug} ${options.phase} ${size}:\n${Array.isArray(error.actual) ? error.actual.join('\n') : error.message}`)
      }
    }
  } finally {
    await page.setViewportSize(original)
    await settle(page)
  }
  assert.deepEqual(failures, [], failures.join('\n\n'))
}

export async function syntheticTextCheckpoints(page, options) {
  if (process.env.PORTRAIT_MATRIX !== '1') return
  const source = await page.evaluate(() => window.gameState)
  assert.ok(source?.players.some(player => player.name === source.self), 'presentation fixtures start from an actual joined protocol snapshot')
  const snapshots = []
  const make = elapsed => {
    const state = structuredClone(source)
    state.phase = 'playing'; state.now = state.starts + elapsed
    state.ends = state.starts + 240_000
    return state
  }
  if (options.slug === 'sila-yolu') {
    const full = make(45_000), own = full.players.find(player => player.name === full.self)
    own.trunk = [4, 4, 4]; own.boosts = []; own.penalties = 9000; own.arrivedAt = 0
    snapshots.push({ phase: 'playing-synthetic-full-trunk', state: full })
    const results = make(250_000)
    results.phase = 'results'
    const self = results.players.find(player => player.name === results.self)
    const others = results.players.filter(player => player.name !== results.self)
    results.players = Array.from({ length: 19 }, (_, index) => ({
      ...structuredClone(others[index % others.length]), name: `Yol arkadaşı ${index + 1}`, bot: true,
    })).concat(self)
    results.count = 20
    results.players.forEach((player, index) => { player.arrivedAt = 150_000 + index * 1000 })
    snapshots.push({ phase: 'maximum-capacity-results-synthetic-full-roster', state: results, intro: 4500 })
  } else if (options.slug === 'iftar-sofrasi') {
    const state = make(80_000), own = state.players.find(player => player.name === state.self)
    own.boosts = ['stove']
    own.stoves = [{ dish: 0, ready: 10_000 }, { dish: 1, ready: 20_000 }, null]
    snapshots.push({ phase: 'playing-synthetic-expired-cooled', state })
  } else {
    const state = make(45_000), bots = state.players.filter(player => player.bot)
    assert.ok(bots.length >= 4, 'bot-tag fixture includes four distinct visiting computer players')
    bots.slice(0, 4).forEach((player, index) => {
      player.home = [0, 1, 2, 4][index]; player.walkingUntil = 40_000; player.visits = []
    })
    snapshots.push({ phase: 'playing-synthetic-bot-visits', state })
  }
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  try {
    const fixture = await context.newPage()
    await fixture.emulateMedia({ reducedMotion: 'reduce' })
    await fixture.addInitScript(state => {
      for (const slug of ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi']) {
        localStorage.setItem(`practice-v1:${slug}`, 'complete')
        localStorage.setItem(`guided-round-v1:${slug}`, 'complete')
        localStorage.setItem(`listing-notice-v1:${slug}`, 'seen')
        localStorage.setItem(`listing-choice-v1:${slug}`, 'on')
      }
      window.presentationSnapshot = state
      window.fixtureCommands = []
      Date.now = () => window.presentationSnapshot.now
      // This separate context renders controlled protocol snapshots; it never joins or changes a real room.
      window.WebSocket = class extends EventTarget {
        static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3
        readyState = 1
        constructor() {
          super()
          window.presentFixture = next => {
            window.presentationSnapshot = structuredClone(next)
            const event = new MessageEvent('message', { data: JSON.stringify(next) })
            this.onmessage?.(event); this.dispatchEvent(event)
          }
          setTimeout(() => window.presentFixture(window.presentationSnapshot), 0)
        }
        send(data) { window.fixtureCommands.push(JSON.parse(data)) }
        close() { this.readyState = 3 }
      }
    }, source)
    await fixture.goto(page.url())
    await fixture.locator('.world-canvas').waitFor()
    for (const snapshot of snapshots) {
      await fixture.evaluate(state => window.presentFixture(state), snapshot.state)
      if (snapshot.intro) await fixture.evaluate(state => window.presentFixture(state), { ...snapshot.state, now: snapshot.state.now + snapshot.intro })
      await settle(fixture)
      if (options.slug === 'iftar-sofrasi') {
        assert.equal(await fixture.locator('.stove[data-state=cold]').count(), 2, 'synthetic snapshot really shows two cooled pots')
        assert.equal(await fixture.locator('.stove[data-state=closed]').count(), 1, 'synthetic snapshot really shows the expired boosted stove')
        assert.match(await fixture.locator('.stove-expiry:not([hidden])').innerText(), /Komşu ocağı kapandı/)
      }
      if (snapshot.phase.includes('full-trunk')) assert.match(await fixture.locator('.sila-cargo').getAttribute('aria-label'), /12\/12.*Yol/)
      console.log(`SYNTHETIC PRESENTATION: ${options.slug} ${snapshot.phase}; controlled client snapshot, not authoritative gameplay evidence.`)
      await collectPortraitCheck(() => portraitCheckpoint(fixture, { ...options, phase: snapshot.phase }))
    }
    if (options.slug === 'bayram-ziyareti') {
      await fixture.setViewportSize({ width: 320, height: 568 })
      await fixture.emulateMedia({ reducedMotion: 'no-preference' })
      await settle(fixture)
      const reward = await fixture.evaluate(() => {
        const app = document.querySelector('.seasonal-app')
        const node = document.createElement('div')
        node.className = 'world-pop'; node.textContent = '+ Şeker kesende!'; app.append(node)
        const animation = node.getAnimations()[0]
        animation.pause(); animation.currentTime = 20
        const style = getComputedStyle(node), matrix = new DOMMatrixReadOnly(style.transform)
        const size = parseFloat(style.fontSize) * Math.hypot(matrix.a, matrix.b)
        app.classList.remove('has-player')
        const hiddenAtJoin = getComputedStyle(node).display === 'none'
        app.classList.add('has-player'); node.remove()
        return { size, hiddenAtJoin }
      })
      assert.ok(reward.size >= 12, 'a visible animated reward never shrinks below the phone text floor')
      assert.equal(reward.hiddenAtJoin, true, 'practice rewards cannot leak over the admission form')
    }
    assert.deepEqual(await fixture.evaluate(() => window.fixtureCommands), [], 'presentation snapshots send no real or synthetic gameplay commands')
  } finally {
    await context.close()
  }
}

export async function keyboardJoinCheckpoint(page, options) {
  if (process.env.PORTRAIT_MATRIX !== '1') return
  const original = page.viewportSize()
  try {
    await page.setViewportSize({ width: 390, height: 330 })
    await page.getByLabel('Adın', { exact: true }).focus()
    await settle(page)
    await assertMobileLayout(page, { ...options, phase: 'keyboard-join' })
    await page.locator('.seasonal-join button[type=submit]').scrollIntoViewIfNeeded()
    await settle(page)
    await assertMobileLayout(page, { ...options, phase: 'keyboard-submit' })
  } finally {
    await page.getByLabel('Adın', { exact: true }).blur()
    await page.locator('.seasonal-join').evaluate(node => { node.scrollTop = 0 })
    await page.setViewportSize(original)
    await settle(page)
  }
}

export async function roundResizeCheckpoint(page, options) {
  if (process.env.PORTRAIT_MATRIX !== '1') return
  const original = page.viewportSize()
  const snapshot = () => page.evaluate(() => {
    const s = window.gameState
    return { self: s.self, round: s.round, starts: s.starts, phase: s.phase, elapsed: s.now - s.starts,
      player: s.players.find(player => player.name === s.self), socket: window.gameSocket?.readyState ?? WebSocket.OPEN,
      joins: (window.gameCommands || window.commands || []).filter(command => command.type === 'join').length }
  })
  const before = await snapshot()
  assert.equal(before.phase, 'playing', 'resize is exercised during an actual running round')
  const safeStyle = await page.locator('.seasonal-app').evaluate(node => ['--safe-top', '--safe-bottom'].map(key => [key, node.style.getPropertyValue(key), node.style.getPropertyPriority(key)]))
  try {
    for (const viewport of [{ width: 390, height: 844 }, { width: 390, height: 664 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport); await settle(page)
      await assertMobileLayout(page, { ...options, phase: 'playing-resize' })
    }
    await page.locator('.seasonal-app').evaluate(node => {
      node.style.setProperty('--safe-top', '24px')
      node.style.setProperty('--safe-bottom', '20px')
    })
    for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 664 }, { width: 430, height: 932 }]) {
      await page.setViewportSize(viewport); await settle(page)
      await assertMobileLayout(page, { ...options, phase: 'playing-safe-area', safeArea: true })
    }
    await page.setViewportSize({ width: 844, height: 390 }); await settle(page)
    const overlay = page.locator('.portrait-overlay')
    assert.equal(await overlay.isVisible(), true, 'landscape has a friendly portrait overlay')
    assert.match(await overlay.innerText(), /Telefonunu dik tut/)
    const bounds = await overlay.boundingBox()
    await collectPortraitCheck(async () => assert.ok(bounds && bounds.x >= -1 && bounds.y >= -1 && bounds.x + bounds.width <= 845 && bounds.y + bounds.height <= 391, `${options.slug}: portrait overlay fits landscape 844x390; rect=${JSON.stringify(bounds)}`))
    await page.waitForTimeout(1100)
    await page.setViewportSize({ width: 390, height: 844 }); await settle(page)
    assert.equal(await overlay.isVisible(), false, 'returning to portrait restores the game')
    const after = await snapshot()
    for (const key of ['self', 'round', 'starts', 'phase', 'joins']) assert.deepEqual(after[key], before[key], `resize/orientation preserves ${key}`)
    assert.equal(after.socket, 1, 'orientation never disconnects the player')
    assert.ok(after.elapsed > before.elapsed, 'elapsed round continues through landscape')
    for (const key of ['score', 'visits', 'trunk', 'guests', 'boosts', 'lane', 'stoves']) {
      if (key in before.player) assert.deepEqual(after.player[key], before.player[key], `resize/orientation preserves own ${key}`)
    }
  } finally {
    await page.locator('.seasonal-app').evaluate((node, values) => {
      for (const [key, value, priority] of values) {
        if (value) node.style.setProperty(key, value, priority)
        else node.style.removeProperty(key)
      }
    }, safeStyle)
    await page.setViewportSize(original); await settle(page)
  }
}
