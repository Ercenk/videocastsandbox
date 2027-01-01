import { el, gameClient, own, seconds, setText } from '../../src/seasonal-client.ts'
import { createWorld, icon, worldError, type World } from '../../src/seasonal-world.ts'
import type { SeasonalState, Visitor } from '../../src/seasonal.ts'
import { liveCompetition } from '../../src/seasonal-competition-client.ts'
import { meta, dishes, guests } from './shared.ts'
import './scene.css'

type Group = ReturnType<World['group']>
const clamp = (n: number) => Math.max(0, Math.min(1, n))
const capacity = (p: Visitor) => Math.min(8, Math.min(...p.courses) * 2)
const courseNames = ['Çorba', 'Yan yemek', 'Tatlı', 'Ana yemek']
const menuNames = ['Mercimek', 'Ezogelin', 'Pilav', 'Dolma', 'Güllaç', 'Baklava', 'Güveç', 'Karnıyarık']
const courseArt = [
  '<path d="M7 25h34c-1 12-8 17-17 17S8 37 7 25Z" fill="#e6ab55"/><path d="M13 18c-5-5 5-6 0-11m11 11c-5-5 5-6 0-11m11 11c-5-5 5-6 0-11" fill="none" stroke="#925341" stroke-width="2.5"/><ellipse cx="24" cy="25" rx="17" ry="4" fill="#c56c32"/>',
  '<ellipse cx="24" cy="35" rx="20" ry="7" fill="#d89e59"/><path d="M9 33c1-23 29-23 30 0Z" fill="#fff3c9"/><path d="m17 23 3 2m4-6 3 2m3 6 3 2m-11 0 3 2" stroke="#b48b48" stroke-width="2.5" stroke-linecap="round"/>',
  '<ellipse cx="24" cy="37" rx="20" ry="6" fill="#f3d9a1"/><path d="m9 20 24-7 7 21-24 7Z" fill="#ad7134"/><path d="m9 20 24-7 5 6-24 7Z" fill="#f4cb70"/><path d="m14 29 24-7m-22 13 24-7" stroke="#f4cb70" stroke-width="3"/><ellipse cx="25" cy="19" rx="4" ry="2" fill="#688f3e"/>',
  '<path d="M8 20h32v10c0 10-32 10-32 0Z" fill="#ac5039"/><ellipse cx="24" cy="20" rx="16" ry="6" fill="#e0a45f"/><path d="M8 22H3v9h6m31-9h5v9h-6" fill="none" stroke="#ac5039" stroke-width="3"/><path d="m14 18 5-2 2 5m5-4 5-2 3 6" fill="none" stroke="#68843b" stroke-width="4"/>',
]

function explain(target: HTMLElement, message: string) {
  target.dispatchEvent(new CustomEvent('game-feedback', { bubbles: true, detail: { message, target } }))
}

function eligibleStove(p: Visitor, index: number, dish: number, elapsed: number) {
  return !p.stoves[index] && (index < 2 || p.boosts.includes('stove'))
    && elapsed < (index === 2 ? 75_000 : 150_000)
    && elapsed + dishes[dish].seconds * 1000 <= (index === 2 ? 75_000 : 150_000)
}

export default gameClient(meta, (root, controls) => {
  const competition = liveCompetition(root, 'iftar', controls)
  const score = el('div', '', 'world-score')
  const cue = el('div', 'Bir yemeğe dokun; boş ocakta pişsin', 'iftar-scene-status')
  cue.setAttribute('role', 'status')
  cue.setAttribute('aria-live', 'polite')
  const setStrip = el('section', '', 'course-strip course-slots')
  setStrip.setAttribute('aria-label', 'Sofradaki dört çeşit')
  setStrip.hidden = true
  const setHeading = el('p', 'Bir takım = iki konukluk yer', 'course-heading')
  const courseList = el('div', '', 'course-list')
  const courseCells = courseNames.map((name, i) => {
    const cell = el('div', '', 'course-cell')
    cell.setAttribute('role', 'img')
    cell.dataset.course = String(i)
    cell.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${courseArt[i]}</svg>`
    const label = el('span', name)
    const count = el('strong', '0/1')
    cell.append(label, count)
    courseList.append(cell)
    return { cell, count }
  })
  setStrip.append(setHeading, courseList)
  const welcome = el('section', '', 'banquet-welcome')
  welcome.append(el('h2', 'Sofra hazır, komşum!'), el('p', 'Aynı sokakta, aynı sofrada.'))
  root.append(score, cue, setStrip, welcome)
  let latest: SeasonalState | undefined
  let update: ((state: SeasonalState) => void) | undefined
  let selected: number | undefined
  let dishTip: ReturnType<typeof setTimeout> | undefined
  let coursePulse: ReturnType<typeof setTimeout> | undefined

  void createWorld(root, 'iftar').then(world => {
    let active: SeasonalState | undefined
    let elapsed = 0
    let results = false
    function chooseStove(p: Visitor, dish: number) {
      if (selected !== undefined && eligibleStove(p, selected, dish, elapsed)) return selected
      return [0, 1, 2].findIndex(index => eligibleStove(p, index, dish, elapsed))
    }
    // Positions use screen fractions so the street and counter retain their
    // breathing room in both phone and 9:16 capture portraits.
    let halfHeight = 20
    function place(g: Group, x: number, row: number, y = 0) {
      g.position.set(x, y, ((1 - row * 2) * halfHeight - y * .76822) / -.64018)
    }

    const neighbourhood = buildStreet(world)
    const kitchen = world.group()
    const counter = world.group(kitchen)
    world.box('#4c283e', 0, -1.3, 0, 23, 3.8, 25, counter)
    world.box('#c77742', 0, .6, 0, 23, .6, 25, counter)
    world.box('#ffe0a2', 0, .95, 0, 23.2, .22, 25.2, counter)
    for (let i = 0; i < 13; i++) world.box('#ebbd82', -11 + i * 1.8, 1.07, 0, .035, .015, 25, counter)
    world.box('#5d3044', 0, -.2, 12.6, 23, 1.7, .3, counter)
    for (let i = 0; i < 14; i++) world.box('#b66a44', -11 + i * 1.7, -.2, 12.78, .08, 1.5, .05, counter)
    world.bake(counter)

    const cookers = [0, 1, 2].map(index => {
      const art = buildStove(world, index, kitchen)
      const b = world.target(art.g, `${index + 1}. ocak`, () => {
        const p = active && own(active, controls)
        if (!p || active?.phase !== 'playing' || controls?.capture) return
        const pot = p.stoves[index]
        if (pot) {
          if (elapsed >= pot.ready) controls?.send({ kind: 'serve', stove: index })
          else explain(b, `${dishes[pot.dish].name} henüz pişiyor. ${seconds(pot.ready - elapsed)} sonra tencereye dokunup sofraya koyabilirsin.`)
        } else {
          if (elapsed >= (index === 2 ? 75_000 : 150_000) || index === 2 && !p.boosts.includes('stove')) return
          selected = index
          if (active) update?.(active)
        }
      }, 'stove', 1.2)
      b.dataset.stove = String(index)
      const readout = world.label(art.g, '', 'stove-readout', 1.2)
      readout.innerHTML = '<svg class="cook-ring" viewBox="0 0 100 100" aria-hidden="true"><circle class="ring-track" cx="50" cy="50" r="44"/><circle class="ring-value" cx="50" cy="50" r="44"/></svg><span class="stove-state"></span>'
      const progress = readout.querySelector<SVGCircleElement>('.ring-value')!
      const status = readout.querySelector<HTMLElement>('.stove-state')!
      b.disabled = true
      b.hidden = !!controls?.capture
      return { ...art, b, readout, progress, status }
    })

    const menu = dishes.map((dish, index) => {
      const food = recipe(world, index, kitchen)
      food.scale.setScalar(1.48)
      const b = world.target(food, `${dish.name} · ${dish.seconds} sn`, () => {
        if (!active || active.phase !== 'playing' || controls?.capture) return
        const p = own(active, controls)
        if (!p) return
        const stove = chooseStove(p, index)
        if (stove < 0) {
          explain(b, 'Bu yemeği pişirecek uygun boş ocak yok. Hazır bir tencereye dokunarak yer açabilir ya da daha kısa süren bir yemek seçebilirsin.')
          return
        }
        menu.forEach(item => item.b.classList.toggle('is-selected', item.b === b))
        clearTimeout(dishTip)
        dishTip = setTimeout(() => b.classList.remove('is-selected'), 1800)
        controls?.send({ kind: 'cook', dish: index, stove })
        selected = undefined
      }, `dish-target${index % 4 === 0 ? ' column-left' : index % 4 === 3 ? ' column-right' : ''}`, .3)
      b.dataset.dish = String(index)
      b.append(el('span', `${dish.name} · ${dish.seconds} sn`, 'dish-tip'))
      const label = el('span', menuNames[index], 'dish-name')
      label.setAttribute('aria-hidden', 'true')
      b.append(label)
      b.title = dish.name
      b.disabled = true
      b.hidden = !!controls?.capture
      return { food, b }
    })

    const salt = world.group(kitchen)
    for (let i = 0; i < 2; i++) {
      world.disk(i ? '#b78251' : '#f5ead1', i * .65, .35, 0, .24, .65, salt)
      world.disk('#6d5350', i * .65, .72, 0, .25, .12, salt)
    }
    world.bake(salt)
    const bread = world.group(kitchen)
    world.disk('#b27843', 0, .16, 0, 1.1, .2, bread)
    for (let i = 0; i < 3; i++) {
      const loaf = world.ball('#eebd70', -.5 + i * .5, .4, 0, .27, .23, .85, bread)
      loaf.rotation.y = -.25 + i * .2
      for (let j = 0; j < 3; j++) world.box('#ffdfa0', -.5 + i * .5, .61, -.4 + j * .36, .3, .035, .06, bread).rotation.y = -.3
    }
    world.bake(bread)
    const foreground = world.group(kitchen)
    world.box('#ba7649', -5.8, .13, 0, 4.5, .22, 1.8, foreground)
    for (let i = 0; i < 3; i++) {
      const x = -7.2 + i * 1.3
      world.disk('#f7d9a3', x, .3, 0, .43, .08, foreground)
      world.disk('#c46f39', x, .57, 0, .24, .45, foreground)
      world.disk('#f4ba67', x, .81, 0, .28, .04, foreground)
      world.disk('#783e34', x, .84, 0, .22, .025, foreground)
    }
    world.ball('#b66a43', 7.3, .65, 0, 1, .7, .8, foreground)
    world.disk('#edbd72', 7.3, 1.28, 0, .67, .12, foreground)
    world.ball('#8b4850', 7.3, 1.47, 0, .17, .15, .16, foreground)
    for (let i = 0; i < 4; i++) world.ball('#d39456', 6.5 - i * .17, .55 + i * .23, .1, .25 - i * .025, .24, .2, foreground)
    for (let i = 0; i < 6; i++) world.ball('#70474c', 8.15 + Math.sin(i / 5 * Math.PI) * .55, .4 + i * .2, 0, .12, .17, .12, foreground)
    world.bake(foreground)

    const table = buildTable(world)
    const rivalTables = Array.from({ length: 3 }, (_, index) => {
      const g = world.group()
      const top = buildTabletop(world, g, 5.4, 2.4)
      const food = dishes.map((dish, i) => {
        const plate = recipe(world, i, g)
        plate.position.set((dish.course - 1.5) * 1.15, 1.15, 0); plate.scale.setScalar(.48)
        return plate
      })
      const people = Array.from({ length: 8 }, (_, i) => {
        const person = seatedNeighbour(world, i + index, g)
        person.scale.setScalar(.6)
        person.position.set((i % 4 - 1.5) * 1.2, 0, i < 4 ? -1.6 : 1.6)
        person.rotation.y = i < 4 ? 0 : Math.PI
        return person
      })
      const label = world.label(g, '', 'rival-table-label', 2.7)
      const name = el('strong'), points = el('span'), score = el('span'), guests = el('span')
      points.append(score)
      points.insertAdjacentHTML('beforeend', icon('people'))
      points.append(guests)
      label.append(name, points); label.hidden = true; g.visible = false; g.scale.setScalar(.65)
      return { g, top, food, people, label, name, score, guests }
    })
    const banquet = world.group()
    const rug = world.group(banquet)
    world.box('#713b63', 0, -.02, 0, 17.5, .08, 29, rug)
    for (const x of [-8.35, 8.35]) world.box('#d79a58', x, .03, 0, .14, .02, 28.5, rug)
    for (const z of [-14.1, 14.1]) world.box('#d79a58', 0, .03, z, 17, .02, .14, rug)
    for (let z = -13; z < 14; z += 1.3) {
      for (const x of [-7.8, 7.8]) world.box('#db886a', x, .04, z, .45, .02, .45, rug).rotation.y = Math.PI / 4
    }
    world.bake(rug)
    const longTable = buildTabletop(world, banquet, 8.8, 26)
    const runner = world.group(banquet)
    world.box('#b94c64', 0, 1.14, 0, 1.5, .03, 26.1, runner)
    for (let z = -12; z < 13; z += 2) world.box('#ffd393', 0, 1.17, z, .4, .02, .4, runner).rotation.y = Math.PI / 4
    world.bake(runner)
    const platters = Array.from({ length: 12 }, (_, i) => {
      const plate = recipe(world, i % dishes.length, banquet)
      plate.position.set(i % 2 ? 1.15 : -1.15, 1.15, -10.5 + Math.floor(i / 2) * 4.2)
      plate.scale.setScalar(.9)
      return plate
    })
    const seats = Array.from({ length: 12 }, (_, i) => {
      const g = world.group(banquet)
      const person = seatedNeighbour(world, i, g)
      person.rotation.y = i % 2 ? -Math.PI / 3 : Math.PI / 3
      const setting = world.group(banquet)
      const empty = world.disk('#fff0ce', 0, 1.24, 0, .82, .1, setting)
      const food = dishes.map((_, dish) => {
        const plate = recipe(world, dish, setting)
        plate.position.set(0, 1.15, 0); plate.scale.setScalar(.86); plate.visible = false
        return plate
      })
      world.disk('#ffe1a3', .75, 1.37, .85, .21, .5, setting)
      world.disk('#984a36', .75, 1.64, .85, .17, .03, setting)
      const treat = recipe(world, 5, setting)
      treat.position.set(-.7, 1.16, -1.1); treat.scale.setScalar(.55)
      const nameAnchor = world.group(g); nameAnchor.position.set(0, .1, 1.1)
      const name = world.label(nameAnchor, '', 'street-place')
      name.hidden = true
      g.visible = false
      return { g, person, setting, empty, name, treat, food }
    })
    const banquetLights = [lanternString(world), lanternString(world)]
    banquet.visible = false

    const walkers = guests.map((guest, index) => {
      const g = world.person(index, index % 4 === 0)
      g.scale.setScalar(1.35)
      const bubbleAnchor = world.group(g); bubbleAnchor.position.set(.8, 2.45, 0)
      const favourite = recipe(world, guest.favourite, bubbleAnchor)
      favourite.scale.setScalar(.8)
      favourite.position.set(0, .2, .3); favourite.rotation.x = .45
      const bubble = world.group(bubbleAnchor)
      world.ball('#fff3d4', 0, .45, -.08, .98, .8, .18, bubble)
      world.ball('#fff3d4', -.48, -.2, -.08, .22, .32, .15, bubble)
      world.bake(bubble)
      const b = world.target(g, `${guest.name} · Sevdiği: ${dishes[guest.favourite].name} · Sofraya davet et`, () => {
        if (!active || active.phase !== 'playing' || controls?.capture) return
        const p = own(active, controls)
        if (!p || elapsed < guest.at || elapsed >= guest.until || p.guests.includes(index)) return
        if (p.guests.length >= capacity(p)) {
          if (p.guests.length >= 8) {
            explain(b, 'Sofrada en fazla sekiz konuk ağırlayabilirsin. Bütün yerler dolu; yemek servis etmeye devam edebilirsin.')
            return
          }
          const nextSet = Math.min(...p.courses) + 1
          const missing = courseNames.filter((_, course) => p.courses[course] < nextSet)
          clearTimeout(coursePulse)
          courseCells.forEach(({ cell }, course) => cell.classList.toggle('needs-course', p.courses[course] < nextSet))
          menu.forEach(({ b }, dish) => b.classList.toggle('needs-course', p.courses[dishes[dish].course] < nextSet))
          coursePulse = setTimeout(() => {
            courseCells.forEach(({ cell }) => cell.classList.remove('needs-course'))
            menu.forEach(({ b }) => b.classList.remove('needs-course'))
          }, 3000)
          explain(b, `${guest.name} için henüz yer yok. ${missing.map(name => name.toLocaleLowerCase('tr-TR')).join(', ')} servis ederek ${nextSet}. takımı tamamla; iki konukluk yer açılsın.`)
          return
        }
        controls?.send({ kind: 'seat', guest: index })
      }, 'guest-target', 1)
      b.dataset.guest = String(index)
      const name = world.label(g, guest.name, 'guest-name', 5)
      b.disabled = true; b.hidden = name.hidden = true; g.visible = false
      return { g, b, name, bubbleAnchor }
    })

    const ambientPeople = Array.from({ length: 5 }, (_, i) => {
      const g = world.person(i + 2, i === 3)
      g.scale.setScalar(.9)
      return g
    })
    let previousSize = ''
    let previousRound = -1
    let reveal = 0

    function layout() {
      const { width, height, phone, compact, safeTop, safeBottom } = world.viewport
      const usableHeight = height - safeBottom
      const mobile = phone && !controls?.capture
      const playerCount = active?.players.length ?? 0
      const large = playerCount > 6
      const size = `${width}:${height}:${mobile}:${compact}:${safeTop}:${safeBottom}:${playerCount}:${active?.phase}`
      if (size === previousSize || !width) return
      previousSize = size
      root.parentElement?.classList.toggle('iftar-phone', mobile)
      const resultRows = large
        ? Math.max(1, Math.floor((height - safeTop - safeBottom - 234 - 228 + 4) / 50))
        : Math.max(1, playerCount)
      root.parentElement?.style.setProperty('--iftar-result-rows', String(resultRows))
      halfHeight = world.camera.top
      place(neighbourhood.ground, 0, .315)
      const competition = active?.phase === 'playing' && active.round > 0
      place(neighbourhood.buildings, 0, competition ? .32 : .405)
      neighbourhood.buildings.scale.y = halfHeight / 21.64
      place(neighbourhood.sun, 6, .29, 1)
      place(neighbourhood.lights, 0, .34, 2)
      place(counter, 0, .755, -.65)
      place(salt, -9.1, .682, .55)
      place(bread, 8.5, .684, .55)
      place(foreground, 0, .952, .55)
      menu.forEach(({ food }, i) => place(food, -7.2 + i % 4 * 4.8, i < 4 ? .745 : .835, .55))
      place(table.g, 0, .485)
      rivalTables.forEach(({ g }, i) => place(g, -7.3 + i * 7.3, .38))
      place(banquet, 0, .645)
      banquetLights.forEach((row, i) => place(row.g, 0, i ? .35 : .215, 8))
      menu.forEach(({ food }) => food.scale.setScalar(mobile ? 1.15 : 1.48))
      table.g.scale.setScalar(mobile ? .9 : 1)
      salt.visible = bread.visible = foreground.visible = !mobile
      if (mobile) {
        const lift = height / (world.camera.top - world.camera.bottom) * .76822
        world.place(neighbourhood.ground, 50, 32)
        world.place(neighbourhood.buildings, 50, competition ? 32 : 40.5)
        world.place(neighbourhood.sun, 79, 29)
        world.place(neighbourhood.lights, 50, 34)
        world.place(counter, 50, 76)
        world.place(table.g, 50, Math.min(usableHeight * .485, usableHeight - 300) / height * 100)
        rivalTables.forEach(({ g }, i) => world.place(g, 18 + i * 32, Math.max(184, usableHeight * .38 - 18) / height * 100))
        menu.forEach(({ food }, i) => {
          // Leave room inside each target for a permanent, readable dish name.
          const row = i < 4 ? Math.min(usableHeight * .745, usableHeight - 201) : Math.min(usableHeight * .835, usableHeight - 140)
          world.place(food, 14 + i % 4 * 24, (row - 10 + .3 * lift) / height * 100)
        })
        world.place(banquet, 50, 64.5)
      }
    }

    update = state => {
      const standing = competition(state)
      active = state; elapsed = state.phase === 'waiting' ? 0 : Math.max(0, state.now - state.starts)
      results = state.phase === 'results'
      const resultsAt = results ? state.resultsAt : undefined
      root.parentElement?.classList.toggle('iftar-results-intro', resultsAt !== undefined && state.now - resultsAt < 4200)
      welcome.hidden = !results
      const p = own(state, controls)
      const playing = state.phase === 'playing'
      const neighbours = p ? [standing.ahead, standing.behind, standing.field[0],
        ...[...standing.field].sort((a, b) => Math.abs(standing.field.indexOf(a) - standing.rank + 1)
          - Math.abs(standing.field.indexOf(b) - standing.rank + 1))]
        .filter((rival, i, all): rival is Visitor => !!rival && rival.name !== p.name && all.indexOf(rival) === i).slice(0, 3) : []
      rivalTables.forEach((table, i) => {
        const rival = neighbours[i]
        table.g.visible = !!rival && playing && state.round > 0
        table.label.hidden = !table.g.visible
        if (!rival) return
        const served = [0, 1, 2, 3].map(course => rival.dishes.findLast(dish => dishes[dish].course === course) ?? -1)
        table.food.forEach((food, dish) => { food.visible = served.includes(dish) })
        table.people.forEach((person, j) => { person.visible = j < rival.guests.length })
        table.top.scale.x = .8 + Math.min(4, Math.min(...rival.courses)) * .12
        setText(table.name, rival.name)
        setText(table.score, `${rival.score} puan`)
        setText(table.guests, String(rival.guests.length))
        table.label.dataset.player = rival.name
        table.label.dataset.score = String(rival.score)
        table.label.dataset.guests = String(table.people.filter(person => person.visible).length)
        table.label.dataset.dishes = JSON.stringify(served.filter(dish => dish >= 0 && table.food[dish].visible))
        table.label.setAttribute('aria-label', `${rival.name}: ${rival.score} puan, ${rival.dishes.length} yemek, ${Math.min(...rival.courses)} takım, ${rival.guests.length} konuk.`)
      })
      const third = !!p?.boosts.includes('stove')
      if (state.round !== previousRound) {
        previousRound = state.round; reveal = 0; selected = undefined
      }
      if (!results) reveal = 0
      if (p && selected !== undefined && (p.stoves[selected] || elapsed >= (selected === 2 ? 75_000 : 150_000) || selected === 2 && !third)) {
        selected = undefined
      }
      setStrip.hidden = !p || !playing || !!controls?.capture
      if (p) {
        setText(score, `${p.score} puan · ${Math.min(...p.courses)} takım · ${p.guests.length}/${capacity(p)} konuk`)
        const targetSet = Math.min(4, Math.floor(p.guests.length / 2) + 1)
        setText(setHeading, `${targetSet}. takım · Dört çeşit = iki konukluk yer`)
        courseCells.forEach(({ cell, count }, course) => {
          const filled = p.courses[course] >= targetSet
          cell.classList.toggle('is-filled', filled)
          cell.dataset.served = String(p.courses[course])
          cell.setAttribute('aria-label', `${courseNames[course]}: ${p.courses[course]} servis, bu takım için ${targetSet} gerekli.${filled ? ' Tamam.' : ' Eksik.'}`)
          setText(count, `${p.courses[course]}/${targetSet}`)
        })
        const ready = p.stoves.some(pot => pot && elapsed >= pot.ready)
        const availableGuest = guests.findIndex((guest, i) => elapsed >= guest.at && elapsed < guest.until && !p.guests.includes(i))
        setText(cue, ready ? 'Yemek hazır · Tencereye dokun, sofraya koy'
          : elapsed >= 150_000 ? 'Ocaklar kapandı · Son komşularını davet et'
            : p.guests.length < capacity(p) && availableGuest >= 0 ? 'Sofrada yer var · Komşuna dokun'
              : p.stoves.every((pot, i) => !!pot || i === 2 && (!third || elapsed >= 75_000)) ? 'Tencereler kaynıyor, sofra hazırlanıyor'
                : 'Bir yemeğe dokun; boş ocakta pişsin')
      }
      kitchen.visible = !results
      table.g.visible = !results
      banquet.visible = results
      neighbourhood.lights.visible = !results
      banquetLights.forEach(row => { row.g.visible = results })
      const dusk = playing ? clamp(elapsed / 150_000) : results ? 1 : .15
      root.style.setProperty('--iftar-dusk', String(dusk * .38))
      menu.forEach(({ b }, i) => {
        const stove = p ? chooseStove(p, i) : -1
        b.hidden = !!controls?.capture || results || !p
        b.disabled = !playing || !p || stove < 0
        b.classList.toggle('cannot-cook', b.disabled)
        b.setAttribute('aria-description', stove < 0 ? 'Bu yemek için uygun boş ocak yok.'
          : `${stove + 1}. ocakta pişir. Hazır olunca tencereye dokunarak servis et.`)
      })
      cookers.forEach((stove, i) => {
        const pot = p?.stoves[i]
        const ready = !!pot && elapsed >= pot.ready
        const cold = !!pot && elapsed >= pot.ready + 10_000
        const closed = elapsed >= (i === 2 ? 75_000 : 150_000)
        stove.g.visible = i < 2 || third
        stove.b.hidden = !!controls?.capture || results || !stove.g.visible || !p
        stove.readout.hidden = results || !stove.g.visible || !p
        stove.b.disabled = !playing || !p || (!pot && closed)
        stove.b.setAttribute('aria-pressed', String(!pot && selected === i))
        stove.b.setAttribute('aria-label', `${i + 1}. ocak`)
        stove.b.setAttribute('aria-description', pot
          ? `${dishes[pot.dish].name}. ${cold ? 'Soğudu, yarım puan. Servis etmek için dokun.' : ready ? 'Hazır. Servis etmek için dokun.' : `${seconds(pot.ready - elapsed)} sonra hazır.`}`
          : closed ? 'Kapalı.' : selected === i ? 'Seçili boş ocak. Pişirmek için bir yemeğe dokun.' : 'Boş. Yemeğe dokununca uygun bir ocak kendiliğinden seçilir. İstersen bu ocağa dokunarak seçebilirsin.')
        stove.b.dataset.state = cold ? 'cold' : ready ? 'ready' : pot ? 'cooking' : closed ? 'closed' : 'empty'
        stove.readout.dataset.state = stove.b.dataset.state
        stove.b.classList.toggle('selected', selected === i && !pot && !closed)
        stove.readout.classList.toggle('selected', selected === i && !pot && !closed)
        setText(stove.status, pot ? cold ? 'Soğudu' : ready ? 'Sofraya koy' : seconds(pot.ready - elapsed) : closed ? 'Kapalı' : selected === i ? 'Seçili' : '')
        stove.food.forEach((food, dish) => { food.visible = pot?.dish === dish })
        stove.selection.visible = !pot && selected === i && !closed && !!p
        stove.lid.visible = !pot
        stove.fire.visible = !!pot && !ready
        stove.steam.visible = !!pot && !cold
        const progress = pot ? ready ? 1 - clamp((elapsed - pot.ready) / 10_000)
          : clamp(1 - (pot.ready - elapsed) / (dishes[pot.dish].seconds * 1000)) : 0
        stove.progress.style.strokeDashoffset = String(276.46 * (1 - progress))
        stove.status.hidden = !p
        stove.expiry.hidden = i !== 2 || !third || results
        stove.expiry.classList.toggle('has-stove-state', !!stove.status.textContent)
        setText(stove.expiry, elapsed >= 75_000 ? 'Komşu ocağı kapandı' : `Komşu ocağı · ${seconds(75_000 - elapsed)}`)
      })
      const sections = p ? Math.min(4, Math.min(...p.courses) + 1) : 1
      table.sections.forEach((section, i) => {
        section.visible = i < sections
        section.position.x = (i - (sections - 1) / 2) * 4.2
      })
      table.food.forEach((food, i) => {
        const dish = p?.dishes[i]
        const columns = sections * 2
        food.g.position.x = (i % columns - (columns - 1) / 2) * 2.08
        food.g.position.z = i < columns ? -.55 : .65
        food.g.visible = dish !== undefined && i < sections * 4
        food.variants.forEach((variant, j) => { variant.visible = dish === j })
      })
      table.people.forEach((person, i) => {
        const guestIndex = p?.guests[i]
        person.forEach((g, j) => {
          g.position.x = (i - ((p?.guests.length ?? 1) - 1) / 2) * 1.9
          g.visible = guestIndex !== undefined && guestIndex === j
        })
      })
      table.treat.visible = state.players.some(player => player.boosts.includes('treat'))
      table.treat.position.x = sections * 2.1 - .7
      table.treatNote.hidden = !table.treat.visible || results
      walkers.forEach(({ g, b, name }, i) => {
        const guest = guests[i]
        const available = !!p && playing && elapsed >= guest.at && elapsed < guest.until && !p.guests.includes(i)
        g.visible = available
        b.hidden = !available || !!controls?.capture
        b.disabled = !available || !p || !!controls?.capture
        name.hidden = !available
        b.setAttribute('aria-description', p && p.guests.length >= capacity(p)
          ? 'Henüz boş yer yok. Eksik çeşitleri öğrenmek için dokun.'
          : `${seconds(guest.until - elapsed)} sonra sokaktan ayrılır.`)
        b.classList.toggle('can-seat', available && !!p && p.guests.length < capacity(p))
      })
      seats.forEach(({ g, setting, empty, name, treat, food }, i) => {
        const player = state.players[i]
        g.visible = setting.visible = results && !!player
        name.hidden = !g.visible
        name.classList.toggle('street-name', g.visible)
        if (player) {
          setText(name, player.name)
          name.title = `${player.name} · ${player.score} puan`
          treat.visible = player.boosts.includes('treat')
        }
        empty.visible = !player?.dishes.length
        food.forEach((plate, dish) => { plate.visible = player?.dishes[0] === dish })
      })
    }

    world.frame((time, dt) => {
      layout()
      const p = active && own(active, controls)
      if (results) reveal = world.reducedMotion ? 1 : Math.min(1, reveal + dt / 2.4)
      const dusk = active?.phase === 'playing' ? clamp(elapsed / 150_000) : results ? 1 : .15
      neighbourhood.lanterns.forEach((lantern, i) => {
        const lit = results ? reveal >= i / neighbourhood.lanterns.length : dusk > .45
        lantern.glow.visible = lit
      })
      banquetLights.forEach((row, index) => row.glows.forEach((glow, i) => {
        glow.visible = results && reveal >= (index * row.glows.length + i) / (row.glows.length * 2)
      }))
      longTable.scale.z = runner.scale.z = .35 + reveal * .65
      platters.forEach(plate => { plate.scale.setScalar(.9 * (.4 + reveal * .6)) })
      cookers.forEach((stove, i) => {
        if (world.viewport.phone && !controls?.capture) {
          const { height, safeBottom } = world.viewport
          const usableHeight = height - safeBottom
          const lift = height / (world.camera.top - world.camera.bottom) * .76822
          stove.g.position.y = .75
          world.place(stove.g, p?.boosts.includes('stove') ? 20 + i * 30 : 30 + i * 40,
            (Math.min(usableHeight * .60, usableHeight - 264) + 1.2 * lift) / height * 100)
        } else {
          place(stove.g, p?.boosts.includes('stove') ? -6 + i * 6 : -4.7 + i * 9.4, .60, .75)
        }
        if (stove.fire.visible) stove.fire.scale.y = time ? 1 + Math.sin(time * 9 + i) * .1 : 1
        stove.puffs.forEach((puff, j) => {
          const t = time ? (time * .45 + j / 3) % 1 : j / 3
          puff.position.set(Math.sin(j * 2 + time) * .32, 2 + t * 1.4, 0)
          puff.scale.setScalar(.14 + t * .18)
        })
      })
      walkers.forEach(({ g, bubbleAnchor }, i) => {
        if (!g.visible) return
        const guest = guests[i]
        const t = clamp((elapsed - guest.at) / (guest.until - guest.at))
        if (world.viewport.phone && !controls?.capture) {
          const { height, safeBottom } = world.viewport
          const usableHeight = height - safeBottom
          const lift = height / (world.camera.top - world.camera.bottom) * .76822
          const tableRow = Math.min(usableHeight * .485, usableHeight - 300)
          // Guests overlap in time, not in hitboxes: each follows the same
          // broad street crossing, with at least fourteen seconds between them.
          world.place(g, 14 + t * 72, (Math.min(usableHeight * .446, tableRow - 18.5) + lift) / height * 100)
        } else {
          place(g, -6.7 + t * 13.4, .416 + i % 2 * .032)
        }
        g.rotation.z = time ? Math.sin(time * 6 + i) * .025 : 0
        bubbleAnchor.rotation.y = Math.sin(i) * .15
      })
      ambientPeople.forEach((person, i) => {
        person.visible = !results
        place(person, -8 + i * 4 + (time ? Math.sin(time * .12 + i) * .5 : 0), .451 + i % 2 * .012)
        person.rotation.z = time ? Math.sin(time * 4 + i) * .015 : 0
        if (world.viewport.phone && !controls?.capture) world.place(person, 10 + i * 20, 45.5 + i % 2)
      })
      const count = active?.players.length ?? 0
      const rows = Math.ceil(count / 2)
      seats.forEach(({ g, person, setting }, i) => {
        if (!g.visible) return
        const side = i % 2 ? 1 : -1
        const screenRow = rows > 4 ? .46 + Math.floor(i / 2) / (rows - 1) * .34
          : rows > 1 ? .475 + Math.floor(i / 2) / (rows - 1) * .31 : .63
        const z = (screenRow - .645) * 2 * halfHeight / .64018
        person.scale.setScalar(rows > 4 ? 1 : 1.3)
        g.position.set(side * (5.6 + (1 - reveal) * 9), 0, z)
        setting.position.set(side * (3.05 + (1 - reveal) * 7), 0, z)
      })
    })
    if (latest) update(latest)
  }).catch(error => worldError(root, error))
  return state => { latest = state; update?.(state) }
})

function recipe(world: World, index: number, parent: Group) {
  const g = world.group(parent)
  world.disk('#b56d45', 0, .1, 0, .94, .16, g)
  world.disk('#fff1d2', 0, .2, 0, .89, .14, g)
  world.disk('#e5b97c', 0, .28, 0, .76, .035, g)
  if (index < 2) {
    world.disk('#f7e2bb', 0, .36, 0, .72, .24, g)
    world.disk(index ? '#ce6034' : '#e8a43b', 0, .5, 0, .64, .04, g)
    for (let i = 0; i < 7; i++) world.ball('#71813d', Math.sin(i * 2.7) * .36, .54, Math.cos(i * 3) * .32, .045, .013, .025, g)
    const lemon = world.disk('#ffd66a', .63, .49, .24, .21, .08, g)
    lemon.rotation.z = .5
    world.disk('#fff1b1', .64, .54, .24, .15, .035, g).rotation.z = .5
  } else if (index === 2) {
    world.ball('#fff2c7', 0, .42, 0, .62, .32, .55, g)
    for (let i = 0; i < 34; i++) {
      const angle = i * 2.4, radius = .52 * Math.sqrt(i / 34)
      const grain = world.ball(i % 6 ? '#fff5db' : '#c08b46', Math.cos(angle) * radius, .54 + (1 - radius) * .19, Math.sin(angle) * radius, .08, .025, .035, g)
      grain.rotation.y = angle
    }
  } else if (index === 3) {
    for (let i = 0; i < 7; i++) {
      const angle = i * 2.4
      const roll = world.ball(i % 2 ? '#6d8438' : '#879342', Math.cos(angle) * .39, .42 + (i === 6 ? .18 : 0), Math.sin(angle) * .35, .15, .13, .33, g)
      roll.rotation.y = angle
      world.box('#b6b265', Math.cos(angle) * .39, .55, Math.sin(angle) * .35, .055, .025, .3, g).rotation.y = angle
    }
  } else if (index === 4) {
    world.disk('#fff8e4', 0, .42, 0, .65, .24, g)
    for (let i = 0; i < 3; i++) world.disk(i % 2 ? '#fffdf0' : '#eadfc8', 0, .46 + i * .065, 0, .63 - i * .018, .035, g)
    for (let i = 0; i < 7; i++) {
      world.ball('#b52e4e', Math.sin(i * 2.4) * .36, .66, Math.cos(i * 2.4) * .36, .065, .045, .065, g)
      world.ball('#6d933f', Math.sin(i) * .26, .67, Math.cos(i) * .26, .04, .02, .055, g)
    }
  } else if (index === 5) {
    for (let i = 0; i < 4; i++) {
      const x = (i % 2 - .5) * .57, z = (Math.floor(i / 2) - .5) * .52
      world.box('#a56a26', x, .39, z, .49, .19, .43, g)
      for (let j = 0; j < 3; j++) world.box(j % 2 ? '#bb8c35' : '#f3c55f', x, .5 + j * .055, z, .5, .035, .44, g)
      world.ball('#6d8d35', x, .68, z, .13, .035, .09, g)
    }
  } else if (index === 6) {
    world.disk('#9e482d', 0, .39, 0, .68, .28, g)
    world.disk('#d57138', 0, .56, 0, .59, .08, g)
    for (let i = 0; i < 10; i++) {
      const angle = i * 2.4
      world.box(['#8b4e2f', '#df9b44', '#ae452b', '#67833d'][i % 4], Math.sin(angle) * .4, .63, Math.cos(angle) * .4, .2, .15, .18, g)
    }
    for (const x of [-.77, .77]) world.ball('#9e482d', x, .46, 0, .21, .09, .12, g)
  } else {
    for (const x of [-.31, .31]) {
      world.ball('#493244', x, .4, 0, .24, .16, .65, g)
      world.ball('#c28b45', x, .52, 0, .15, .06, .48, g)
      world.ball('#bd593a', x, .58, 0, .12, .04, .4, g)
      const pepper = world.ball('#65934c', x, .65, 0, .045, .035, .43, g)
      pepper.rotation.y = .3
      world.ball('#61833f', x, .42, -.65, .12, .07, .16, g)
    }
  }
  world.bake(g)
  return g
}

function buildStove(world: World, index: number, parent: Group) {
  const g = world.group(parent), body = world.group(g)
  const color = ['#b95638', '#327d7c', '#755777'][index]
  world.box('#e5b778', 0, -.1, 0, 3.8, .45, 3.5, body)
  world.box('#3f3443', 0, .17, 0, 3.5, .22, 3.2, body)
  world.disk('#262b3a', 0, .35, 0, 1.25, .2, body)
  for (const angle of [0, Math.PI / 2]) {
    world.box('#6b6166', 0, .49, 0, 2.7, .14, .15, body).rotation.y = angle
  }
  world.disk(color, 0, 1.05, 0, 1.08, .88, body)
  world.disk('#f8c785', 0, 1.52, 0, 1.13, .12, body)
  world.disk('#573f3a', 0, 1.59, 0, .96, .04, body)
  for (const x of [-1.34, 1.34]) {
    world.box('#d3a56a', x, 1.26, 0, .64, .17, .45, body)
    world.box('#6d4543', x, 1.28, 0, .41, .18, .24, body)
  }
  world.ball('#e6bd80', .95, .19, 1.4, .16, .13, .11, body)
  world.bake(body)
  const selection = world.group(g)
  for (let j = 0; j < 32; j++) world.ball('#ffdd7f', Math.cos(j / 16 * Math.PI) * 1.8, .38, Math.sin(j / 16 * Math.PI) * 1.65, .075, .035, .075, selection)
  world.bake(selection)
  const lid = world.group(g)
  world.ball(color, 0, 1.64, 0, 1.05, .22, 1.05, lid)
  world.disk('#f8cc88', 0, 1.9, 0, .23, .15, lid)
  world.bake(lid)
  const fire = world.group(g)
  for (let j = 0; j < 12; j++) {
    const angle = j / 6 * Math.PI
    world.ball('#ff9b37', Math.cos(angle) * .95, .62, Math.sin(angle) * .95, .14, .26, .14, fire)
    world.ball('#ffe6a4', Math.cos(angle) * .95, .55, Math.sin(angle) * .95, .08, .13, .08, fire)
  }
  world.bake(fire); fire.visible = false
  const steam = world.group(g)
  const puffs = Array.from({ length: 3 }, () => {
    const puff = world.ball('#f5dfca', 0, 2, 0, .2, .4, .2, steam)
    puff.material.transparent = true
    puff.material.opacity = .55
    puff.material.depthWrite = false
    puff.castShadow = false
    return puff
  })
  steam.visible = false
  const food = dishes.map((_, i) => {
    const food = recipe(world, i, g)
    food.position.set(0, 1.3, 0); food.scale.setScalar(.95); food.visible = false
    return food
  })
  const expiry = world.label(g, '', 'stove-expiry', -.8)
  expiry.hidden = true
  return { g, selection, lid, fire, steam, puffs, food, expiry }
}

function buildTabletop(world: World, parent: Group, width: number, depth: number) {
  const g = world.group(parent)
  world.box('#9b573d', 0, .96, 0, width, .2, depth, g)
  world.box('#edce9c', 0, 1.08, 0, width + .05, .07, depth + .05, g)
  world.box('#bd5d54', 0, 1.125, 0, width + .1, .025, .67, g)
  for (const x of [-width * .38, width * .38]) {
    for (const z of [-depth * .32, depth * .32]) world.box('#75463c', x, .48, z, .13, .9, .13, g)
  }
  world.bake(g)
  return g
}

function seatedNeighbour(world: World, index: number, parent: Group) {
  const g = world.group(parent)
  const skin = ['#f6bd92', '#b96f50', '#e3a276', '#81503f'][index % 4]
  const shirt = ['#ed727e', '#41bad0', '#f4c252', '#a881dc', '#5aba97', '#e49260'][index % 6]
  const hair = index % 4 === 0 ? '#ddd4c6' : '#493449'
  world.box('#a56545', 0, .66, -.05, .96, .14, .9, g)
  world.box('#a56545', 0, 1.08, -.49, .96, .85, .13, g)
  for (const x of [-.36, .36]) {
    for (const z of [-.37, .27]) world.box('#684b43', x, .3, z, .1, .6, .1, g)
  }
  for (const side of [-1, 1]) {
    world.ball('#3e4969', side * .19, .74, .24, .16, .15, .4, g)
    world.ball('#3e4969', side * .19, .39, .52, .14, .33, .15, g)
    world.ball('#fff0d3', side * .19, .13, .64, .18, .12, .29, g)
    world.ball(shirt, side * .43, 1.28, .04, .14, .35, .15, g).rotation.x = -.35
    world.ball(skin, side * .44, 1, .23, .13, .14, .14, g)
  }
  world.ball(shirt, 0, 1.24, 0, .4, .49, .3, g)
  world.ball(skin, 0, 2.01, .04, .37, .41, .35, g)
  world.ball(hair, 0, 2.27, -.08, .39, .22, .34, g)
  if (index % 4 === 0) world.ball(hair, .28, 2.35, -.23, .16, .16, .16, g)
  for (const side of [-1, 1]) {
    world.ball('#45303c', side * .13, 2.06, .36, .03, .04, .025, g)
    world.ball('#e99683', side * .24, 1.91, .3, .06, .035, .025, g)
    world.ball(hair, side * .13, 2.15, .33, .06, .016, .025, g).rotation.z = side * -.1
  }
  world.ball(skin, 0, 1.99, .37, .065, .075, .07, g)
  world.ball('#a45f59', 0, 1.85, .35, .08, .035, .02, g)
  world.ball('#fff2d6', 0, 1.87, .37, .065, .016, .015, g)
  world.bake(g)
  return g
}

function lanternString(world: World) {
  const g = world.group()
  const fittings = world.group(g)
  const glows: ReturnType<World['ball']>[] = []
  for (let i = 0; i < 9; i++) {
    const x = -9.6 + i * 2.4, y = -.25 - Math.sin(i / 8 * Math.PI) * .8
    world.box('#72525c', x, y + .5, 0, 2.45, .05, .04, fittings).rotation.z = -.1 * Math.cos(i / 8 * Math.PI)
    world.disk('#a26449', x, y + .24, 0, .035, .5, fittings)
    world.ball(i % 2 ? '#f5b566' : '#d87877', x, y - .2, 0, .43, .58, .36, fittings)
    world.disk('#925146', x, y + .4, 0, .24, .12, fittings)
    world.disk('#925146', x, y - .8, 0, .24, .12, fittings)
    for (const dx of [-.34, .34]) world.box('#a66749', x + dx, y - .2, .28, .035, .95, .04, fittings)
    const core = world.ball('#fff3bd', x, y - .2, .3, .29, .45, .18, g)
    core.material.emissive.set('#ffca70'); core.material.emissiveIntensity = 1.1
    const halo = world.ball('#ffd076', x, y - .2, .25, .75, .9, .18, g)
    halo.material.transparent = true; halo.material.opacity = .16
    halo.material.emissive.set('#ffbb55'); halo.material.emissiveIntensity = .8
    halo.material.depthWrite = false
    for (const glow of [core, halo]) {
      glow.castShadow = glow.receiveShadow = false
      glows.push(glow)
    }
  }
  world.bake(fittings)
  fittings.traverse(node => { node.castShadow = false })
  g.visible = false
  return { g, glows }
}

function buildTable(world: World) {
  const g = world.group()
  const sections = Array.from({ length: 4 }, (_, i) => {
    const part = buildTabletop(world, g, 4.2, 2.6)
    part.position.x = -6.3 + i * 4.2
    part.visible = i === 0
    return part
  })
  const food = Array.from({ length: 16 }, (_, i) => {
    const place = world.group(g)
    place.position.set(-7.3 + i % 8 * 2.08, 1.13, i < 8 ? -.55 : .65)
    const variants = dishes.map((_, dish) => {
      const food = recipe(world, dish, place)
      food.scale.setScalar(.57); food.visible = false
      return food
    })
    place.visible = false
    return { g: place, variants }
  })
  const people = Array.from({ length: 8 }, (_, seat) => guests.map((_, index) => {
    const person = world.person(index, index % 4 === 0, g)
    person.position.set(-7.2 + seat * 2.05, -.15, -2.1)
    person.scale.setScalar(.85); person.visible = false
    return person
  }))
  const treat = recipe(world, 5, g); treat.position.set(6, 1.14, 0); treat.visible = false
  const treatNote = world.label(treat, 'Komşu ikramı · yalnızca süs', 'treat-note', 1)
  treatNote.hidden = true
  return { g, sections, food, people, treat, treatNote }
}

function buildStreet(world: World) {
  const ground = world.group()
  world.box('#6b5c70', 0, -.55, 60, 80, 1, 120, ground)
  for (let z = 1.05; z < 76; z += 2.1) {
    for (let x = -12; x < 12; x += 2.1) {
      world.box((Math.round(z + x) % 3) ? '#9b8a8b' : '#af9a8d', x + (Math.floor(z / 2.1) % 2) * 1.05, -.025, z, 2.04, .06, 2.04, ground)
    }
  }
  for (const x of [-10.3, 10.3]) {
    world.box('#c99583', x, .15, 50, 2, .4, 100, ground)
    world.box('#efc997', x > 0 ? 9.3 : -9.3, .3, 50, .23, .25, 100, ground)
  }
  world.bake(ground)
  ground.traverse(node => { node.castShadow = false })
  for (const x of [-7, 0, 7]) {
    const pool = world.disk('#f9c779', x, .045, 7, 2.3, .015, ground)
    pool.scale.z = 1.65
    pool.material.transparent = true
    pool.material.opacity = .24
    pool.material.emissive.set('#f5b358')
    pool.material.emissiveIntensity = .3
    pool.material.depthWrite = false
    pool.castShadow = pool.receiveShadow = false
  }
  const buildings = world.group()
  for (let i = 0; i < 7; i++) {
    const h = world.group(buildings)
    const x = (i - 3) * 3.65, height = 4.5 + i % 3 * .85
    h.position.set(x, 0, -2 - i % 2 * .5)
    world.box(['#b66a70', '#e7aa72', '#718890', '#cb836a', '#b288a1', '#c5a178', '#868ca0'][i], 0, height / 2, 0, 3.5, height, 3, h)
    world.box('#663b50', 0, height + .16, 0, 3.8, .35, 3.3, h)
    world.box('#edbe85', 0, height - .2, 1.58, 3.55, .18, .17, h)
    world.box('#704759', .48, .85, 1.59, .95, 1.7, .15, h)
    world.box('#dbad7b', .48, 1.73, 1.67, 1.08, .16, .18, h)
    world.ball('#ecc579', .78, .78, 1.72, .045, .045, .04, h)
    for (let floor = 0; floor < 2; floor++) {
      for (const side of [-.9, .9]) {
        const y = 2.3 + floor * 1.7
        world.box('#6c4456', side, y, 1.54, .98, 1.14, .15, h)
        const window = world.box('#ffd892', side, y, 1.64, .73, .9, .07, h)
        window.material.emissive.set('#ef9b3c'); window.material.emissiveIntensity = .55
        world.box('#f5d6a5', side, y, 1.71, .06, .94, .04, h)
        world.box('#f5d6a5', side, y, 1.71, .78, .06, .04, h)
        world.box('#7e725e', side, y - .64, 1.9, 1.1, .23, .45, h)
        for (let j = 0; j < 4; j++) {
          world.ball('#527654', side - .39 + j * .25, y - .42, 1.91, .16, .22, .16, h)
          world.ball(j % 2 ? '#e7a25b' : '#ce6370', side - .36 + j * .25, y - .25, 1.98, .09, .1, .08, h)
        }
      }
    }
    const awning = world.group(h)
    awning.position.set(0, 1.95, 2)
    for (let j = 0; j < 7; j++) {
      world.box(j % 2 ? '#efc99a' : '#a7525c', -1.5 + j * .5, 0, 0, .5, .12, 1.15, awning).rotation.x = .18
      world.ball(j % 2 ? '#efc99a' : '#a7525c', -1.5 + j * .5, -.15, .54, .25, .15, .065, awning)
    }
  }
  for (const side of [-1, 1]) {
    const tree = world.tree(side * 9.2, 4.8, 1.6, buildings)
    world.disk('#925d47', side * 9.2, .2, 4.8, 1.1, .4, buildings)
    tree.rotation.y = side
    world.box('#b17651', side * 8.9, .55, 7.3, 2, .16, .8, buildings)
    world.box('#b17651', side * 8.9, 1.1, 7, 2, .9, .14, buildings)
    for (const dx of [-.7, .7]) world.box('#654f50', side * 8.9 + dx, .25, 7.3, .12, .5, .7, buildings)
  }
  world.bake(buildings)
  const sun = world.group()
  world.ball('#f4b65f', 0, 0, 0, 2.2, 2.2, .65, sun)
  world.ball('#ffd18c', 0, .08, .12, 1.8, 1.8, .65, sun)
  world.bake(sun)
  sun.traverse(node => { node.castShadow = node.receiveShadow = false })
  const lights = world.group()
  const fittings = world.group(lights)
  const lanterns: { glow: ReturnType<World['ball']> }[] = []
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 11; i++) {
      const x = -11 + i * 2.2, y = 3.7 - Math.sin(i / 10 * Math.PI) * 1.2
      world.box('#69535a', x, y + .5, row * 5, 2.24, .045, .045, fittings).rotation.z = -.16 * Math.cos(i / 10 * Math.PI)
      world.disk('#6a4751', x, y + .17, row * 5, .12, .6, fittings)
      world.ball(i % 3 ? '#e9a155' : '#b66571', x, y -.25, row * 5, .29, .38, .27, fittings)
      const glow = world.ball('#ffdf9a', x, y -.25, row * 5 + .2, .2, .29, .18, lights)
      glow.material.emissive.set('#ffc56b'); glow.material.emissiveIntensity = .8
      glow.castShadow = glow.receiveShadow = false
      for (const dx of [-.22, .22]) world.box('#c27b48', x + dx, y -.25, row * 5 + .22, .025, .6, .05, fittings)
      world.disk('#9b5b40', x, y -.69, row * 5, .15, .12, fittings)
      lanterns.push({ glow })
    }
  }
  world.bake(fittings)
  fittings.traverse(node => { node.castShadow = false })
  return { ground, buildings, sun, lights, lanterns }
}
