import { el, gameClient, own, seconds, setText } from '../../src/seasonal-client.ts'
import { createWorld, icon, worldError, type World } from '../../src/seasonal-world.ts'
import type { SeasonalState } from '../../src/seasonal.ts'
import { liveCompetition } from '../../src/seasonal-competition-client.ts'
import { meta, homes, elders, square, walkingTime } from './shared.ts'
import './scene.css'

function explain(target: HTMLElement, message: string) {
  target.dispatchEvent(new CustomEvent('game-feedback', { bubbles: true, detail: { message, target } }))
}

export default gameClient(meta, (root, controls) => {
  const competition = liveCompetition(root, 'bayram', controls)
  let leader = ''
  const layoutRoot = root.closest<HTMLElement>('.bayram-ziyareti') ?? root
  const score = el('div', '', 'world-score')
  const cue = el('div', 'Ziyaret için bir kapıya dokun', 'world-cue')
  root.append(score, cue)
  let latest: SeasonalState | undefined
  let update: ((state: SeasonalState) => void) | undefined
  let useRide = false
  let ride: HTMLButtonElement
  void createWorld(root, 'bayram').then(world => {
    world.soundControl.hidden = !!controls?.capture
    const town = world.group()
    town.name = 'bayram-town'
    town.position.z = 6
    const ground = world.box('#68ab79', 0, -.3, 6, 40, .5, 54, town)
    ground.receiveShadow = true
    for (let row = 0; row < 4; row++) {
      const street = world.box('#edbe8d', 0, .01, -14 + row * 8.5, 28, .04, 2.3, town)
      street.rotation.y = Math.sin(row * 2) * .035
    }
    for (let i = 0; i < 24; i++) {
      const path = world.box('#edbe8d', Math.sin(i / 4) * 1.2, .02, -19 + i * 2, 1.7, .04, 2.1, town)
      path.rotation.y = Math.cos(i / 4) * .15
    }
    world.ball('#ffcf64', 7, 1, -28, 1.7, 1.7, .5, town)
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 3; j++) world.ball('#fff4d8', 5 + i * 3 + j * .6, 2 + j % 2 * .3, -32, .8, .4, .45, town)
    }
    world.ball('#71a982', 0, -2, -24, 28, 4, 1.2, town)
    const points = homes.map(home => ({ x: (home.x - 2.5) * 4.5 + Math.sin(home.id * 2.7) * .5, z: (home.y - 1.5) * 8.5 + Math.sin(home.id * 1.9) * .8 }))
    const houses = homes.map(home => {
      const point = points[home.id]
      const h = world.house(home.id, point.x, point.z, town)
      h.name = `bayram-house-${home.id}`
      h.rotation.y = Math.sin(home.id * 1.8) * .14
      h.scale.x = .88 + home.id % 3 * .08
      h.scale.y = .87 + home.id % 4 * .11
      if (home.id % 3 === 0) {
        world.box('#f5dab2', 0, 2.15, 1.7, 2.1, .15, .95, h)
        for (const x of [-.9, -.45, 0, .45, .9]) world.box('#fdf4d9', x, 2.46, 2.12, .07, .58, .08, h)
        world.box('#fff2d6', 0, 2.75, 2.12, 2, .07, .08, h)
      } else if (home.id % 3 === 1) {
        world.box('#d96568', -.7, 3.5, .2, .65, .8, .9, h)
        world.box('#f4d493', -.7, 3.9, .2, .8, .12, 1, h)
      } else {
        for (let i = 0; i < 6; i++) world.ball('#368665', 1.48, .3 + i * .4, 1.25, .16, .3, .15, h)
      }
      if (home.id % 4 === 2) {
        world.box('#f7ecd1', 0, 1.7, 1.9, 2.3, .04, .04, h)
        for (let i = 0; i < 4; i++) world.box(['#e57c93', '#ffd46d', '#87c9e2', '#fdf2d4'][i], -.8 + i * .5, 1.45, 1.94, .32, .5, .03, h)
      }
      const b = world.target(h, `${elders[home.elder].name}, ${home.id + 1}. ev`, () => {
        const state = latest
        if (!state || state.phase !== 'playing' || controls?.capture) return
        const elapsed = Math.max(0, state.now - state.starts)
        if (elapsed < home.opensAt) {
          explain(b, `Bu ev henüz açılmadı. ${seconds(home.opensAt - elapsed)} sonra gel; şimdilik açık bir kapıya dokun.`)
          return
        }
        controls?.send({ kind: 'visit', home: home.id, ride: useRide })
        useRide = false; ride.setAttribute('aria-pressed', 'false')
      }, 'house', 1)
      b.dataset.home = String(home.id)
      const badge = el('span', '', 'target-badge')
      b.append(badge)
      return { h, b, badge }
    })
    const trees = Array.from({ length: 13 }, (_, i) =>
      world.tree(i % 2 ? -10.4 : 10.4, -23 + i * 4.5, .8 + i % 3 * .15, town))
    const bunting = world.group(town); bunting.name = 'bayram-bunting'
    for (let line = 0; line < 3; line++) {
      for (let i = 0; i < 19; i++) {
        const flag = world.box(['#ef6f83', '#f7d071', '#6dbaca', '#ad8dce'][i % 4], -10 + i * 1.12, 4.9 - Math.sin(i / 18 * Math.PI) * .7, -11 + line * 10, .45, .68, .035, bunting)
        flag.rotation.z = .12 * Math.sin(i)
      }
      world.box('#fff2d6', 0, 4.95, -11 + line * 10, 21, .035, .035, bunting)
    }
    const fountain = world.group(town)
    fountain.position.set(-9, 0, 20)
    world.disk('#d3b69e', 0, .2, 0, 2.2, .4, fountain)
    world.disk('#65bbcf', 0, .45, 0, 1.9, .15, fountain)
    world.disk('#f5dfb8', 0, .9, 0, .35, 1.2, fountain)
    world.ball('#9ce6ed', 0, 1.75, 0, .48, .7, .48, fountain)
    const podium = world.group()
    podium.position.z = 24
    for (const [i, x] of [-3, 0, 3].entries()) {
      world.box(['#c782ab', '#e7ac48', '#7bafa7'][i], x, [ .4, .8, .2 ][i], 0, 2.5, [ .8, 1.6, .4 ][i], 2.3, podium)
    }
    world.bake(podium)
    const stall = world.group(); stall.position.set(6, 0, 30)
    world.box('#d58372', 0, 1.2, 0, 4.5, 2.4, 2.5, stall)
    for (const x of [-2, 2]) world.disk('#6d5268', x, 2.4, 0, .09, 2.5, stall)
    world.box('#f9c95f', 0, 3.6, 0, 5, .3, 3, stall)
    for (let i = 0; i < 8; i++) world.ball(['#e96686', '#65c5d0', '#ffe49b'][i % 3], -1.7 + i % 4 * 1.1, 2.6, -.4 + Math.floor(i / 4) * .8, .4, .3, .3, stall)
    world.bake(stall)
    const car = world.group(); car.position.set(6.7, 0, 23)
    world.box('#f5bf54', 0, .8, 0, 2.8, .8, 4, car)
    world.box('#f6d378', 0, 1.5, -.2, 2.4, .8, 2, car)
    world.box('#80d1d9', 0, 1.7, .84, 1.9, .45, .05, car)
    for (const x of [-1.4, 1.4]) for (const z of [-1.2, 1.2]) world.ball('#414052', x, .5, z, .24, .45, .45, car)
    for (const x of [-.9, .9]) world.box('#fff3b7', x, .9, 2.03, .5, .25, .04, car)
    world.bake(car)
    ride = world.target(car, 'Komşunun arabası', () => {
      useRide = !useRide; ride.setAttribute('aria-pressed', String(useRide))
    }, 'ride-control', 1)
    ride.setAttribute('aria-pressed', 'false'); ride.hidden = true
    for (let i = 0; i < 30; i++) {
      const x = Math.sin(i * 3.2) * 9, z = 20 + i % 5 * 1.8
      world.ball('#ffc947', x, .15, z, .13, .18, .13, town)
      world.ball('#f0a0b7', x + .2, .15, z + .18, .11, .13, .11, town)
    }
    for (let i = 0; i < 3; i++) {
      const x = 7 + i * .6, z = 24
      world.disk('#eee1ba', x, 3.8, z, .018, 3.7, town)
      world.ball(['#e45491', '#48c5e0', '#ffd461'][i], x, 5.7 + i * .3, z, .48, .65, .43, town)
    }
    for (let i = 0; i < 3; i++) {
      const cat = world.group(town); cat.position.set(-8 + i * 7, .15, 20 - i * 8)
      world.ball('#fff1d2', 0, .23, 0, .45, .24, .2, cat)
      world.ball('#deac7c', .35, .43, 0, .22, .23, .2, cat)
      const tail = world.ball('#deac7c', -.43, .46, 0, .1, .4, .1, cat); tail.rotation.z = -.5
    }
    // Keep houses movable without separating their illustrated doors from their targets.
    houses.forEach(({ h }) => { h.removeFromParent(); world.bake(h) })
    bunting.removeFromParent(); world.bake(bunting); world.wind(bunting)
    trees.slice(-3).forEach(tree => { tree.removeFromParent(); world.bake(tree); world.wind(tree) })
    world.bake(town)
    town.add(bunting, ...trees.slice(-3))
    houses.forEach(({ h }) => town.add(h))
    const walkers = Array.from({ length: 12 }, (_, i) => {
      const person = world.person(i)
      person.scale.setScalar(1.35)
      const halo = world.disk('#ffe787', 0, .06, 0, .78, .06, person); halo.visible = false
      const crown = world.crown(person); crown.visible = false
      const anchor = world.group(person); anchor.position.y = 3.25 / 1.35
      const label = world.label(anchor, '', 'player-name')
      person.visible = i < 5
      return { person, label, halo, crown, anchor }
    })
    const labelPoint = world.camera.position.clone()
    const carriedBag = world.group(walkers[0].person); carriedBag.name = 'character-carried-bag'
    carriedBag.position.set(.6, .4, .1); carriedBag.scale.setScalar(.23)
    world.ball('#bd7255', 0, 0, 0, 1.2, 1.5, 1, carriedBag)
    world.disk('#f0d399', 0, 1.5, 0, .7, .3, carriedBag); world.bake(carriedBag)
    const doorway = buildDoorway(world, root, action => controls?.send(action))
    const sweetStart = world.camera.position.clone(), sweetEnd = sweetStart.clone()
    let reward = 0
    let rewardCount = 0, previousSweets = 0, winnerAt = 0
    let previousPhase: SeasonalState['phase'] = 'waiting'
    let previousVisits = 0
    let first = true
    let doorOpen = false
    let doorwayBlend = 0, focusX = 0, focusZ = 0
    let doorTarget = -1
    let elapsed = 0
    let presentedAt = performance.now()
    let activeState: SeasonalState | undefined
    let layoutWidth = 0, layoutHeight = 0, layoutSafeTop = -1, layoutSafeBottom = -1, phoneLayout = false
    let layoutAtDoor = false
    let layoutResults = false
    let houseTop = 0, houseBottom = 0, houseColumns = 4
    const houseX = (id: number) => houseColumns === 5 ? 10 + id % 5 * 20 : 14 + id % 4 * 24
    const houseScales = houses.map(({ h }) => h.scale.clone())
    const elderPose = doorway.elder.position.clone()
    const trayPose = doorway.tray.position.clone()
    const teaPose = doorway.teaGlass.position.clone()
    const bagPose = doorway.bag.position.clone()
    const carPose = car.position.clone()
    const squareAnchor = world.group()
    const cameraAnchor = world.group()
    const tripStart = world.camera.position.clone(), tripEnd = tripStart.clone()
    world.frame((time, dt) => {
      const state = activeState
      const travelElapsed = elapsed + (state?.phase === 'playing' ? performance.now() - presentedAt : 0)
      const me = state && own(state, controls)
      const { width, height, phone, safeTop, safeBottom } = world.viewport
      const phoneNow = phone && !controls?.capture
      const travelling = !!me && state?.phase === 'playing' && me.home >= 0 && elapsed < me.walkingUntil
      const from = me?.visits.length ? homes[me.visits.at(-1)!] : square
      const travel = travelling && me ? Math.max(0, Math.min(1, 1 - (me.walkingUntil - travelElapsed) / walkingTime(from, homes[me.home]))) : 0
      const owner = walkers.find((_, i) => state?.players[i]?.name === me?.name)
      const approachingDoor = travelling && !!me && me.walkingUntil - travelElapsed < 650
      const winnerPush = state?.phase === 'results' ? Math.sin(Math.min(1, Math.max(0, time - winnerAt) / 1.8) * Math.PI) * .12 : 0
      const wantedZoom = world.reducedMotion ? 1 : doorOpen || approachingDoor ? 1.07
        : travelling ? 1 + Math.sin(travel * Math.PI) * .6 : 1 + winnerPush
      if (!world.interacting) {
        const follow = world.reducedMotion || doorOpen || approachingDoor ? 0 : travelling ? Math.sin(travel * Math.PI) * .55 : 0
        focusX += ((owner?.person.position.x ?? 0) * follow - focusX) * (1 - Math.exp(-dt * 6))
        focusZ += ((owner?.person.position.z ?? 0) * follow - focusZ) * (1 - Math.exp(-dt * 6))
        if (doorOpen) focusX = focusZ = 0
        world.camera.zoom = doorOpen || world.reducedMotion ? wantedZoom
          : world.camera.zoom + (wantedZoom - world.camera.zoom) * (1 - Math.exp(-dt * 6))
        world.camera.position.set(focusX, 25 - (world.camera.zoom - 1) * 14, 30 + focusZ - (world.camera.zoom - 1) * 20)
        world.camera.lookAt(focusX, 0, focusZ); world.camera.updateProjectionMatrix()
        if (phoneNow && travelling && me && !approachingDoor) {
          houses[me.home].h.getWorldPosition(labelPoint).project(world.camera)
          const x = (labelPoint.x + 1) * width / 2, y = (1 - labelPoint.y) * height / 2
          const clearX = Math.max(32, Math.min(width - 32, x))
          const clearY = Math.max(200 + safeTop, Math.min(height - safeBottom - 92, y))
          if (clearX !== x || clearY !== y) {
            world.place(cameraAnchor, clearX / width * 100, clearY / height * 100)
            houses[me.home].h.getWorldPosition(labelPoint)
            const dx = labelPoint.x - cameraAnchor.position.x, dz = labelPoint.z - cameraAnchor.position.z
            world.camera.position.x += dx; world.camera.position.z += dz
            world.camera.lookAt(focusX + dx, 0, focusZ + dz); world.camera.updateMatrixWorld()
          }
        }
      }
      // Lay out the doorway in its settled frame, not the transient entrance transform.
      doorway.group.scale.setScalar(1); doorway.group.position.set(0, 0, 0)
      if (width !== layoutWidth || height !== layoutHeight || safeTop !== layoutSafeTop || safeBottom !== layoutSafeBottom || phoneNow !== phoneLayout || layoutAtDoor !== doorOpen || layoutResults !== (state?.phase === 'results')) {
        layoutWidth = width; layoutHeight = height; phoneLayout = phoneNow
        layoutAtDoor = doorOpen
        layoutResults = state?.phase === 'results'
        layoutSafeTop = safeTop; layoutSafeBottom = safeBottom
        layoutRoot.classList.toggle('bayram-phone', phoneLayout)
        layoutRoot.classList.toggle('bayram-compact', phoneLayout && world.viewport.compact)
        houseColumns = height - safeTop - safeBottom < 540 ? 5 : 4
        houseTop = Math.max(260 + safeTop, height * .28)
        const layoutZoom = !travelling && !doorOpen ? world.camera.zoom : 1
        houseBottom = Math.max(height - 146 - safeBottom, houseTop + 147 * layoutZoom)
        houses.forEach(({ h }, i) => {
          h.position.set(points[i].x, 0, points[i].z)
          h.scale.copy(houseScales[i])
          if (phoneLayout && world.viewport.compact) h.scale.multiplyScalar(.84)
          if (phoneLayout) world.place(h, houseX(i), (houseTop + Math.floor(i / houseColumns) * (houseBottom - houseTop) / 3) / height * 100)
        })
        doorway.elder.position.copy(elderPose)
        doorway.tray.position.copy(trayPose)
        doorway.teaGlass.position.copy(teaPose)
        doorway.bag.position.copy(bagPose)
        car.position.copy(carPose)
        if (phoneLayout) {
          world.place(squareAnchor, 45, (height - 100 - safeBottom) / height * 100)
          world.place(car, 82, (height - 88 - safeBottom) / height * 100)
          world.place(doorway.elder, 42, 64)
          world.place(doorway.tray, 72, (height - 152 - safeBottom) / height * 100)
          world.place(doorway.teaGlass, 78, (height - 152 - safeBottom) / height * 100)
          world.place(doorway.bag, 80, (height - 105 - safeBottom) / height * 100)
        }
      }
      doorwayBlend = world.reducedMotion ? Number(doorOpen) : doorOpen ? 1 : approachingDoor && me
        ? Math.max(doorwayBlend, 1 - Math.max(0, me.walkingUntil - travelElapsed) / 650) : Math.max(0, doorwayBlend - dt * 2)
      doorway.group.scale.setScalar(Math.max(.001, doorwayBlend))
      doorway.group.position.set(0, (1 - doorwayBlend) * -20, 0)
      doorway.group.visible = doorwayBlend > 0
      town.visible = doorwayBlend < 1
      podium.visible = state?.phase === 'results'
      const phoneResults = phoneLayout && state?.phase === 'results'
      podium.scale.setScalar(phoneResults ? 1.6 : 1)
      if (phoneResults) {
        const results = root.parentElement?.querySelector('.seasonal-results')
        const top = results?.querySelector('.results-own')?.getBoundingClientRect().bottom ?? 150
        const bottom = results?.querySelector('.results-view-actions')?.getBoundingClientRect().top ?? height - 180
        world.place(podium, 50, Math.min(bottom - 20, (top + bottom) / 2 + 56) / height * 100)
      } else podium.position.set(0, 0, 24)
      houses.forEach(({ h }) => { h.visible = true })
      if (phoneResults) houses.forEach(({ h }, i) => {
        h.scale.copy(houseScales[i]).multiplyScalar(.68)
        world.place(h, 14 + i % 4 * 24, 28 + Math.floor(i / 4) * 10)
      })
      stall.visible = !doorOpen
      stall.position.x = state?.phase === 'results' ? 10 : 6
      car.visible = !doorOpen && !ride.hidden
      if (owner && carriedBag.parent !== owner.person) owner.person.add(carriedBag)
      carriedBag.visible = !doorOpen && state?.phase === 'playing' && !!me
      for (let i = 0; i < walkers.length; i++) {
        const { person, label, halo, crown, anchor } = walkers[i]
        const player = state?.players[i]
        halo.visible = player?.name === controls?.self()
        crown.visible = !!player && (player.name === leader && state?.phase === 'playing' || phoneResults && i === 0)
        anchor.position.y = (crown.visible ? 4.5 : 3.25) / 1.35
        label.dataset.leader = String(crown.visible)
        label.dataset.player = player?.name ?? ''
        label.setAttribute('aria-label', `${player?.name ?? ''}${crown.visible ? ' · Canlı sıralamanın lideri' : ''}`)
        person.visible = !doorOpen && (!!player || state?.phase === 'results' && i >= 3 || !state?.players.length && i < 5)
        person.scale.setScalar(phoneResults ? i < 3 ? 2.2 : 1.35 : 1.35)
        person.userData.foreground = halo.visible && state?.phase === 'playing'
        if (phoneResults && i < 3) label.dataset.podiumRank = String(i + 1)
        else delete label.dataset.podiumRank
        label.hidden = !person.visible || !player || !!(player.bot && state?.phase === 'playing'
          && player.home >= 0 && state.players.some((other, j) => j < i && other.home === player.home && other.walkingUntil <= elapsed))
        if (!person.visible) continue
        let x = (i % 3 - 1) * 5.2, z = 23 + Math.floor(i / 3) * 3
        let lift = 0
        if (state?.phase === 'results' && i < 3) {
          x = [0, -3, 3][i]; z = 24; lift = [1.6, .8, .4][i]
        } else if (state?.phase === 'results') {
          const columns = state.players.length > 6 ? 5 : 3
          x = ((i - 3) % columns - (columns - 1) / 2) * 3; z = (columns === 3 ? 27 : 26) + Math.floor((i - 3) / columns) * 2
        }
        let walking = false
        if (state?.phase === 'playing' && player) {
          const from = player.visits.length ? homes[player.visits.at(-1)!] : square
          const target = player.home >= 0 ? homes[player.home] : from
          const duration = Math.max(3000, walkingTime(from, target) - (player.trunk.includes(player.home) ? 9000 : 0))
          const t = player.home < 0 ? 1 : Math.max(0, Math.min(1, 1 - (player.walkingUntil - travelElapsed) / duration))
          const startX = from === square ? 0 : points[from.y * 4 + from.x - 1].x
          const startZ = from === square ? 23 : points[from.y * 4 + from.x - 1].z + 9
          const endX = target === square ? 0 : points[target.y * 4 + target.x - 1].x
          const endZ = target === square ? 23 : points[target.y * 4 + target.x - 1].z + 9
          x = startX + (endX - startX) * t; z = startZ + (endZ - startZ) * t
          if (player.bot) { x += (i % 3 - 1) * .7; z += Math.floor(i / 3) * .6 }
          walking = player.home >= 0 && t < 1
        }
        person.position.set(x, lift, z)
        if (phoneResults && i < 3) {
          podium.localToWorld(labelPoint.set([0, -3, 3][i], [1.6, .8, .4][i], 0))
          person.position.y = labelPoint.y
          labelPoint.project(world.camera)
          world.place(person, (labelPoint.x + 1) * 50, (1 - labelPoint.y) * 50)
        } else if (phoneResults) {
          const places = [[12, 73], [25, 69], [42, 76], [56, 71], [79, 73], [90, 77], [15, 84], [41, 83], [69, 85]]
          const [x, y] = places[i - 3]
          world.place(person, x, y)
          label.hidden = true
        }
        if (phoneLayout && state?.phase !== 'results') {
          let screenX = 22 + i % 4 * 15, screenY = height - 100 - Math.floor(i / 4) * 10
          if (state?.phase === 'playing' && player) {
            const from = player.visits.length ? homes[player.visits.at(-1)!] : square
            const target = player.home >= 0 ? homes[player.home] : from
            const duration = Math.max(3000, walkingTime(from, target) - (player.trunk.includes(player.home) ? 9000 : 0))
            const t = player.home < 0 ? 1 : Math.max(0, Math.min(1, 1 - (player.walkingUntil - travelElapsed) / duration))
            const at = (point: typeof square, destination: typeof tripStart) => {
              if (point === square) return destination.copy(squareAnchor.position)
              const house = houses[point.y * 4 + point.x - 1].h
              house.getWorldPosition(destination)
              destination.z += 1.8 * house.scale.z
              return destination
            }
            at(from, tripStart); at(target, tripEnd)
            person.position.lerpVectors(tripStart, tripEnd, t)
            if (player.bot) { person.position.x += (i % 3 - 1) * .4; person.position.z += Math.floor(i / 3) * .25 }
          } else {
            world.place(person, screenX, screenY / height * 100)
          }
        }
        world.animateCharacter(person, walking ? player?.trunk.includes(player.home) ? 'run' : 'walk'
          : state?.phase === 'results' ? i === 0 || i >= 3 ? 'wave' : 'clap' : state?.phase === 'waiting' ? 'wave' : 'idle', time + i * .55, dt, halo.visible || crown.visible)
        if (state?.phase === 'results' && (i === 0 || i >= 3) && !world.reducedMotion)
          person.position.y += Math.max(0, Math.sin((time - winnerAt) * 5 + i * 1.3)) * .24
        if (player) { setText(label, phoneResults ? `${i + 1}. ${player.name}` : player.name !== 'Sen' && player.name === controls?.self() ? `${player.name} · Sen` : player.name); label.classList.toggle('self-marker', player.name === controls?.self()) }
      }
      if (phoneLayout && state?.phase === 'playing' && !doorOpen) {
        // Measure after the shared renderer has projected and separated the name labels.
        queueMicrotask(() => {
          const area = root.getBoundingClientRect()
          // Hidden watcher controls still have projected positions; their house numbers need the same clearance.
          const badges = houses.map(({ b, badge }) => !b.hidden ? badge.getBoundingClientRect()
            : new DOMRect(area.left + parseFloat(b.style.left) / 100 * width + Math.max(44, width * .16) / 2 - 24,
              area.top + parseFloat(b.style.top) / 100 * height - 22, 24, 24))
          const overlaps = (a: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>, b: DOMRect) =>
            a.left < b.right + 4 && a.right > b.left - 4 && a.top < b.bottom + 4 && a.bottom > b.top - 4
          walkers.forEach(({ label, anchor }, i) => {
            const rect = label.getBoundingClientRect()
            if (!label.hidden && label.classList.contains('self-marker') && badges.some(badge => overlaps(rect, badge))) {
              const area = root.getBoundingClientRect()
              const blocked = [...badges, ...Array.from(layoutRoot.querySelectorAll<HTMLElement>(
                '.coach-panel, .object-feedback, .world-score, .competition-sign, .seasonal-hero, .world-cue, .scene-dock, .scene-help'))
                .filter(node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden'
                  && getComputedStyle(node).opacity !== '0').map(node => node.getBoundingClientRect())]
              const offsets = badges.flatMap(badge => [
                { x: badge.left - rect.right - 5, y: 0 }, { x: badge.right - rect.left + 5, y: 0 },
                { x: 0, y: badge.top - rect.bottom - 5 }, { x: 0, y: badge.bottom - rect.top + 5 },
              ]).sort((a, b) => Math.abs(a.x) + Math.abs(a.y) - Math.abs(b.x) - Math.abs(b.y))
              const offset = offsets.find(({ x, y }) => {
                const next = { left: rect.left + x, right: rect.right + x, top: rect.top + y, bottom: rect.bottom + y }
                return next.left >= area.left + 4 && next.right <= area.right - 4
                  && next.top >= area.top + safeTop + 4 && next.bottom <= area.bottom - safeBottom - 56
                  && !blocked.some(obstacle => overlaps(next, obstacle))
              })
              if (offset) {
                label.style.left = `${parseFloat(label.style.left) + offset.x / width * 100}%`
                label.style.top = `${parseFloat(label.style.top) + offset.y / height * 100}%`
              }
            }
            anchor.getWorldPosition(labelPoint); labelPoint.project(world.camera)
            const naturalY = area.top + (1 - labelPoint.y) * height / 2
            const crowded = Math.abs(rect.top + rect.height / 2 - naturalY) > 26
            const obscures = !!state.players[i]?.bot && !label.hidden && (crowded || badges.some(badge => overlaps(rect, badge)))
            label.classList.toggle('house-obscured', obscures)
          })
          const selfLabel = walkers.find(({ label }) => label.classList.contains('self-marker'))?.label
          if (selfLabel && !selfLabel.hidden) {
            const selfRect = selfLabel.getBoundingClientRect()
            walkers.forEach(({ label }, i) => {
              if (state.players[i]?.bot && overlaps(label.getBoundingClientRect(), selfRect)) label.classList.add('house-obscured')
            })
          }
        })
      }
      if (doorOpen) {
        world.animateCharacter(doorway.elder, 'idle', time, dt, true)
        doorway.elder.rotation.z = 0
        doorway.hand.getWorldPosition(labelPoint)
        doorway.group.worldToLocal(labelPoint)
        doorway.playerHand.position.copy(labelPoint)
        doorway.playerHand.position.x += .5 - doorway.finger * 1.6
        doorway.playerHand.position.y += -.6 + doorway.finger * 3.4
        doorway.playerHand.position.z += .75
        doorway.playerHand.rotation.z = -.25 + doorway.finger * .7
        doorway.playerHand.visible = doorway.gesturing
      }
      doorway.sweets.forEach((sweet, i) => {
        sweet.visible = reward > time && i < rewardCount && !world.reducedMotion
        const t = Math.max(0, Math.min(1, 1 - (reward - time) / 1.4 - i * .025))
        carriedBag.getWorldPosition(sweetEnd)
        sweet.position.lerpVectors(sweetStart, sweetEnd, t)
        sweet.position.y += Math.sin(t * Math.PI) * 4
        sweet.position.x += Math.sin(i * 2) * Math.sin(t * Math.PI) * .35
        sweet.rotation.z = time * (i % 2 ? 2 : -2)
      })
      if (doorOpen && me && doorTarget >= 0) {
        const wait = me.seen[0] === undefined ? 0 : Math.max(0, 4000 - (elapsed - me.seen[0]))
        const count = me.gestures.length
        const ready = count >= 2 && elapsed >= me.greetingUntil
        const second = me.gestures[0] === 'down' ? 'Eli yukarı kaydır ya da dokun' : me.gestures[0] === 'heart' ? 'Kalbe ya da ele bir daha dokun' : 'Ele bir daha dokun'
        doorway.handTarget.dataset.step = count === 0 ? 'first' : count === 1 ? wait > 0 ? 'waiting' : 'second' : 'done'
        doorway.handProgress.style.strokeDashoffset = String(276.46 * (count === 0 ? 1 : count >= 2 ? 0 : wait / 4000))
        setText(doorway.timer, count === 0 ? elapsed < me.walkingUntil + 2000
          ? doorway.title.getAttribute('aria-description') ?? 'Hoş geldin!' : '1. selam: ele dokun veya aşağı kaydır.'
          : count === 1 ? wait > 0 ? `İlk selam tamam · İkinci selam için ${seconds(wait)} bekle` : second
            : !ready ? `${seconds(me.greetingUntil - elapsed)} · Şekerin hazırlanıyor` : '3. Şeker tepsisine dokun, ziyareti tamamla')
        doorway.handTarget.setAttribute('aria-description', count === 0 ? 'Birinci selam: ele dokun veya eli aşağı kaydır. İstersen kalbe dokun.'
          : count === 1 ? `${wait > 0 ? `İdeal selam aralığı dört saniye. ${seconds(wait)} bekle. ` : 'Halka doldu. '}${second}.` : 'İki selam tamam. Sırada şeker tepsisi var.')
        doorway.heart.setAttribute('aria-description', count === 0 ? 'Ele dokunmak yerine kalpten selamlayabilirsin. Dört saniye sonra aynı selamı tekrarla.'
          : me.gestures[0] === 'heart' ? `${wait > 0 ? `${seconds(wait)} bekle, sonra` : 'Şimdi'} kalbe tekrar dokun.` : 'İlk selamını elinle verdin. İkinci selam için ele dokun.')
        doorway.complete.setAttribute('aria-description', ready ? 'Şekerini alıp bu ziyareti tamamlamak için dokun.'
          : count < 2 ? 'Önce birinci ve ikinci selamı tamamla. Sonra şeker tepsisine dokun.' : `Ziyaret sürüyor. ${seconds(me.greetingUntil - elapsed)} sonra şekerini alabilirsin.`)
      }
    })
    update = state => {
      latest = state; activeState = state
      const standing = competition(state)
      leader = standing.field.some(p => p.visits.length > 0) ? standing.field[0]?.name ?? '' : ''
      const p = own(state, controls)
      elapsed = state.phase === 'waiting' ? 0 : Math.max(0, state.now - state.starts)
      presentedAt = performance.now()
      const playing = state.phase === 'playing'
      if (state.phase !== previousPhase) {
        if (state.phase === 'results') {
          root.querySelectorAll('.world-pop').forEach(pop => pop.remove())
          winnerAt = performance.now() / 1000
          world.celebrateAt(podium); world.sound('win')
        } else { world.celebrateAt(null); reward = 0 }
        previousPhase = state.phase
      }
      const walking = !!p && p.home >= 0 && elapsed < p.walkingUntil
      doorTarget = p?.home ?? -1
      const arrived = !doorOpen && playing && doorTarget >= 0 && !walking
      doorOpen = playing && doorTarget >= 0 && !walking
      if (p && p.home >= 0) world.dressElder(doorway.elder, homes[p.home].elder)
      score.hidden = doorOpen
      doorway.ui.hidden = !doorOpen
      world.labels.classList.toggle('at-doorway', doorOpen)
      if (p) {
        setText(score, `${p.visits.length} ziyaret · ${p.sweets} şeker`)
        setText(cue, walking ? `Kapıya gidiyorsun · ${seconds(p.walkingUntil - elapsed)}` : 'Bir kapıya dokun, bayramı paylaş')
        cue.hidden = doorOpen
        for (const home of homes) {
          const { b, badge } = houses[home.id]
          const done = p.visits.includes(home.id), closed = elapsed < home.opensAt
          b.disabled = !playing || done || p.home >= 0 || !!controls?.capture
          b.hidden = doorOpen || state.phase === 'results' || phoneLayout && p.home >= 0 && p.home !== home.id
          b.className = `world-target house${done ? ' visited' : closed ? ' closed' : ''}`
          if (done || closed || home.tea) badge.innerHTML = icon(done ? 'check' : closed ? 'clock' : 'tea')
          else setText(badge, String(home.id + 1))
          b.setAttribute('aria-label', `${elders[home.elder].name}, ${home.id + 1}. ev${done ? ', ziyaret edildi' : closed ? `, ${seconds(home.opensAt - elapsed)} sonra açılır` : ''}`)
        }
        if (doorOpen) {
          const elder = elders[homes[p.home].elder]
          setText(doorway.title, elder.name); doorway.title.setAttribute('aria-description', elder.line)
          if (arrived) {
            world.sound('doorbell')
            const feedback = layoutRoot.querySelector<HTMLElement>('.object-feedback')
            if (feedback?.textContent === 'Kapıya gidiyorsun!') {
              feedback.hidden = true
              layoutRoot.classList.remove('has-feedback')
            }
          }
          doorway.gestures = p.gestures
          doorway.handTarget.dataset.home = doorway.heart.dataset.home = doorway.complete.dataset.home = String(p.home)
          doorway.handTarget.disabled = doorway.heart.disabled = p.gestures.length >= 2 || !!controls?.capture
          doorway.handTarget.hidden = doorway.heart.hidden = !doorOpen
          doorway.complete.disabled = elapsed < p.greetingUntil || p.gestures.length < 2 || !!controls?.capture
          doorway.complete.hidden = !doorOpen
          doorway.tea.hidden = !homes[p.home].tea || p.tea || !!controls?.capture
        } else {
          doorway.handTarget.hidden = doorway.heart.hidden = doorway.complete.hidden = doorway.tea.hidden = true
        }
        if (!first && p.visits.length > previousVisits) {
          reward = performance.now() / 1000 + 1.4
          rewardCount = Math.min(10, Math.max(1, p.sweets - previousSweets))
          doorway.tray.getWorldPosition(sweetStart)
          world.sound('pickup')
          const pop = el('div', '+ Şeker kesende!', 'world-pop')
          root.append(pop); setTimeout(() => pop.remove(), 1300)
        }
        previousVisits = p.visits.length; previousSweets = p.sweets; first = false
      } else {
        for (const [i, h] of houses.entries()) { h.b.disabled = true; setText(h.badge, String(i + 1)) }
      }
      ride.hidden = doorOpen || !!controls?.capture || !playing || !p?.boosts.includes('ride') || p.trunk.length > 0
      ride.disabled = !!controls?.capture
    }
    if (latest) update(latest)
  }).catch(error => worldError(root, error))
  return state => { latest = state; update?.(state) }
})

function buildDoorway(world: World, root: HTMLElement, send: (action: Record<string, unknown>) => void) {
  const g = world.group(); g.visible = false
  world.box('#e4aa78', 0, 1, 0, 30, 22, .8, g)
  world.box('#9b5b59', 0, 2, 1, 10, 16, .6, g)
  world.box('#6d3f51', 0, 2, 1.4, 8.6, 14.5, .2, g)
  world.box('#e79b5e', 0, 2, 1.55, 6.7, 13, .1, g)
  world.box('#f5cd7c', 0, 2, 1.65, 4.7, 12, .06, g)
  world.box('#a56968', 0, -4.4, 4, 6, .1, 8, g)
  for (let i = 0; i < 7; i++) world.box('#e7b272', 0, -4.3, .5 + i * 1.2, 5, .05, .2, g)
  world.box('#f6cb8f', 0, -5.2, 17, 30, .7, 40, g)
  world.box('#c67971', 0, -4.8, 17, 8, .08, 5, g)
  for (const z of [15.2, 18.8]) world.box('#f2d293', 0, -4.74, z, 7.3, .04, .18, g)
  for (const x of [-8, 8]) {
    world.disk('#b7675f', x, -4.5, 23, 1.2, .8, g)
    for (let i = 0; i < 5; i++) {
      world.ball('#4b9973', x + Math.sin(i) * .7, -3.8, 23 + Math.cos(i) * .7, .5, .4, .5, g)
      world.ball('#ed89a1', x + Math.sin(i) * .7, -3.35, 23 + Math.cos(i) * .7, .3, .3, .3, g)
    }
  }
  for (const x of [-7, 7]) {
    world.disk('#b7675f', x, -3.8, 5, 1.1, 2, g)
    for (let i = 0; i < 5; i++) world.ball('#69a477', x + Math.sin(i) * .6, -2.7 + i * .3, 5 + Math.cos(i) * .3, .7, .8, .5, g)
  }
  world.bake(g)
  const elder = world.person(0, true, g, true); elder.name = 'bayram-elder'
  elder.scale.setScalar(3.9); elder.position.set(-1, -5, 4)
  const bag = world.group(g); bag.position.set(4.8, -3.4, 10)
  world.ball('#bd7255', 0, 0, 0, 1.2, 1.5, 1, bag)
  world.disk('#f0d399', 0, 1.5, 0, .7, .3, bag)
  world.bake(bag)
  const hand = elder.getObjectByName('elder-offered-hand')!
  const playerHand = world.group(g); playerHand.name = 'player-right-hand'; playerHand.visible = false
  world.ball('#f4bf96', 0, 0, 0, .55, .24, .65, playerHand)
  world.ball('#f4bf96', -.52, -.04, -.05, .23, .19, .38, playerHand).rotation.y = -.4
  for (let i = 0; i < 4; i++) world.ball('#f4bf96', -.36 + i * .24, -.03, -.68, .13, .16, .38, playerHand)
  world.bake(playerHand)
  const tray = world.group(g); tray.position.set(4.2, -1.9, 9)
  world.disk('#aa6a43', 0, -.3, 0, .2, 2.8, tray)
  world.disk('#ffd379', 0, 1.1, 0, 1.7, .17, tray)
  for (let i = 0; i < 8; i++) {
    world.ball(['#e66088', '#f4c652', '#6cb5c6'][i % 3], Math.sin(i * 2) * 1.1, 1.35, Math.cos(i * 2) * 1.1, .32, .2, .24, tray)
  }
  world.bake(tray)
  const teaGlass = world.group(g); teaGlass.position.set(5, -1.2, 8)
  world.disk('#f8dfb4', 0, 0, 0, .8, .1, teaGlass)
  world.disk('#a84b28', 0, .5, 0, .38, 1, teaGlass)
  world.disk('#f9ad55', 0, 1, 0, .44, .1, teaGlass)
  world.bake(teaGlass)
  const sweetsGroup = world.group(); sweetsGroup.name = 'bayram-sweets'
  const sweets = Array.from({ length: 10 }, (_, i) => {
    const sweet = world.group(sweetsGroup), color = ['#eb648a', '#f4c652', '#6cb5c6'][i % 3]
    world.ball(color, 0, 0, 0, .26, .18, .18, sweet)
    world.box('#fff4cf', 0, 0, 0, .06, .37, .4, sweet)
    for (const s of [-1, 1]) world.ball(color, s * .31, 0, 0, .11, .2, .13, sweet).rotation.z = s * .5
    world.bake(sweet); sweet.visible = false; return sweet
  })
  const ui = el('div', '', 'doorway-ui'); ui.hidden = true
  const bubble = el('div', '', 'doorway-line')
  const title = el('strong')
  bubble.append(title)
  const timer = el('div', '', 'greeting-cue')
  timer.setAttribute('role', 'status')
  timer.setAttribute('aria-live', 'polite')
  timer.setAttribute('aria-atomic', 'true')
  let dragged = false
  const handTarget = world.target(hand, 'Elini öperek selamla', () => {
    if (dragged) { dragged = false; return }
    send({ kind: 'greet', gesture: result.gestures[0] === 'down' ? 'up' : result.gestures[0] ?? 'tap' })
  }, 'hand-target')
  handTarget.innerHTML = '<svg class="greeting-ring" viewBox="0 0 100 100" aria-hidden="true"><circle class="greeting-track" cx="50" cy="50" r="44"/><circle class="greeting-progress" cx="50" cy="50" r="44"/></svg>'
  const handProgress = handTarget.querySelector<SVGCircleElement>('.greeting-progress')!
  const heartAnchor = world.group(elder); heartAnchor.position.set(.88, 1.8, .2)
  const heart = world.target(heartAnchor, 'Kalpten selamla', () => {
    if (result.gestures.length && result.gestures[0] !== 'heart') {
      explain(heart, 'İlk selamını elinle verdin. İkinci selam için ele dokun; aşağı kaydırdıysan yukarı da kaydırabilirsin.')
      return
    }
    send({ kind: 'greet', gesture: 'heart' })
  }, 'heart-target')
  heart.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 55C-12 30 5-7 32 17 58-7 77 30 32 55" fill="#ec7a8c" stroke="#fff1d2" stroke-width="4"/></svg>'
  const tea = world.target(teaGlass, 'Çaya kal · +4 sn / +3 şeker', () => send({ kind: 'tea', value: true }), 'tea-target', .8)
  const complete = world.target(tray, 'Ziyareti tamamla', () => send({ kind: 'complete' }), 'tray-target', 1.1)
  ui.append(bubble, timer)
  root.append(ui)
  handTarget.hidden = heart.hidden = tea.hidden = complete.hidden = true
  const result = { group: g, elder, hand, playerHand, tray, teaGlass, bag, sweets, ui, title, timer, handTarget, handProgress, heart, tea, complete, gestures: [] as string[], finger: 0, gesturing: false }
  let downY: number | undefined
  handTarget.onpointerdown = event => { downY = event.clientY; dragged = false; result.gesturing = true; handTarget.setPointerCapture(event.pointerId) }
  handTarget.onpointermove = event => {
    if (downY !== undefined) result.finger = Math.max(-1, Math.min(1, (downY - event.clientY) / 100))
  }
  handTarget.onpointerup = event => {
    if (downY !== undefined && Math.abs(event.clientY - downY) >= 30) {
      dragged = true
      const direction = event.clientY > downY ? 'down' : 'up'
      const first = result.gestures[0]
      if ((!first && direction !== 'down') || (first === 'down' && direction !== 'up')) {
        explain(handTarget, first ? 'İkinci selam için eli yukarı kaydır ya da ele dokun.' : 'İlk selam için eli aşağı kaydır ya da ele dokun.')
      } else {
        send({ kind: 'greet', gesture: first === 'tap' || first === 'heart' ? first : direction })
      }
    }
    downY = undefined; result.finger = 0; result.gesturing = false
  }
  handTarget.onpointercancel = () => { downY = undefined; result.finger = 0; dragged = false; result.gesturing = false }
  return result
}
