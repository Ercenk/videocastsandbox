import { button, el, gameClient, own, seconds, setText } from '../../src/seasonal-client.ts'
import { createWorld, icon, worldError, type World } from '../../src/seasonal-world.ts'
import type { SeasonalState, Visitor } from '../../src/seasonal.ts'
import { InstancedMesh, Matrix4 } from 'three'
import {
  meta, presents, wishes, route, roadEvents, eventWindow, elapsedTime, stopAt,
  trunkSlots, trunkCapacity, progress, standings, projectedScore, standingDepth,
  arrivalOrder, homecomingAt, finishPhase, rivalFeed, driveTime, compareStanding,
} from './shared.ts'
import './scene.css'

const palettes = [
  { ground: '#61a759', hill: '#357b71', mountain: '#637eab', sky: '#61c9f0', glow: '#ffdfa0' },
  { ground: '#8bb84b', hill: '#448b72', mountain: '#89abb8', sky: '#67c9e6', glow: '#ffe9b1' },
  { ground: '#62ad82', hill: '#397b78', mountain: '#6296a9', sky: '#53bfd7', glow: '#ffe0a2' },
  { ground: '#95b85e', hill: '#447d68', mountain: '#7b8fac', sky: '#85c5dc', glow: '#ffe4ba' },
  { ground: '#c3b75b', hill: '#748553', mountain: '#9da990', sky: '#7cc9d9', glow: '#ffe2a1' },
  { ground: '#8bb554', hill: '#54876b', mountain: '#7d9eae', sky: '#70c6df', glow: '#ffd995' },
]

export default gameClient(meta, (root, controls) => {
  root.classList.add('sila-scene')
  const cue = el('div', 'Şeride dokun veya sağa sola kaydır', 'world-cue')
  const sign = el('div', '', 'sila-sign')
  const place = el('div', '', 'sila-place')
  const placeNumber = el('b', '', 'sila-place-number'), fieldSize = el('span', '', 'sila-field-size')
  const startMessage = el('strong', 'Yarış başladı!', 'sila-race-start')
  place.append(placeNumber, fieldSize, startMessage)
  place.setAttribute('aria-live', 'polite')
  place.setAttribute('aria-atomic', 'true')
  const rivals = el('div', '', 'sila-rivals')
  const ahead = el('span', '', 'sila-ahead'), behind = el('span', '', 'sila-behind')
  const rivalChips = [ahead, behind].map((chip, i) => {
    chip.setAttribute('role', 'img')
    chip.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${i ? 'M8 2v12m-5-5 5 5 5-5' : 'M8 14V2m-5 5 5-5 5 5'}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`
    const name = el('span', '', 'sila-rival-name'), gap = el('b', '', 'sila-rival-gap')
    chip.append(name, gap); rivals.append(chip)
    return { chip, name, gap }
  })
  sign.append(place, rivals)
  sign.setAttribute('role', 'group')
  sign.setAttribute('aria-label', 'Canlı tahmini puan sıralaması')
  const itinerary = el('div', '', 'sila-progress')
  itinerary.setAttribute('role', 'img')
  const city = el('strong', 'Münih'), distance = el('span', '%0')
  const milestones = el('div', '', 'sila-milestones')
  const dots = route.map(stop => {
    const dot = el('i'); dot.title = stop.name; milestones.append(dot); return dot
  })
  const routeCar = el('span', '', 'sila-route-car')
  routeCar.innerHTML = '<svg viewBox="0 0 32 22" aria-hidden="true"><path d="m8 10 3-7h10l4 7" fill="#68c7d6" stroke="#fff4cc" stroke-width="2"/><rect x="3" y="9" width="26" height="9" rx="4" fill="#ffd663" stroke="#fff4cc" stroke-width="2"/><circle cx="9" cy="18" r="3" fill="#294a60"/><circle cx="23" cy="18" r="3" fill="#294a60"/></svg>'
  milestones.append(routeCar)
  itinerary.append(city, milestones, distance)
  const finish = el('div', '', 'sila-finish')
  finish.setAttribute('role', 'status')
  const finishTitle = el('strong'), finishNote = el('span', 'İlk varmak, puan birincisi olmak değildir.')
  finish.append(finishTitle, finishNote); finish.hidden = true
  const cargo = el('div', '', 'sila-cargo')
  cargo.setAttribute('role', 'img')
  cargo.title = '8 yerden sonraki her yer +2 sn. Hediyeleri yalnızca molalarda bırakabilirsin.'
  cargo.hidden = true
  const cargoArt = el('span', '', 'sila-trunk-art')
  cargoArt.setAttribute('aria-hidden', 'true')
  cargoArt.innerHTML = '<svg viewBox="0 0 64 48"><path d="M12 18 7 6h50l-5 12" fill="#ffc554" stroke="#975f43" stroke-width="2"/><rect x="7" y="17" width="50" height="25" rx="8" fill="#ffbe47" stroke="#975f43" stroke-width="2"/><path d="M13 18h38v15H13z" fill="#356876"/><rect x="19" y="19" width="12" height="13" rx="2" fill="#f57b88"/><rect x="35" y="21" width="12" height="11" rx="2" fill="#8bd3c5"/><path d="M24 19v13m17-11v11" stroke="#fff1bc" stroke-width="3"/><path d="M12 38h40" stroke="#fff1bc" stroke-width="4"/><path d="M14 43v3m36-3v3" stroke="#315361" stroke-width="6" stroke-linecap="round"/></svg>'
  const cargoCount = el('strong'), cargoNote = el('span')
  const cargoText = el('span', '', 'sila-trunk-copy')
  cargoText.append(cargoCount, cargoNote)
  cargo.append(cargoArt, cargoText)
  const welcome = el('section', '', 'sila-welcome')
  welcome.setAttribute('aria-live', 'polite')
  const title = el('h2'), greeting = el('p')
  const skip = button('Karşılamayı geç', () => { skipped = true; refreshWelcome() }, 'sila-skip')
  welcome.append(title, greeting, skip); welcome.hidden = true
  const speedLines = el('div', '', 'sila-speed-lines')
  speedLines.setAttribute('aria-hidden', 'true')
  for (let i = 0; i < 12; i++) {
    const line = el('i')
    line.style.left = `${i % 2 ? 94 : 3}%`
    line.style.top = `${i % 6 * 13}%`
    speedLines.append(line)
  }
  root.append(cue, sign, itinerary, cargo, welcome, finish, speedLines)
  let announcedPickup = ''
  let latest: SeasonalState | undefined
  let update: ((state: SeasonalState) => void) | undefined
  let skipped = false
  let canSteer = false
  let elapsed = 0
  let arrival = 0
  let welcomeAt = Infinity, welcoming = false
  let followed = '', field: Visitor[] = [], feed = rivalFeed()
  function subject(state: SeasonalState) {
    const self = controls?.self()
    if (self && state.players.some(p => p.name === self)) followed = self
    if (!state.players.some(p => p.name === followed)) followed = own(state, controls)?.name ?? ''
    return state.players.find(p => p.name === followed)
  }
  let round = -1
  function refreshWelcome() {
    const results = latest?.phase === 'results'
    welcome.hidden = !welcoming || skipped && !results
    welcome.classList.toggle('is-results', results)
    skip.hidden = !!controls?.capture || latest?.phase !== 'playing'
    skip.disabled = skip.hidden || elapsed < welcomeAt + 3000
    setText(skip, skip.disabled ? `Karşılama · ${seconds(welcomeAt + 3000 - elapsed)}` : 'Karşılamayı geç')
  }
  function decorateResults(state: SeasonalState) {
    if (state.phase !== 'results') return
    const results = root.parentElement?.querySelector<HTMLElement>('.seasonal-results')
    if (!results) return
    const heading = results.querySelector('h2')
    if (heading && !heading.querySelector('svg')) {
      setText(heading, 'Yol arkadaşların')
      heading.insertAdjacentHTML('afterbegin', '<svg class="sila-finish-medal" viewBox="0 0 48 48" aria-hidden="true"><path d="m13 27-4 18 15-7 15 7-4-18" fill="#e96b70"/><circle cx="24" cy="21" r="18" fill="#ffdf81" stroke="#fff4c5" stroke-width="3"/><path d="m19 8-8 26h26L29 8" fill="#36877c"/><path d="M24 10v6m0 4v5m0 4v4" stroke="#fff1bd" stroke-width="3"/></svg>')
    }
    const ranking = results.querySelector('ol')
    if (!ranking) return
    ranking.setAttribute('aria-label', 'Yol arkadaşlarının sıralaması ve puanları')
    if (state.players.length > 8) ranking.tabIndex = 0
    else ranking.removeAttribute('tabindex')
    for (const row of results.querySelectorAll<HTMLLIElement>('li')) {
      const index = Number(row.dataset.rank) - 1
      const p = state.players[index]
      if (!p || !(row instanceof HTMLElement) || row.dataset.silaRibbon) continue
      row.dataset.silaRibbon = String(index + 1)
      const summary = `${index + 1}. ${p.name}, ${p.score} puan, ${p.city}. Hediye ${p.parts.presents}, dilek ${p.parts.wishes}, varış ${p.parts.arrival} puan.`
      row.title = summary
      const medal = el('span', '', 'sila-rank-medal')
      medal.setAttribute('aria-hidden', 'true')
      medal.innerHTML = `<svg viewBox="0 0 32 40"><path d="m7 22-3 17 12-6 12 6-3-17" fill="#e47b68"/><circle cx="16" cy="15" r="14" fill="${index < 3 ? '#ffda73' : '#9dd2bd'}" stroke="#fff9df" stroke-width="2"/><text x="16" y="20" text-anchor="middle" fill="#315652" font-family="sans-serif" font-size="14" font-weight="800">${index + 1}</text></svg>`
      const name = el('span', p.name, 'sila-ribbon-name')
      const points = el('strong', `${p.score}`, 'sila-ribbon-points')
      points.setAttribute('aria-label', `${p.score} puan`)
      const parts = el('small', '', 'sila-ribbon-parts')
      for (const [symbol, label, value] of [
        ['gift', 'Hediye', p.parts.presents], ['heart', 'Dilek', p.parts.wishes], ['flag', 'Varış', p.parts.arrival],
      ] as const) {
        const part = el('span', String(value))
        part.setAttribute('role', 'img')
        part.setAttribute('aria-label', `${label}: ${value} puan`)
        part.title = `${label}: ${value} puan`
        part.insertAdjacentHTML('afterbegin', icon(symbol))
        parts.append(part)
      }
      name.setAttribute('aria-label', `${index + 1}. ${p.name}, ${p.city}`)
      row.replaceChildren(medal, name, points, parts)
    }
  }
  function steer(direction: number) {
    const p = latest && own(latest, controls)
    if (!p || !canSteer) return
    const lane = Math.max(0, Math.min(2, p.lane + direction))
    if (lane !== p.lane) controls?.send({ kind: 'lane', lane })
  }
  let down: { x: number; y: number; id: number } | undefined
  let swiped = false
  root.addEventListener('pointerdown', event => {
    swiped = false
    const target = event.target as Element
    if (!canSteer || target.closest('input, select') || target.closest('button:not(.sila-lane-target)')) return
    down = { x: event.clientX, y: event.clientY, id: event.pointerId }
  })
  root.addEventListener('pointerup', event => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('.sila-lane-target,.sila-present-target') : null
    if (target && !target.matches(':focus-visible')) queueMicrotask(() => target.blur())
    if (!down || down.id !== event.pointerId) return
    const dx = event.clientX - down.x, dy = event.clientY - down.y
    down = undefined
    if (Math.abs(dx) > 28 && Math.abs(dx) > Math.abs(dy)) {
      swiped = true
      steer(Math.sign(dx))
    }
  })
  root.addEventListener('pointercancel', () => { down = undefined })
  root.addEventListener('click', event => {
    if (!swiped) return
    event.preventDefault(); event.stopPropagation(); swiped = false
  }, true)

  void createWorld(root, 'sila').then(world => {
    world.soundControl.hidden = !!controls?.capture
    const landscape = world.group()
    const terrain = world.box(palettes[0].ground, 0, -.5, 35, 90, .7, 88, landscape)
    const backdrop = world.group(landscape)
    const sun = world.ball('#ffdf87', 7.2, 3, -8, 2.2, 2.2, .5, backdrop)
    world.ball('#ffeabc', 7.2, 3, -8.8, 2.85, 2.85, .3, backdrop)
    const mountains = Array.from({ length: 10 }, (_, i) => {
      const x = -17 + i * 3.8, size = 3.1 + (i % 3) * .8
      const mountain = world.ball(palettes[0].mountain, x, -1, -8 - i % 2 * 2, size, size * 1.1, size * .5, backdrop)
      const snow = world.ball('#e8f6ed', x, size * .95 - 1, -7.7 - i % 2 * 2, size * .55, size * .25, size * .35, backdrop)
      return { mountain, snow }
    })
    const hills = Array.from({ length: 7 }, (_, i) =>
      world.ball(palettes[0].hill, -16 + i * 5.2, -.8, -10 - i % 2 * 2, 5, 2.4, 3, backdrop))
    for (let i = 0; i < 5; i++) {
      const cloud = world.group(backdrop)
      cloud.position.set(-12 + i * 6, 3.2 + i % 2 * .4, -11)
      for (let j = 0; j < 3; j++) world.ball('#fff4d8', (j - 1) * .8, j % 2 * .2, 0, 1.1, .4 + j % 2 * .2, .55, cloud)
    }
    const scenery = route.map((_, stage) => {
      const g = world.group(landscape)
      if (stage === 0) {
        for (const x of [-7, 7]) {
          const chalet = world.house(0, x, -6, g); chalet.scale.setScalar(.85)
          world.box('#774e48', x, 1, -4.9, 2.4, .14, .12, g)
        }
      } else if (stage === 1) {
        for (const x of [-6.5, 6.5]) {
          world.box('#ffd892', x, 1.2, -6, 3.2, 2.4, 2, g)
          for (let i = 0; i < 3; i++) {
            world.disk('#fff0cb', x - 1.05 + i * 1.05, 2.65, -6, .35, 1, g)
            world.ball('#4b9e9a', x - 1.05 + i * 1.05, 3.2, -6, .48, .6, .48, g)
            world.box('#6a9aa1', x - 1.05 + i * 1.05, 1.3, -4.96, .4, .9, .06, g)
          }
        }
      } else if (stage === 2) {
        world.box('#40b9d1', -6.5, -.05, -1, 5, .15, 15, g)
        world.box('#efd9ad', -6.5, .7, -4, 5, .35, 1.5, g)
        for (const x of [-8.5, -4.8]) world.box('#dec693', x, 1.6, -4, .45, 3, .5, g)
        const fortress = world.house(0, 6.5, -6, g)
        for (const x of [-1.4, 1.4]) world.disk('#e5c199', x, 2.2, 0, .6, 3.8, fortress)
      } else if (stage === 3) {
        world.box('#ffdc94', -6.3, 1.1, -6, 3.5, 2.2, 2.6, g)
        for (const [x, y, size] of [[-6.3, 3.2, .95], [-7.5, 2.5, .55], [-5.1, 2.5, .55]]) {
          world.disk('#8dbeab', x, y - .5, -6, size, 1, g)
          world.ball('#e5ba59', x, y, -6, size, size * .7, size, g)
        }
        world.house(3, 6.5, -6, g)
      } else if (stage === 4) {
        for (const x of [-5.3, 5.3]) {
          world.box('#fff1d2', x, 1.1, -5, 1.5, 2.2, 1.5, g)
          world.box('#f07764', x, 2.35, -5, 1.8, .3, 1.8, g)
          world.box('#4e8a9e', x, 1.3, -4.2, 1.1, .65, .05, g)
          world.disk('#ddd9ba', x, 2.3, -6, .06, 4.5, g)
          world.box('#e95c56', x + .5, 3.8, -6, .9, .55, .04, g)
        }
      } else {
        world.house(1, -6, -5, g); world.house(0, 6, -6, g)
        for (let i = 0; i < 9; i++) {
          const flag = world.box(['#ef6869', '#ffc953', '#4bb7b4'][i % 3], -6 + i * 1.5, 4 - Math.sin(i / 8 * Math.PI) * .6, -7, .45, .55, .05, g)
          flag.rotation.z = .12
        }
      }
      world.bake(g); g.visible = stage === 0
      return g
    })

    // A widening ribbon supplies perspective without changing the shared camera.
    const road = world.group(landscape)
    const halfWidth = (z: number) => 1.2 + (z + 9) * .181
    for (let i = 0; i < 64; i++) {
      const z = -9 + i * .72, half = halfWidth(z)
      world.box('#d9c99c', 0, -.06, z, half * 2 + .75, .12, .75, road)
      world.box(i % 2 ? '#3d6171' : '#406575', 0, .025, z, half * 2, .08, .74, road)
      for (const s of [-1, 1]) world.box('#ffe8b1', s * (half - .12), .08, z, .065, .035, .74, road)
    }
    world.bake(road)
    const stripes = Array.from({ length: 32 }, (_, i) => world.box('#fff1c8', 0, .11, 0, .09, .04, .8, landscape))
    const verges = Array.from({ length: 16 }, (_, i) => {
      const g = world.group(landscape)
      if (i % 3 === 0) {
        world.box('#faf1cf', 0, .42, 0, .13, .85, .18, g)
        world.box('#f7b755', 0, .65, .11, .15, .16, .03, g)
      } else world.tree(0, 0, .8 + i % 3 * .15, g)
      world.bake(g)
      if (i % 3 !== 0) world.wind(g)
      return g
    })
    const flowers = world.group(landscape)
    for (let i = 0; i < 32; i++) {
      const z = 10 + i % 8 * 3, side = i % 2 ? 1 : -1
      const x = side * (halfWidth(z) + 1 + (i % 4) * .55)
      world.ball(['#ffc857', '#f37b88', '#fff1c8'][i % 3], x, .25, z, .15, .2, .15, flowers)
    }
    world.bake(flowers)

    const car = makeCar(world, '#ffb938', true, landscape)
    car.group.name = 'sila-own-car'
    car.group.position.set(0, 0, 18)
    car.group.scale.setScalar(1.45)
    const dustSeed = world.ball('#eed39c', 0, 0, 0, 1, 1, 1, landscape)
    dustSeed.visible = false
    const dustMaterial = dustSeed.material.clone()
    dustMaterial.transparent = true; dustMaterial.opacity = .32; dustMaterial.depthWrite = false
    const dust = new InstancedMesh(dustSeed.geometry, dustMaterial, 20)
    dust.name = 'sila-road-dust'; dust.count = 0; dust.frustumCulled = false
    landscape.add(dust)
    const dustMatrix = new Matrix4()
    const ownLabel = world.label(car.group, 'Sen', 'sila-driver sila-self', 5.3)
    const labelPoint = car.group.position.clone()
    const finishGate = world.group(landscape)
    for (const x of [-5, 5]) {
      world.box('#fff0cb', x, 1.7, 2, .22, 3.4, .25, finishGate)
      world.ball('#f18b81', x, 3.5, 2, .5, .6, .5, finishGate)
    }
    for (let i = 0; i < 16; i++) world.box(i % 2 ? '#fff1cb' : '#2c686e', -4.7 + i * .63, .14, 2, .63, .06, 1.1, finishGate)
    world.box('#df727f', 0, 3.5, 2, 10, .45, .2, finishGate)
    world.bake(finishGate); finishGate.visible = false
    const trunk = world.group(landscape)
    let firstTrunk = true
    const cargoObjects: { object: ReturnType<World['group']>; target: HTMLButtonElement }[] = []
    let trunkKey = ''
    const others = Array.from({ length: meta.capacity - 1 }, (_, i) => {
      const other = makeCar(world, ['#df637c', '#66c4b8', '#8e8fdc', '#f18c57'][i % 4], false, landscape)
      const label = world.label(other.group, '', 'sila-driver', 2.5)
      other.group.scale.setScalar(.75)
      return { ...other, label, name: '', point: other.group.position.clone(), placed: false }
    })
    const events = roadEvents.map(event => {
      const object = event.kind === 'present' ? makePresent(world, event.present, landscape) : makeWorks(world, landscape)
      object.visible = false
      const target = event.kind === 'present' ? world.target(object, `${presents[event.present].name} topla`, () => {
        const p = latest && own(latest, controls)
        if (p && canSteer) steer(Math.sign(event.lane - p.lane))
      }, 'sila-present-target', 1) : undefined
      const label = world.label(object, event.kind === 'present' ? presents[event.present].name : 'Yol çalışması · +3 sn', 'sila-event-name', 2.5)
      if (target) {
        target.hidden = true; target.disabled = true; target.dataset.event = String(event.id)
        if (event.kind === 'present') target.title = `${presents[event.present].slots} yer · ${presents[event.present].points} puan · Şeridine geç; yanına gelince kendiliğinden alınır.`
      }
      label.hidden = true
      return { event, object, target, label }
    })
    const laneTargets = [0, 1, 2].map(lane => {
      const anchor = world.group(landscape)
      anchor.position.set((lane - 1) * halfWidth(23) * 2 / 3, 0, 23)
      const target = world.target(anchor, ['Sol şerit', 'Orta şerit', 'Sağ şerit'][lane], () => {
        const p = latest && own(latest, controls)
        if (p) steer(Math.sign(lane - p.lane))
      }, 'sila-lane-target')
      target.disabled = true; target.hidden = true; target.dataset.lane = String(lane)
      world.box('#f7d475', 0, .12, 0, .16, .04, 1.2, anchor)
      for (const s of [-1, 1]) {
        const wing = world.box('#f7d475', s * .23, .12, -.3, .15, .04, .65, anchor)
        wing.rotation.y = -s * .8
      }
      return { anchor, target }
    })

    const wishPortraits = wishes.map((item, i) => {
      const g = world.group(landscape)
      g.position.set(-6.2 + i * 6.2, .2, -5.8)
      world.disk('#f9dc9d', -.3, .05, 0, .9, .16, g)
      const portrait = world.person(i + 2, i === 0, g)
      portrait.position.x = -.4; portrait.scale.setScalar(1.05)
      world.ball('#fff7dc', .9, 2.25, .12, .87, .77, .25, g)
      world.ball('#fff7dc', .37, 1.64, .12, .23, .3, .19, g)
      const object = makePresent(world, item, g)
      object.position.set(.9, 1.95, .53); object.scale.setScalar(.62)
      const label = world.label(object, '+30', 'sila-wish-spark', 1.45)
      label.setAttribute('aria-label', `Ailenin dileği: ${presents[item].name}, 30 puan`)
      return { g, label, item, portrait }
    })
    const home = makeHomecoming(world)
    const homeCity = world.label(home.traveller, '', 'sila-home-city', 10)
    homeCity.hidden = true
    let sceneWelcome = false
    let stageIndex = 0
    let lastArrival = 0
    let greetingAge = 0
    let lastServerElapsed = 0
    let visualElapsed = 0
    let presentedAt = performance.now(), cameraX = 0, cameraLean = 0, resultAt = 0
    let shownLane = 1
    let activeRound = -1
    let ranked = false, previousRank = -1, previousLane: number | undefined, laneChanges = 0
    let placePop: Animation | undefined
    let previousPhase = ''
    let presentationPlayer: Visitor | undefined, presentingWinner = false
    let turnAt = -10, turnDirection = 0, joltAt = -10, passingAt = -10, passingDirection = 0
    let lastPenalties = 0, roadMotion = 0, shownSunset = -1
    let lastOrder: string[] = [], passingNames = new Set<string>()

    world.frame((time, dt) => {
      const state = latest, p = state && subject(state)
      const playing = state?.phase === 'playing'
      const moving = !!playing && !p?.arrivedAt && !stopAt(lastServerElapsed)
      const turnAge = time - turnAt, passingAge = time - passingAt
      const turn = world.reducedMotion || !moving ? 0 : turnDirection * Math.exp(-Math.max(0, turnAge) * 3.5)
      const passing = world.reducedMotion || !moving || passingAge < 0 || passingAge > .85
        ? 0 : Math.sin(passingAge / .85 * Math.PI) * passingDirection
      root.classList.toggle('is-overtaking', passing > .05)
      root.classList.toggle('is-being-passed', passing < -.05)
      if (!world.interacting) {
        const follow = world.reducedMotion || sceneWelcome || !moving ? 0 : ((p?.lane ?? 1) - 1) * .65
        cameraX += (follow - cameraX) * (1 - Math.exp(-dt * 7))
        const lean = -turn * .18 - passing * .045
        cameraLean += (lean - cameraLean) * (1 - Math.exp(-dt * 9))
        const push = world.reducedMotion ? 0 : sceneWelcome ? Math.sin(Math.min(1, greetingAge / 3) * Math.PI) * .13
          + (state?.phase === 'results' ? Math.sin(Math.min(1, (time - resultAt) / 2) * Math.PI) * .1 : 0) : 0
        world.camera.zoom += (1 + push + Math.abs(passing) * .035 - world.camera.zoom) * (1 - Math.exp(-dt * 6))
        world.camera.position.set(cameraX, 25, 30); world.camera.up.set(cameraLean, 1, 0).normalize()
        world.camera.lookAt(cameraX, 0, 0); world.camera.updateProjectionMatrix()
      }
      const scaling = world.camera.top / (844 / 390 * 10)
      landscape.scale.z = scaling
      const viewport = world.viewport
      landscape.scale.x = viewport.phone ? world.camera.right / 10 : 1
      for (const [i, { anchor }] of laneTargets.entries()) {
        anchor.position.set((i - 1) * halfWidth(23) * 2 / 3, 0, 23)
        if (viewport.phone) world.place(anchor, 17 + i * 33, (viewport.height - viewport.safeBottom - 84) / viewport.height * 100)
      }
      wishPortraits.forEach(({ g, portrait }, i) => {
        g.position.set(-6.2 + i * 6.2, .2, -5.8)
        if (viewport.phone) {
          const first = Math.min(Math.max(viewport.safeTop + 278, viewport.height * .45), viewport.height - viewport.safeBottom - 250)
          g.position.y = 8
          world.place(g, 9, (first + i * 58) / viewport.height * 100)
        }
        world.animateCharacter(portrait, 'wave', time + i, dt)
      })
      const visualNow = (p?.arrivedAt ? elapsed : lastServerElapsed) + (playing && (moving || p?.arrivedAt) ? performance.now() - presentedAt : 0)
      visualElapsed += (visualNow - visualElapsed) * Math.min(1, dt * 14)
      const ambient = !state || state.phase === 'waiting'
      if (ambient || moving) roadMotion += dt * (ambient ? .8 : time - joltAt < .65 ? 6 : 11)
      const travel = roadMotion
      landscape.visible = !sceneWelcome
      home.group.visible = sceneWelcome
      home.group.position.z = world.camera.top * .88
      const phoneResults = viewport.phone && sceneWelcome && state?.phase === 'results'
      homeCity.hidden = !phoneResults || !!root.parentElement?.classList.contains('results-table-open')
      if (phoneResults) {
        const center = Math.min(viewport.height - viewport.safeBottom - 210, viewport.height * .64)
        world.place(home.group, 50, center / viewport.height * 100)
        setText(homeCity, presentationPlayer?.city ?? '')
        homeCity.setAttribute('aria-label', `Memleket: ${presentationPlayer?.city ?? ''}. Ailen seni karşılıyor.`)
      }
      if (sceneWelcome) {
        greetingAge += dt
        const t = world.reducedMotion ? 1 : Math.min(1, greetingAge / 2.8)
        home.traveller.position.set(-4.9 + t * 4, 0, 3 - t * 1.5)
        for (const actor of [home.travellerBody, home.sunnyBody]) if (actor.visible)
          world.animateCharacter(actor, t < 1 ? 'carry' : presentingWinner ? 'wave' : 'hug', time, dt, true)
        home.carried.visible = t < .85
        home.family.forEach((member, i) => {
          member.visible = i < home.count
          const spread = 1.2 + i * 2.35
          member.position.set(spread, 0, -2.7 + t * 4.2 + i % 2 * .25)
          for (const actor of [...home.regulars[i], ...home.seniors[i]]) if (actor.visible)
            world.animateCharacter(actor, t < 1 ? 'walk' : presentingWinner ? 'clap' : i === 0 ? 'hug' : 'wave', time + i * .5, dt)
        })
        home.traveller.rotation.z = 0
        home.crown.visible = presentingWinner
        return
      }
      const finishing = !!p?.arrivedAt
      finishGate.visible = finishing
      const sunset = p ? Math.max(0, Math.min(1, (progress(p, visualElapsed) - .68) / .32)) : 0
      if (Math.abs(sunset - shownSunset) > .01) {
        shownSunset = sunset; root.style.setProperty('--sila-sunset', sunset.toFixed(3))
      }
      sun.position.y = 3 - sunset * 1.8
      backdrop.position.x = time ? Math.sin(time * .12) * .18 : 0
      for (let i = 0; i < stripes.length; i++) {
        const z = -8 + ((i >> 1) * 2.8 + travel) % 44
        const stripe = stripes[i], h = halfWidth(z)
        stripe.position.set((i % 2 ? 1 : -1) * h / 3, .11, z)
        stripe.scale.x = .035 + (z + 9) * .0025
        stripe.scale.z = .3 + (z + 9) * .022
      }
      verges.forEach((g, i) => {
        const z = -7 + (i * 3.2 + travel * .65) % 45
        g.position.set((i % 2 ? 1 : -1) * (halfWidth(z) + 1.2), 0, z)
        g.scale.setScalar(.45 + (z + 9) * .025)
      })
      shownLane += ((p?.lane ?? 1) - shownLane) * Math.min(1, dt * 13)
      const atStop = !!playing && !!p && !!stopAt(lastServerElapsed)
      const arrivals = state ? arrivalOrder(state.players) : []
      const finishPosition = (driver: Visitor) => {
        const index = arrivals.findIndex(p => p.name === driver.name)
        const age = driver.arrivedAt ? Math.max(0, (visualElapsed - driver.arrivedAt) / 1000) : -Math.max(0, (driveTime(driver) - visualElapsed) / 1000)
        const t = world.reducedMotion ? Number(age >= 0) : Math.max(0, Math.min(1, age / 2))
        const z = age < 0 ? Math.min(30, 2 - age * 3) : 2 - t * (5 + Math.floor(index / 2) * 1.5)
        return { x: (1 - t) * (driver.lane - 1) * halfWidth(z) * 2 / 3 + t * (index % 2 ? 6.4 : -6.4), z }
      }
      const ownFinish = p && finishing ? finishPosition(p) : undefined
      const carX = ownFinish?.x ?? (atStop ? -5.2 : (shownLane - 1) * halfWidth(18) * 2 / 3)
      car.group.position.x += (carX - car.group.position.x) * Math.min(1, dt * 12)
      car.group.position.z = ownFinish?.z ?? 18
      const joltAge = time - joltAt
      const jolt = world.reducedMotion || joltAge < 0 || joltAge > .6 ? 0 : Math.sin(joltAge / .6 * Math.PI) * .38
      car.group.position.y = world.reducedMotion ? 0 : jolt + (moving && time ? Math.sin(time * 12) * .035 : 0)
      car.group.rotation.z = -turn * .24 + passing * .035
      car.group.rotation.x = jolt * .3
      car.wheels.forEach(wheel => { wheel.rotation.x = moving && !world.reducedMotion ? -roadMotion * 2 : 0 })
      dust.count = world.reducedMotion || !moving ? 0 : [20, 10, 5][world.stats.quality]
      for (let i = 0; i < dust.count; i++) {
        const age = (time * 1.1 + i / dust.count) % 1, size = .12 + age * .42
        dustMatrix.makeScale(size, size * .65, size).setPosition(
          car.group.position.x + (i % 2 ? 1 : -1) * (.7 + age * .9),
          .18 + age * .45, car.group.position.z + 2.7 + age * 6)
        dust.setMatrixAt(i, dustMatrix)
      }
      if (dust.count) dust.instanceMatrix.needsUpdate = true
      car.rack.visible = !!p?.boosts.includes('rack')
      car.tea.visible = !!p?.boosts.includes('tea')
      trunk.position.copy(car.group.position)
      trunk.rotation.copy(car.group.rotation)
      trunk.scale.setScalar(atStop ? 1 : 1.45)
      if (atStop) trunk.position.set(0, 0, 0)
      cargoObjects.forEach(({ object }, index) => {
        if (atStop) {
          object.position.set(1 + index % 3 * 3, .15, 5 + Math.floor(index / 3) * 4.3)
          object.scale.setScalar(.9)
          if (viewport.phone) world.place(object, 14 + index % 4 * 24, (viewport.height * .48 + Math.floor(index / 4) * 52) / viewport.height * 100)
        } else {
          object.position.set((index % 3 - 1) * .65, 1.3 + Math.floor(index / 6) * .48, 1.5 + Math.floor(index % 6 / 3) * .7)
          object.scale.setScalar(.46)
          if (!world.reducedMotion && object.userData.rewardAt) {
            const age = time - object.userData.rewardAt
            if (age >= 0 && age < .9) {
              const t = age / .9
              object.position.y = .2 + (object.position.y - .2) * t + Math.sin(t * Math.PI) * 3.5
              object.position.z = -3.5 + (object.position.z + 3.5) * t
              object.position.x *= t
              object.scale.setScalar(.9 - t * .44)
            }
          }
        }
      })
      const rivals = state?.players.filter(player => player.name !== p?.name) ?? []
      for (const other of others) if (other.name && !rivals.some(driver => driver.name === other.name)) { other.name = ''; other.placed = false }
      for (const driver of rivals) if (!others.some(other => other.name === driver.name)) {
        const slot = others.find(other => !other.name)
        if (slot) slot.name = driver.name
      }
      const labels: { x: number; y: number; width: number }[] = []
      ownLabel.hidden = !p || sceneWelcome
      if (p) setText(ownLabel, controls?.capture || p.name !== controls?.self() ? `İzlenen: ${p.name}` : p.name === 'Sen' ? 'Sen' : `${p.name} · Sen`)
      if (!ownLabel.hidden) {
        car.group.getWorldPosition(labelPoint); labelPoint.y += 5.3; labelPoint.project(world.camera)
        labels.push({ x: (labelPoint.x + 1) * root.clientWidth / 2, y: (1 - labelPoint.y) * root.clientHeight / 2, width: ownLabel.offsetWidth })
      }
      const ordered = [...others].sort((a, b) => Math.abs(field.findIndex(p => p.name === a.name) - field.findIndex(q => q.name === p?.name))
        - Math.abs(field.findIndex(p => p.name === b.name) - field.findIndex(q => q.name === p?.name)))
      ordered.forEach(other => {
        const driver = rivals.find(driver => driver.name === other.name)
        other.group.visible = !!driver
        other.label.hidden = !driver
        if (!driver || !p) return
        const rank = field.findIndex(p => p.name === driver.name) + 1
        setText(other.label, `${rank}. ${driver.name} · ${projectedScore(driver)}`)
        other.label.dataset.driver = driver.name
        other.label.dataset.rank = String(rank)
        const target = finishing ? finishPosition(driver) : { z: standingDepth(driver, p, field), x: 0 }
        const passingOffset = passingNames.has(driver.name) ? passing * (passing > 0 ? 3 : 1.5) : 0
        const z = (finishing || world.reducedMotion || !other.placed ? target.z : other.group.position.z
          + (target.z - other.group.position.z) * Math.min(1, dt * 5)) + passingOffset * Math.min(1, dt * 10)
        const x = finishing ? target.x : (driver.lane - 1) * halfWidth(z) * 2 / 3
        other.group.position.set(x, 0, z)
        other.placed = true
        other.label.dataset.depth = String(target.z)
        other.label.dataset.shownDepth = String(z)
        other.label.dataset.lane = String(driver.lane)
        other.group.scale.setScalar(Math.max(.4, Math.min(1.1, .6 + (z + 9) * .014)))
        const nearMe = Math.abs(other.group.position.x - car.group.position.x) < 3.5 && Math.abs(z - car.group.position.z) < 6
        other.materials.forEach(material => {
          material.transparent = nearMe
          material.opacity = nearMe ? .24 : 1
          material.depthWrite = !nearMe
        })
        other.group.getWorldPosition(other.point); other.point.y += 2.5
        other.point.project(world.camera)
        const px = (other.point.x + 1) * root.clientWidth / 2, py = (1 - other.point.y) * root.clientHeight / 2
        const width = other.label.offsetWidth
        const nameOverlap = !finishing && (Math.abs(other.group.position.x - car.group.position.x) < 3 && Math.abs(z - car.group.position.z) < 4)
          || labels.some(label => Math.abs(label.x - px) < (label.width + width) / 2 + 5 && Math.abs(label.y - py) < 24)
        other.label.hidden ||= nameOverlap || py < root.clientHeight * .42 || py > root.clientHeight * .96
        if (!other.label.hidden) labels.push({ x: px, y: py, width })
      })
      root.dataset.carCount = String(rivals.length + Number(!!p))
      for (const { event, object, target, label } of events) {
        const practiceOverlap = state?.round === 0 && event.kind === 'present'
          && roadEvents.some(other => other.kind === 'roadworks' && other.at === event.at && other.lane === event.lane)
        if (practiceOverlap) { object.visible = false; label.hidden = true; if (target) { target.hidden = true; target.disabled = true }; continue }
        const contact = event.at + eventWindow / 2
        const collected = event.kind === 'present' && !!p?.seen.includes(event.id)
        const rejected = event.kind === 'present' && p?.notice?.item === event.id && p.notice.at === contact
        const feedback = playing && !p?.arrivedAt && lastServerElapsed >= contact
          && lastServerElapsed < contact + 1800 && (collected || rejected)
        const visible = playing && !p?.arrivedAt && !!p && !p.seen.includes(event.id)
          && lastServerElapsed >= event.at && lastServerElapsed < event.at + eventWindow
        object.visible = !!visible
        label.hidden = !visible && !feedback
        label.classList.toggle('sila-pickup-feedback', !!feedback)
        label.classList.toggle('is-full', !!feedback && !!rejected)
        const name = event.kind === 'present' ? presents[event.present].name : 'Yol çalışması · +3 sn'
        setText(label, feedback ? collected ? `${name} alındı` : p!.notice!.message : name)
        if (target) {
          target.hidden = !visible || !canSteer || lastServerElapsed >= contact || visualElapsed >= contact
          target.disabled = target.hidden
        }
        if (!visible && !feedback) continue
        const t = Math.max(0, Math.min(1, (visualElapsed - event.at) / eventWindow))
        // Server pickup and roadworks contact both happen beside the car at z=18.
        const z = feedback ? 18 : 3 + t * 30
        object.position.set((event.lane - 1) * halfWidth(z) * 2 / 3, .12, z)
        object.scale.setScalar(.8 + t * .7)
        if (feedback && collected) object.visible = false
        if (event.kind === 'present') object.rotation.y = time ? Math.sin(time * 2) * .12 : 0
        object.getWorldPosition(labelPoint); labelPoint.y += 2.5; labelPoint.project(world.camera)
        const px = (labelPoint.x + 1) * root.clientWidth / 2, py = (1 - labelPoint.y) * root.clientHeight / 2
        label.hidden ||= labels.some(driver => Math.abs(driver.x - px) < (driver.width + label.offsetWidth) / 2 + 4
          && Math.abs(driver.y - py) < (24 + label.offsetHeight) / 2 + 4)
      }
    })

    update = state => {
      latest = state
      const p = subject(state)
      field = state.phase === 'results' ? [...state.players].sort((a, b) => compareStanding(a, b)) : standings(state.players)
      elapsed = state.phase === 'waiting' ? 0 : Math.max(0, state.now - state.starts)
      presentedAt = performance.now()
      lastServerElapsed = elapsedTime(state)
      if (Math.abs(lastServerElapsed - visualElapsed) > 1000) visualElapsed = lastServerElapsed
      if (activeRound !== state.round || (state.phase === 'waiting' && previousPhase !== 'waiting')) {
        activeRound = state.round; lastArrival = 0; shownLane = p?.lane ?? 1; feed = rivalFeed()
        ranked = false; previousRank = -1; previousLane = p?.lane; laneChanges = 0
        turnAt = joltAt = passingAt = -10; turnDirection = passingDirection = 0
        lastPenalties = p?.penalties ?? 0; roadMotion = 0; lastOrder = []; passingNames.clear()
        placePop?.cancel()
        others.forEach(other => { other.name = ''; other.placed = false })
      }
      if (state.phase !== previousPhase) {
        world.celebrateAt(state.phase === 'results' ? home.traveller : null)
        if (state.phase === 'results') { resultAt = performance.now() / 1000; world.sound('win') }
      }
      previousPhase = state.phase
      const playing = state.phase === 'playing'
      if (world.reducedMotion) placePop?.cancel()
      const stop = stopAt(elapsed)
      canSteer = !!controls && !!p && playing && !p.arrivedAt && !controls.capture
      arrival = p?.arrivedAt ?? 0
      welcomeAt = homecomingAt(state.players)
      presentingWinner = state.phase === 'results' && elapsed >= welcomeAt + 3000
      presentationPlayer = presentingWinner ? field[0] : p
      const phase = p ? finishPhase(p, state.players, elapsed) : 'road'
      sceneWelcome = welcoming = phase === 'welcome'
      ownLabel.hidden = sceneWelcome || !p
      root.dataset.racePhase = phase
      root.parentElement?.classList.toggle('sila-finishing', phase === 'finish')
      finish.hidden = phase !== 'finish'
      if (p) {
        const rank = field.findIndex(driver => driver.name === p.name), front = field[rank - 1], follower = field[rank + 1]
        ranked ||= field.some(driver => projectedScore(driver) !== projectedScore(p))
        sign.classList.toggle('is-neutral', !ranked)
        placeNumber.hidden = fieldSize.hidden = rivals.hidden = ranked === false
        startMessage.hidden = ranked
        setText(startMessage, state.phase === 'waiting' ? 'Yola çıkıyoruz!' : 'Yarış başladı!')
        if (ranked) {
          setText(placeNumber, `${rank + 1}.`)
          setText(fieldSize, `/${field.length}`)
          if (previousRank >= 0 && rank !== previousRank && !world.reducedMotion) {
            if (playing && !p.arrivedAt && !stop) {
              passingAt = performance.now() / 1000; passingDirection = rank < previousRank ? 1 : -1
              passingNames = new Set(rank < previousRank ? lastOrder.slice(rank, previousRank) : lastOrder.slice(previousRank + 1, rank + 1))
            }
            placePop?.cancel()
            placePop = placeNumber.animate([
              { transform: 'scale(1)', color: rank < previousRank ? '#a4ffb9' : '#ffc2b7' },
              { transform: rank < previousRank ? 'scale(1.45)' : 'scale(1.18)', color: rank < previousRank ? '#a4ffb9' : '#ffc2b7', offset: .3 },
              { transform: 'scale(1)', color: '#fff0b0' },
            ], { duration: 650, easing: 'ease-out' })
          }
          previousRank = rank
        }
        for (const [i, rival] of [front, follower].entries()) {
          const { chip, name, gap } = rivalChips[i]
          const points = rival ? Math.abs(projectedScore(rival) - projectedScore(p)) : 0
          setText(name, rival?.name ?? (i ? 'Son sürücüsün' : 'Lidersin'))
          setText(gap, rival ? String(points) : '')
          chip.setAttribute('aria-label', rival ? `${i ? 'Arkanda' : 'Önünde'}: ${rival.name}, ${points} puan fark` : i ? 'Arkanda sürücü yok' : 'Puan lideri sensin')
        }
        sign.dataset.focus = p.name; sign.dataset.place = String(rank + 1); sign.dataset.score = String(projectedScore(p))
        sign.setAttribute('aria-label', `${controls?.capture ? `İzlenen: ${p.name}. ` : ''}${ranked ? `${rank + 1}. sıra, ${field.length} sürücü. ${ahead.getAttribute('aria-label')}. ${behind.getAttribute('aria-label')}.` : `${startMessage.textContent} Hepiniz eşit puandasınız.`} Tahmini ${projectedScore(p)} puan. Eşit puanda varış süresi, sonra Türkçe ad sırası kullanılır.`)
        if (playing && previousLane !== undefined && p.lane !== previousLane) {
          laneChanges++; world.sound('horn'); turnAt = performance.now() / 1000
          turnDirection = Math.sign(p.lane - previousLane)
        }
        if (playing && p.penalties > lastPenalties) joltAt = performance.now() / 1000
        lastPenalties = p.penalties; lastOrder = field.map(driver => driver.name)
        previousLane = p.lane
        const arrivals = arrivalOrder(state.players)
        setText(finishTitle, `Memlekete varış · ${arrivals.findIndex(driver => driver.name === p.name) + 1}./${state.players.length}`)
      }
      if (sceneWelcome) {
        others.forEach(({ label }) => { label.hidden = true })
      }
      if (sceneWelcome || !p || !playing) {
        events.forEach(({ object, target, label }) => {
          object.visible = false; label.hidden = true
          if (target) { target.hidden = true; target.disabled = true }
        })
      }
      if (welcomeAt !== lastArrival) { lastArrival = welcomeAt; greetingAge = 0 }
      const stage = arrival ? route.length - 1 : Math.max(0, route.findLastIndex(stop => elapsed >= stop.at))
      if (stage !== stageIndex) {
        stageIndex = stage
        const palette = palettes[stage]
        terrain.material.color.set(palette.ground)
        hills.forEach(hill => hill.material.color.set(palette.hill))
        mountains.forEach(({ mountain, snow }) => { mountain.material.color.set(palette.mountain); snow.visible = stage === 0 })
        scenery.forEach((g, i) => { g.visible = i === stage })
      }
      const palette = palettes[stage]
      root.style.background = sceneWelcome ? 'linear-gradient(#ce819a, #ffc7a0 55%, #7ba36c)'
        : `linear-gradient(color-mix(in srgb, ${palette.sky}, #ce819a calc(var(--sila-sunset, 0) * 100%)),
          color-mix(in srgb, ${palette.glow}, #ffc7a0 calc(var(--sila-sunset, 0) * 100%)) 58%, ${palette.ground})`
      const percent = p ? progress(p, elapsed) * 100 : 0
      dots.forEach((dot, i) => {
        dot.classList.toggle('passed', i <= stage)
        dot.style.left = `${i === route.length - 1 ? 100 : route[i].at / (p ? driveTime(p) : route.at(-1)!.at) * 100}%`
      })
      routeCar.style.left = `${percent}%`
      setText(city, stage === route.length - 1 ? p?.city || 'Memleket' : route[stage].name)
      setText(distance, stop ? `Mola ${seconds(stop.at + 5000 - elapsed)}` : `%${Math.floor(percent)}`)
      itinerary.setAttribute('aria-label', `${city.textContent}. Yolun yüzde ${Math.floor(percent)} kadarı tamamlandı. Duraklar: ${route.map(stop => stop.name).join(', ')}.${stop ? ` Mola, ${seconds(stop.at + 5000 - elapsed)}.` : ''}`)
      sign.hidden = state.phase === 'waiting' && !state.players.length
        || state.phase === 'results' && elapsed >= homecomingAt(state.players) + 3000
      itinerary.hidden = sign.hidden || state.phase === 'waiting'
      cargo.hidden = !p || !!arrival || state.phase === 'waiting'
      cue.hidden = !!arrival || laneChanges >= 2
      for (const { target, anchor } of laneTargets) {
        target.hidden = !canSteer; target.disabled = !canSteer; anchor.visible = canSteer || !p
      }
      wishPortraits.forEach(({ g, label, item }) => {
        g.visible = !arrival; label.hidden = !!arrival
        label.classList.toggle('fulfilled', !!p?.trunk.includes(item))
        label.setAttribute('aria-label', p?.trunk.includes(item) ? `${presents[item].name} dileği tamamlandı, 30 puan` : `Ailenin dileği: ${presents[item].name}, 30 puan`)
      })
      if (p) {
        setText(cue, stop ? 'Mola! Bırakmak için bagajdaki hediyeye dokun' : 'Şeride geç · Hediyeyi geçerken al · İstemiyorsan kaçın')
        const recent = playing && !p.arrivedAt ? roadEvents.findLast(event => event.kind === 'present'
          && elapsed >= event.at + eventWindow / 2 && elapsed < event.at + eventWindow / 2 + 1800
          && (p.seen.includes(event.id) || p.notice?.item === event.id && p.notice.at === event.at + eventWindow / 2)) : undefined
        const message = recent?.kind === 'present'
          ? p.seen.includes(recent.id) ? `${presents[recent.present].name} alındı` : p.notice!.message : ''
        if (message && announcedPickup !== message) {
          root.dispatchEvent(new CustomEvent('game-feedback', { bubbles: true, detail: { message, target: cargo } }))
        }
        announcedPickup = message
        setText(cargoCount, `${world.viewport.phone ? '' : 'Bagaj '}${trunkSlots(p)}/${trunkCapacity(p)}`)
        setText(cargoNote, `Yük +${Math.max(0, trunkSlots(p) - 8) * 2} sn${p.penalties ? ` · Yol +${p.penalties / 1000} sn` : ''}`)
        cargo.setAttribute('aria-label', `Bagaj ${trunkSlots(p)}/${trunkCapacity(p)} yer. ${cargoNote.textContent}`)
        cargo.classList.toggle('at-stop', !!stop)
        const key = `${state.round}:${p.trunk.join(',')}`
        if (key !== trunkKey) {
          trunkKey = key
          const remaining = new Map<number, number>()
          cargoObjects.forEach(({ object }) => remaining.set(object.userData.item, (remaining.get(object.userData.item) ?? 0) + 1))
          cargoObjects.forEach(({ object }) => world.removeObject(object))
          cargoObjects.length = 0
          p.trunk.forEach((item, index) => {
            const object = makePresent(world, item, trunk)
            object.name = 'sila-roof-present'; object.userData.item = item
            const old = remaining.get(item) ?? 0
            remaining.set(item, Math.max(0, old - 1))
            object.userData.rewardAt = !firstTrunk && !old ? performance.now() / 1000 : 0
            if (object.userData.rewardAt) world.sound('pickup')
            object.traverse(node => {
              if (!('material' in node)) return
              const material = node.material as ReturnType<World['box']>['material']
              material.transparent = true
              material.depthTest = material.depthWrite = false
              node.renderOrder = 101
            })
            object.position.set((index % 3 - 1) * .65, 1.3 + Math.floor(index / 6) * .48, 1.5 + Math.floor(index % 6 / 3) * .7)
            object.scale.setScalar(.46)
            const target = world.target(object, `${presents[item].name} bırak, ${index + 1}. hediye, ${presents[item].slots} yer`, () => {
              const player = latest && own(latest, controls)
              if (latest?.phase === 'playing' && player && !player.arrivedAt && stopAt(elapsed) && !controls?.capture)
                controls?.send({ kind: 'drop', index })
            }, 'sila-trunk-target', .3)
            target.dataset.trunkIndex = String(index)
            cargoObjects.push({ object, target })
          })
          firstTrunk = false
        }
        cargoObjects.forEach(({ target }) => {
          target.hidden = !stop || !canSteer
          target.disabled = !stop || !canSteer
        })
        const scenePlayer = presentationPlayer ?? p
        const elder = scenePlayer.family === 'nine' || scenePlayer.family === 'dede'
        const count = scenePlayer.family === 'komşular' ? 3 : scenePlayer.family === 'kardeşler' ? 2 : 1
        home.count = count
        home.family.forEach((member, i) => { member.visible = sceneWelcome && i < count })
        home.seniors.forEach((variants, i) => variants.forEach((member, gender) => {
          member.visible = elder && i === 0 && gender === (scenePlayer.family === 'dede' ? 1 : 0)
          world.dressElder(member, gender ? 1 : 2)
        }))
        home.regulars.forEach((variants, i) => variants.forEach((member, gender) => {
          member.visible = (!elder || i !== 0) && gender === (scenePlayer.family === 'baba' ? 1 : i % 2)
        }))
        if (sceneWelcome) {
          setText(title, presentingWinner ? `Tebrikler, ${scenePlayer.name}!` : `Hoş geldin, ${scenePlayer.name}!`)
          const family = ({ anne: 'Annen', baba: 'Baban', nine: 'Ninen', dede: 'Deden', kardeşler: 'Kardeşlerin', komşular: 'Komşuların' } as Record<string, string>)[scenePlayer.family] ?? 'Ailen'
          setText(greeting, presentingWinner ? `${scenePlayer.score} puan · Yolun birincisi` : `${scenePlayer.city} · ${family} seni bekliyordu.`)
          home.travellerBody.visible = scenePlayer.outfit !== 'Güneş'
          home.sunnyBody.visible = scenePlayer.outfit === 'Güneş'
          const actor = scenePlayer.outfit === 'Güneş' ? home.sunnyBody : home.travellerBody
          if (home.crown.parent !== actor) actor.add(home.crown, home.carried)
        }
        const app = root.parentElement
        const busy = !!app?.matches('.has-coach,.is-practicing')
          || (!!app?.matches('.has-feedback') && app.querySelector<HTMLElement>('.object-feedback')?.dataset.action !== 'lane')
          || phase !== 'road' || !playing
        const event = feed.update(state.players, p.name, performance.now(), busy)
        if (event) root.dispatchEvent(new CustomEvent('game-feedback', { bubbles: true, detail: { message: event.text, target: sign, rival: event.kind } }))
      } else {
        announcedPickup = ''
        cargoObjects.forEach(({ target }) => { target.hidden = true; target.disabled = true })
      }
      refreshWelcome()
    }
    if (latest) update(latest)
  }).catch(error => worldError(root, error))
  return state => {
    if (round !== state.round || state.phase === 'waiting') { round = state.round; skipped = false }
    const resultsAt = state.phase === 'results' ? state.resultsAt : undefined
    root.parentElement?.classList.toggle('sila-results-intro', resultsAt !== undefined && state.now - resultsAt < 3000)
    latest = state
    decorateResults(state)
    update?.(state)
    if (state.phase === 'results' && elapsed < homecomingAt(state.players) + 3000) root.parentElement?.classList.add('sila-results-intro')
  }
})

function makeCar(world: World, color: string, ownCar: boolean, parent: ReturnType<World['group']>) {
  const g = world.group(parent)
  world.ball('#263e52', 0, .12, .15, 1.35, .08, 2.4, g)
  world.box(color, 0, .8, 0, 2.35, .85, 4.25, g)
  world.ball(color, 0, 1.1, -1.35, 1.16, .55, .9, g)
  world.box(color, 0, 1.5, -.05, 1.95, 1.2, 2.15, g)
  world.box('#a0e3e3', 0, 1.73, -1.17, 1.65, .7, .07, g).rotation.x = -.18
  world.box('#245569', 0, 1.75, 1.06, 1.6, .65, .07, g)
  for (const s of [-1, 1]) {
    world.box('#8ad4dc', s * 1.01, 1.72, -.05, .06, .63, 1.68, g)
    world.box(color, s * 1.05, 1.72, 0, .08, .7, .12, g)
    world.box('#fff1bf', s * .77, .98, -2.13, .48, .25, .08, g)
    world.box('#eb5960', s * .84, .93, 2.15, .42, .24, .08, g)
    world.box('#325c6e', s * 1.24, 1.45, -.8, .3, .18, .27, g)
    for (const z of [-1.35, 1.35]) {
      const wheel = world.disk('#293c53', s * 1.14, .53, z, .49, .28, g)
      wheel.rotation.z = Math.PI / 2
      const hub = world.disk('#efddbc', s * 1.3, .53, z, .24, .03, g)
      hub.rotation.z = Math.PI / 2
    }
  }
  world.box('#fff0c8', 0, .5, 2.17, 2.1, .18, .12, g)
  world.box('#fff8d8', 0, .9, 2.18, .6, .22, .04, g)
  if (ownCar) {
    world.box('#346571', 0, 1.24, 1.48, 1.9, .12, 1.04, g)
    world.box(color, 0, 1.4, 2, 2.25, .4, .15, g)
    world.box('#fff1c0', 0, 1.57, -1.6, .25, .05, .8, g)
  }
  world.bake(g)
  const wheels = ownCar ? [-1, 1].flatMap(side => [-1.35, 1.35].map(z => {
    const spokes = world.group(g); spokes.name = 'sila-wheel-spokes'
    spokes.position.set(side * 1.33, .53, z)
    world.box('#34536a', 0, 0, 0, .035, .42, .06, spokes)
    world.box('#34536a', 0, 0, 0, .035, .06, .42, spokes)
    world.bake(spokes)
    return spokes
  })) : []
  const rack = world.group(g)
  for (const x of [-.8, .8]) world.box('#314e5b', x, 2.18, -.05, .1, .18, 1.8, rack)
  for (const z of [-.7, .6]) world.box('#314e5b', 0, 2.3, z, 2, .1, .1, rack)
  for (let i = 0; i < 2; i++) {
    const gift = world.gift(i + 1, rack); gift.position.set(i * .85 - .45, 2.33, -.1); gift.scale.setScalar(.8)
  }
  world.bake(rack); rack.visible = false
  const tea = world.group(g)
  tea.position.set(1.3, 1.4, .6)
  world.disk('#df584e', 0, .2, 0, .22, .5, tea)
  world.disk('#fff0be', 0, .48, 0, .25, .09, tea)
  world.box('#fff0be', .24, .2, 0, .1, .3, .12, tea)
  world.bake(tea); tea.visible = false
  const materials: ReturnType<World['box']>['material'][] = []
  g.traverse(node => {
    if (!('material' in node)) return
    const material = node.material as ReturnType<World['box']>['material']
    materials.push(material)
    if (ownCar) { material.transparent = true; material.depthTest = material.depthWrite = false; node.renderOrder = 100 }
  })
  return { group: g, rack, tea, materials, wheels }
}

function makePresent(world: World, item: number, parent: ReturnType<World['group']>) {
  const g = world.group(parent)
  if (item === 0) {
    world.box('#814c49', 0, .35, 0, 1.2, .65, .8, g)
    world.box('#f17e8e', 0, .7, 0, 1.3, .13, .9, g)
    world.box('#ffe4a0', 0, .78, 0, .22, .04, .9, g)
    for (let i = 0; i < 3; i++) world.ball('#e8b77c', -.36 + i * .36, .86, 0, .1, .05, .1, g)
  } else if (item === 1) {
    world.box('#eac283', 0, .65, 0, .8, 1.25, .6, g)
    world.box('#308e87', 0, .65, .32, .73, .55, .04, g)
    world.ball('#633e35', 0, .65, .36, .14, .2, .04, g)
    world.box('#816143', 0, 1.27, 0, .85, .1, .62, g)
  } else if (item === 2) {
    world.ball('#e4aa63', 0, .7, 0, .43, .52, .33, g)
    world.ball('#f4bf7b', 0, 1.35, 0, .46, .42, .35, g)
    for (const s of [-1, 1]) {
      world.ball('#df9b58', s * .35, 1.65, 0, .18, .18, .14, g)
      world.ball('#e4aa63', s * .5, .82, 0, .23, .2, .22, g)
      world.ball('#c8854c', s * .25, .24, .15, .23, .2, .27, g)
      world.ball('#3d3849', s * .15, 1.42, .32, .045, .05, .03, g)
    }
    world.ball('#704b3d', 0, 1.22, .36, .09, .07, .04, g)
    world.box('#ed6577', 0, .97, .35, .45, .15, .1, g)
  } else if (item === 3) {
    world.box('#f47763', 0, .25, 0, .9, .5, .8, g)
    world.box('#a7e5df', 0, .95, 0, .7, .95, .65, g)
    world.box('#fff1bd', 0, 1.48, 0, .83, .12, .78, g)
    world.box('#fff1bd', .48, 1, 0, .16, .58, .2, g)
    world.ball('#fff1bd', 0, .28, .42, .1, .1, .04, g)
  } else {
    for (const x of [-.62, .62]) {
      const tire = world.disk('#31485b', x, .5, 0, .48, .12, g); tire.rotation.x = Math.PI / 2
      const hub = world.disk('#d8e6d3', x, .5, .07, .33, .03, g); hub.rotation.x = Math.PI / 2
    }
    for (const [x, y, length, angle] of [[-.35, .78, .8, -.7], [.15, .75, .85, .7], [.5, 1, 1, -.25], [-.3, 1.05, .7, .2]]) {
      const tube = world.box('#f7c240', x, y, .12, .09, length, .09, g); tube.rotation.z = angle
    }
    world.box('#334e60', -.3, 1.38, .12, .45, .1, .22, g)
    world.box('#334e60', .58, 1.55, .12, .4, .1, .18, g)
  }
  world.bake(g)
  return g
}

function makeWorks(world: World, parent: ReturnType<World['group']>) {
  const g = world.group(parent)
  for (const x of [-.9, .9]) {
    world.box('#fff0c8', x, .45, 0, .15, .9, .2, g)
    world.box('#f6a24d', x, .08, 0, .6, .15, .6, g)
    world.ball('#ffbd4e', x, 1.45, 0, .18, .18, .15, g)
  }
  world.box('#fff0c8', 0, 1, 0, 2.3, .62, .18, g)
  for (let i = 0; i < 5; i++) {
    const stripe = world.box('#f4834e', -.88 + i * .44, 1, .11, .2, .61, .04, g)
    stripe.rotation.z = -.35
  }
  world.bake(g)
  return g
}

function makeHomecoming(world: World) {
  const group = world.group(); group.visible = false
  world.disk('#76a65a', 0, -.35, 0, 24, .5, group)
  world.box('#ebcc96', 0, -.02, 0, 5, .12, 34, group)
  const house = world.house(0, 0, -6.5, group); house.scale.setScalar(2.1)
  world.box('#ffda85', 0, 1.5, -3.72, 1.45, 2.8, .07, group)
  for (const x of [-7, 7]) {
    const tree = world.tree(x, -4, 2.1, group); world.bake(tree); world.wind(tree)
    world.disk('#cf775b', x * .65, .45, -1.5, .55, .8, group)
    for (let i = 0; i < 4; i++) world.ball(i % 2 ? '#f5bc4c' : '#f47f91', x * .65 + Math.sin(i * 2) * .32, 1.05, -1.5 + Math.cos(i * 2) * .3, .24, .25, .24, group)
  }
  const sunset = world.group(group); sunset.name = 'sila-arrival-sun'
  world.ball('#ffbd6c', 8, 9, -11, 3.5, 3.5, .35, sunset); world.bake(sunset)
  world.bake(group)
  const traveller = world.group(group)
  traveller.scale.setScalar(2.6)
  const travellerBody = world.person(1, false, traveller)
  travellerBody.name = 'sila-traveller-body'; travellerBody.userData.foreground = true
  const sunnyBody = world.person(2, false, traveller); sunnyBody.visible = false
  sunnyBody.userData.foreground = true
  const crown = world.crown(travellerBody); crown.name = 'sila-winner-crown'; crown.visible = false
  const carried = world.gift(0, travellerBody); carried.position.set(.15, .9, .6); carried.scale.setScalar(.55)
  const family = Array.from({ length: 3 }, (_, i) => {
    const member = world.group(group); member.scale.setScalar(i ? 2.1 : 2.7); return member
  })
  const regulars = family.map((member, i) => [world.person(i, false, member), world.person(i + 1, false, member)])
  const seniors = family.map((member, i) => [world.person(i, true, member), world.person(i + 1, true, member)])
  for (let i = 0; i < 4; i++) {
    const gift = world.gift(i, group)
    gift.position.set(-5.4 + i % 2 * 1.1, .05, 3.8 + Math.floor(i / 2) * .9)
    gift.scale.setScalar(.9)
  }
  return { group, traveller, travellerBody, sunnyBody, crown, carried, family, regulars, seniors, count: 1 }
}
